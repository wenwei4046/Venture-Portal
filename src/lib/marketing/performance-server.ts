import 'server-only'
import { unstable_cache } from 'next/cache'
import { managedPages } from '@/lib/leads/pages-server'
import { pages } from '@/lib/leads/ad-spend-server'
import { pageToken } from '@/lib/messenger/send'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { facebookPost, instagramPost, metricsOf, refusalLines, type MetaPost, type Refusal } from './performance'

/**
 * The posts' figures, asked of Meta with the system user's token (META_SYSTEM_USER_TOKEN, env only) — the Pages it already has,
 * no new permission (the ads': ads-server.ts). Meta asks its own permission for each kind of figure and refuses a whole
 * request for one of them (2026-12-24, its first real answer: a Page's comments want pages_read_user_content, and its posts
 * were lost with them). So the posts are asked alone, and each figure beside them: what is refused is left unknown and said.
 * Kept as long as the page asks (social-server.ts: this month a quarter of an hour, a month that is over six); a Page refused
 * whole is asked again.
 */

const KEEP_S = 600
const WAIT_MS = 15000
const graph = (path: string) => `https://graph.facebook.com/${GRAPH_VERSION}/${path}`

export interface PostsRead { posts: MetaPost[]; refused: string[] }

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
  const token = await pageToken(page.id, system)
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
  const token = (await pageToken(page, system)) ?? system
  const path = (fields: string) => `${ig.id}/media?fields=${fields}&${span(from, to)}`
  const [rows, seen] = await Promise.all([
    withPhotos('id,timestamp,caption,permalink,media_type,media_product_type,like_count,comments_count', 'media_url,thumbnail_url', path, token),
    beside('views, reach, shares, saves', path('id,insights.metric(views,reach,saved,shares)'), token),
  ])
  return { posts: rows.flatMap(r => instagramPost(r, `@${ig.username}`, metricsOf(seen.of(r.id).insights)) ?? []), missing: seen.missing }
}

/** Every Page's and Instagram account's posts in [from, to], kept `keep` seconds. Never throws. */
export async function readPosts(from: string, to: string, keep = KEEP_S): Promise<PostsRead> {
  const system = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!system) return { posts: [], refused: ['Meta is not connected on this server.'] }
  const list = await managedPages()
  if (!list) return { posts: [], refused: ['Meta did not list the Pages.'] }
  const asks = list.flatMap(p => [
    { name: p.name || p.id, key: ['mkt-posts-fb-v3', p.id, from, to], ask: () => facebook(p, from, to, system) },
    ...(p.ig ? [{ name: `@${p.ig.username}`, key: ['mkt-posts-ig-v3', p.ig.id, from, to], ask: () => instagram(p.ig!, p.id, from, to, system) }] : []),
  ])
  const got = await Promise.all(asks.map(a => inTime(unstable_cache(a.ask, a.key, { revalidate: keep })())
    .catch((e: unknown): Read => ({ posts: [], missing: [{ what: '', why: wordsOf(e) }] }))))
  return { posts: got.flatMap(r => r.posts), refused: refusalLines(got.flatMap((r, i) => r.missing.map(m => ({ who: asks[i].name, ...m })))) }
}
