import 'server-only'
import type { ManagedPage } from '@/lib/leads/pages'
import { pageToken } from '@/lib/messenger/send'
import { graphRows, metaKept, MetaRefusal, type MetaSaid } from '@/lib/report/meta-kept'
import { addDays } from './board'
import type { Gap } from './gaps'
import { facebookPost, instagramPost, metricsOf, refusalLines, type MetaPost, type Refusal } from './performance'
import type { Days } from './range'
import { NET_KEYS, type Net } from './social'

/**
 * The posts' figures, asked of Meta with the system user's token (META_SYSTEM_USER_TOKEN, env only) — the Pages it already has,
 * no new permission (the ads': ads-server.ts). Meta asks its own permission for each kind of figure and refuses a whole
 * request for one of them (2026-12-24, its first real answer: a Page's comments want pages_read_user_content, and its posts
 * were lost with them). So the posts are asked alone, and each figure beside them: what is refused is left unknown and said.
 * Kept a quarter of an hour while its month runs, a day once that is over — six hours when something was refused, so that a
 * permission given today shows today. What Meta was too busy to give is no answer: its last whole one stands in its place, of
 * the hour it is of (lib/report/meta-kept.ts), and without one it is said whose part is missing. A Page's token is asked for
 * once, however many of its months are read together, and stays in this server's memory: never in what is kept.
 */

const [NOW_S, OVER_S, AGAIN_S] = [900, 86400, 21600]
const WAIT_MS = 15000
/** What is kept answers in a moment, but not in none. */
const LEAST_MS = 1000
/** When a page that asks now stops waiting for Meta: one limit over the list of the Pages, their posts, and what is asked twice. */
export const waitsUntil = (): number => Date.now() + WAIT_MS
/** This month's posts, let go when somebody asks for them again (performance-actions.ts); and those of the months before. */
export const POSTS_TAGS = { now: 'mkt-posts-now', past: 'mkt-posts-past' } as const

export interface PostsRead {
  posts: MetaPost[]
  refused: string[]
  /** What did not come: whose, of which days, which figures. */
  gaps: (Gap & { net: Net })[]
  /** When each account was asked; null: it gave nothing. `late`: not just now — these are the last it said. */
  asked: { net: Net; of: string; at: number | null; late: boolean }[]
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

const rowsOf = (path: string, token: string) => graphRows<Record<string, unknown>>(path, token, 5)
const isPassing = (e: unknown) => !(e instanceof MetaRefusal) || e.passing
type Missing = Omit<Refusal, 'who'> & { passing: boolean }
/** Figures asked beside the posts, by post; refused, they are missing. */
async function beside(what: string, path: string, token: string): Promise<{ of: (id: unknown) => Record<string, unknown>; missing: Missing[] }> {
  try {
    const at = new Map((await rowsOf(path, token)).map(r => [String(r.id), r]))
    return { of: id => at.get(String(id)) ?? {}, missing: [] }
  } catch (e) {
    return { of: () => ({}), missing: [{ what, why: e instanceof Error ? e.message : 'Meta did not answer.', passing: isPassing(e) }] }
  }
}

type Read = { posts: MetaPost[]; missing: Missing[] }
/** The posts with their pictures; without them, when Meta will not give one. */
const withPhotos = (fields: string, photos: string, path: (fields: string) => string, token: string) =>
  rowsOf(path(`${fields},${photos}`), token).catch((e: unknown) => {
    if (isPassing(e)) throw e
    return rowsOf(path(fields), token)
  })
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
  const own = await tokenOf(page, system)
  const token = own ?? system
  const path = (fields: string) => `${ig.id}/media?fields=${fields}&${span(from, to)}`
  const [rows, seen] = await Promise.all([
    withPhotos('id,timestamp,caption,permalink,media_type,media_product_type,like_count,comments_count', 'media_url,thumbnail_url', path, token),
    beside('views, reach, shares, saves', path('id,insights.metric(views,reach,saved,shares)'), token),
  ])
  return { posts: rows.flatMap(r => instagramPost(r, `@${ig.username}`, metricsOf(seen.of(r.id).insights)) ?? []),
    // Refused without the Page's own token, which did not come: with it, it may be given.
    missing: seen.missing.map(m => ({ ...m, passing: m.passing || !own })),
  }
}

type Ask = { net: Net; of: string; key: string[]; ask: () => Promise<Read> }
/** `to`: the last day that was asked — an answer of yesterday's has none of today. */
type Month = Read & { to: string }
async function readOne(a: Ask, { from, to }: Days, over: boolean, until: number): Promise<MetaSaid<Month>> {
  const ask = (key: string[], keep: number) => metaKept<Month>({
    key, last: [...a.key, from], keep, tag: over ? POSTS_TAGS.past : POSTS_TAGS.now, wait: Math.max(LEAST_MS, until - Date.now()),
    read: async () => ({ ...(await a.ask()), to }), lacks: got => got.missing.find(m => m.passing)?.why ?? null,
  })
  const key = [...a.key, from, to]
  const got = await ask(key, over ? OVER_S : NOW_S)
  if (!over || !got.got || got.late || !got.got.missing.length || Date.now() - got.at < AGAIN_S * 1000) return got
  return ask([...key, String(Math.floor(Date.now() / 1000 / AGAIN_S))], AGAIN_S)
}

/** These Pages' and their Instagram accounts' posts of a month, or of what there is of it. Never throws. */
export async function readPosts(list: readonly ManagedPage[] | null, { from, to }: Days, over: boolean, until = waitsUntil()): Promise<PostsRead> {
  const system = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const none = (why: string): PostsRead => ({ posts: [], refused: [why], gaps: NET_KEYS.map(net => ({ net, of: '', from, to, what: [] })), asked: [], readAt: null })
  if (!system) return none('Meta is not connected on this server.')
  if (!list) return none('Meta did not list the Pages.')
  const asks = list.flatMap((p): Ask[] => [
    { net: 'facebook', of: p.name || p.id, key: ['mkt-posts-fb-v6', p.id], ask: () => facebook(p, from, to, system) },
    ...(p.ig ? [{ net: 'instagram' as const, of: `@${p.ig.username}`, key: ['mkt-posts-ig-v5', p.ig.id], ask: () => instagram(p.ig!, p.id, from, to, system) }] : []),
  ])
  const said = await Promise.all(asks.map(a => readOne(a, { from, to }, over, until)))
  const refused: Refusal[] = []
  const gaps: PostsRead['gaps'] = []
  const posts = said.flatMap(({ got, why }, i) => {
    const { net, of } = asks[i]
    // Days that are over, as it gave them whole before: nothing of them is missing, or older than it should be.
    if (why && !(over && got && got.to >= to)) refused.push({ who: of, what: '', why })
    if (!got) {
      gaps.push({ net, of, from, to, what: [] })
      return []
    }
    for (const m of got.missing) {
      refused.push({ who: of, what: m.what, why: m.why })
      gaps.push({ net, of, from, to: got.to, what: m.what.split(', ') })
    }
    if (got.to < to) gaps.push({ net, of, from: addDays(got.to, 1), to, what: [] })
    return got.posts
  })
  const at = said.flatMap(r => r.at ?? [])
  return { posts, refused: refusalLines(refused), gaps, asked: said.map(({ at: when, late }, i) => ({ net: asks[i].net, of: asks[i].of, at: when, late })), readAt: at.length ? Math.min(...at) : null }
}
