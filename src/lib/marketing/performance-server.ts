import 'server-only'
import { unstable_cache } from 'next/cache'
import { pages } from '@/lib/leads/ad-spend-server'
import type { ManagedPage } from '@/lib/leads/pages'
import { pageToken } from '@/lib/messenger/send'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { facebookPost, instagramPost, metricsOf, refusalLines, type MetaPost, type Refusal } from './performance'
import type { Days } from './range'

/**
 * The posts' figures, asked of Meta with the system user's token (META_SYSTEM_USER_TOKEN, env only) — the Pages it already has,
 * no new permission (the ads': ads-server.ts). Meta asks its own permission for each kind of figure and refuses a whole
 * request for one of them (2026-12-24, its first real answer: a Page's comments want pages_read_user_content, and its posts
 * were lost with them). So the posts are asked alone, and each figure beside them: what is refused is left unknown and said.
 * Kept a quarter of an hour while its month runs, a day once that is over — six hours when something was refused, so that a
 * permission given today shows today. A Page refused whole is asked again. A Page's token is asked for once, however many of
 * its months are read together, and stays in this server's memory: never in what is kept.
 */

const [NOW_S, OVER_S, AGAIN_S] = [900, 86400, 21600]
const WAIT_MS = 15000
/** This month's posts, let go when somebody asks for them again (performance-actions.ts); and those of the months before. */
export const POSTS_TAGS = { now: 'mkt-posts-now', past: 'mkt-posts-past' } as const
const graph = (path: string) => `https://graph.facebook.com/${GRAPH_VERSION}/${path}`

export interface PostsRead {
  posts: MetaPost[]
  refused: string[]
  /** When Meta was asked, the earliest of its Pages; null when it gave none. */
  readAt: number | null
}

const asking = new Map<string, Promise<string | null>>()
function tokenOf(page: string, system: string): Promise<string | null> {
  const had = asking.get(page)
  if (had) return had
  const mine = pageToken(page, system).finally(() => asking.delete(page))
  asking.set(page, mine)
  return mine
}

async function rowsOf(path: string, token: string, max = 5): Promise<Record<string, unknown>[]> {
  const got = await pages<Record<string, unknown>>(graph(path), token, fetch, max)
  if (!got.ok) throw new Error(got.reason)
  return got.rows
}
const wordsOf = (e: unknown) => (e instanceof Error ? e.message : 'Meta did not answer.')
type Missing = Omit<Refusal, 'who'>
/** Figures asked beside the posts, by post; refused, they are missing. */
async function beside(what: string, path: string, token: string): Promise<{ of: (id: unknown) => Record<string, unknown>; missing: Missing[] }> {
  try {
    const at = new Map((await rowsOf(path, token)).map(r => [String(r.id), r]))
    return { of: id => at.get(String(id)) ?? {}, missing: [] }
  } catch (e) {
    return { of: () => ({}), missing: [{ what, why: wordsOf(e) }] }
  }
}
function inTime<T>(p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('Meta did not answer in time.')), WAIT_MS) })]).finally(() => clearTimeout(timer))
}

type Read = { posts: MetaPost[]; missing: Missing[] }
/** The posts with their pictures; without them, when Meta will not give one. */
const withPhotos = (fields: string, photos: string, path: (fields: string) => string, token: string) =>
  rowsOf(path(`${fields},${photos}`), token).catch(() => rowsOf(path(fields), token))
/** The office's days, as Unix seconds. */
const span = (from: string, to: string) => `since=${Date.parse(`${from}T00:00:00+08:00`) / 1000}&until=${Date.parse(`${to}T23:59:59+08:00`) / 1000}&limit=100`

async function facebook(page: { id: string; name: string }, from: string, to: string, system: string): Promise<Read> {
  const token = await tokenOf(page.id, system)
  if (!token) throw new Error('Meta gave no access to the Page.')
  const path = (fields: string) => `${page.id}/published_posts?fields=${fields}&${span(from, to)}`
  const [rows, likes, comments, seen] = await Promise.all([
    withPhotos('id,created_time,message,permalink_url,status_type,shares', 'full_picture', path, token),
    beside('likes', path('id,reactions.summary(total_count).limit(0)'), token),
    beside('comments', path('id,comments.summary(total_count).limit(0)'), token),
    beside('views, reach', path('id,insights.metric(post_media_view,post_total_media_view_unique)'), token),
  ])
  return {
    posts: rows.flatMap(r => facebookPost({ ...r, reactions: likes.of(r.id).reactions, comments: comments.of(r.id).comments }, page.name, metricsOf(seen.of(r.id).insights)) ?? []),
    missing: [likes, comments, seen].flatMap(x => x.missing),
  }
}

async function instagram(ig: { id: string; username: string }, page: string, from: string, to: string, system: string): Promise<Read> {
  const token = (await tokenOf(page, system)) ?? system
  const path = (fields: string) => `${ig.id}/media?fields=${fields}&${span(from, to)}`
  const [rows, seen] = await Promise.all([
    withPhotos('id,timestamp,caption,permalink,media_type,media_product_type,like_count,comments_count', 'media_url,thumbnail_url', path, token),
    beside('views, reach, shares, saves', path('id,insights.metric(views,reach,saved,shares)'), token),
  ])
  return { posts: rows.flatMap(r => instagramPost(r, `@${ig.username}`, metricsOf(seen.of(r.id).insights)) ?? []), missing: seen.missing }
}

type Ask = { name: string; key: string[]; ask: () => Promise<Read> }
const keptRead = ({ ask }: Ask, key: string[], keep: number, tag: string) => unstable_cache(async () => ({ ...(await ask()), at: Date.now() }), key, { revalidate: keep, tags: [tag] })()
async function readOne(a: Ask, over: boolean): Promise<Read & { at: number | null }> {
  if (!over) return keptRead(a, a.key, NOW_S, POSTS_TAGS.now)
  const got = await keptRead(a, a.key, OVER_S, POSTS_TAGS.past)
  if (!got.missing.length || Date.now() - got.at < AGAIN_S * 1000) return got
  return keptRead(a, [...a.key, String(Math.floor(Date.now() / 1000 / AGAIN_S))], AGAIN_S, POSTS_TAGS.past)
}

/** These Pages' and their Instagram accounts' posts of a month, or of what there is of it. Never throws. */
export async function readPosts(list: readonly ManagedPage[] | null, { from, to }: Days, over: boolean): Promise<PostsRead> {
  const system = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!system) return { posts: [], refused: ['Meta is not connected on this server.'], readAt: null }
  if (!list) return { posts: [], refused: ['Meta did not list the Pages.'], readAt: null }
  const asks = list.flatMap((p): Ask[] => [
    { name: p.name || p.id, key: ['mkt-posts-fb-v4', p.id, from, to], ask: () => facebook(p, from, to, system) },
    ...(p.ig ? [{ name: `@${p.ig.username}`, key: ['mkt-posts-ig-v4', p.ig.id, from, to], ask: () => instagram(p.ig!, p.id, from, to, system) }] : []),
  ])
  const got = await Promise.all(asks.map(a => inTime(readOne(a, over)).catch((e: unknown) => ({ posts: [], missing: [{ what: '', why: wordsOf(e) }], at: null }))))
  const at = got.flatMap(r => r.at ?? [])
  return { posts: got.flatMap(r => r.posts), refused: refusalLines(got.flatMap((r, i) => r.missing.map(m => ({ who: asks[i].name, ...m })))), readAt: at.length ? Math.min(...at) : null }
}
