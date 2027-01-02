import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { facebookUrl, pageToken } from '@/lib/messenger/send'
import { getJson, graph, metaCdn, type HistoryMessage } from './meta-sync'
import { cutText } from './cut'

/**
 * Facebook comments in the Inbox (2026-12-29, mig 20261230010000 — the user: "fb comment 的也需要加进来"): each Page's
 * posts and the ads chats came from are asked for their newest comments, and `lead_sync_comments` keeps the new ones as
 * history, so nothing answers one by itself. Meta names a commenter only to an app its review allowed; without the
 * name nobody can tell two commenters apart, so a chat is one comment and what was written under it.
 */

export interface GraphComment {
  id?: string; created_time?: string; message?: string; permalink_url?: string
  from?: { id?: string; name?: string }; parent?: { id?: string }
  attachment?: { type?: string; url?: string; media?: { image?: { src?: string } } }
}
export interface CommentPost { id?: string; adId?: string | null; message?: string; comments?: { data?: GraphComment[] } }
export interface CommentThread { id: string; name: string; adId: string | null; url: string | null; post?: string; ig?: true; messages: HistoryMessage[] }

/** Instagram's comment: `user` is there only on one our own account wrote; the names need `instagram_manage_comments` (granted 2026-12-30). */
interface IgComment { id?: string; timestamp?: string; text?: string; username?: string; user?: { id?: string }; replies?: { data?: IgComment[] } }
export interface IgPost { id?: string; adId?: string | null; caption?: string; permalink?: string; comments?: { data?: IgComment[] } }

const IG_ONE = 'id,timestamp,text,username,user'
const IG_FIELDS = `id,caption,permalink,comments.limit(50){${IG_ONE},replies.limit(50){${IG_ONE}}}`
const FIELDS = 'id,message,permalink_url,comments.filter(stream).order(reverse_chronological).limit(50){id,created_time,message,from{id,name},parent{id},permalink_url,attachment{type,media,url}}'

/** The posts' comments as chats: a comment, then everything under it, oldest first. The Page's own post notes are no lead. */
export function commentThreads(posts: CommentPost[], pageId: string): CommentThread[] {
  const out = new Map<string, CommentThread>()
  for (const p of posts) {
    for (const c of p.comments?.data ?? []) {
      if (!c.id || !c.created_time) continue
      const id = c.parent?.id ?? c.id, mine = c.from?.id === pageId
      const t = out.get(id) ?? { id, name: '', adId: p.adId ?? null, url: null, ...(p.message?.trim() ? { post: cutText(p.message.trim(), 300) } : {}), messages: [] }
      if (id === c.id) { t.url = facebookUrl(c.permalink_url); if (!mine) t.name = c.from?.name ?? '' }
      const picture = metaCdn(c.attachment?.media?.image?.src)
      if (!t.messages.some(m => m.mid === c.id)) {
        t.messages.push({ mid: c.id, in: !mine, at: c.created_time, body: cutText((c.message ?? '').trim(), 2000) || (picture ? '[Photo]' : '[Comment]'), mediaUrl: picture })
      }
      out.set(id, t)
    }
  }
  return [...out.values()].filter(t => t.messages.some(m => m.in))
    .map(t => ({ ...t, messages: t.messages.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) }))
}

/** Instagram's, the same way: a comment and the replies under it; its link is the post's. */
export function igCommentThreads(posts: IgPost[]): CommentThread[] {
  const out = new Map<string, CommentThread>()
  for (const p of posts) {
    for (const c of p.comments?.data ?? []) {
      if (!c.id || !c.timestamp || out.has(c.id)) continue
      const messages = [c, ...(c.replies?.data ?? [])].flatMap(m => (m.id && m.timestamp
        ? [{ mid: m.id, in: !m.user, at: m.timestamp, body: cutText((m.text ?? '').trim(), 2000) || '[Comment]', mediaUrl: null }] : []))
      if (!messages.some(m => m.in)) continue
      out.set(c.id, { id: c.id, ig: true, name: c.user ? '' : c.username ?? '', adId: p.adId ?? null, url: /^https:\/\/www\.instagram\.com\//.test(p.permalink ?? '') ? p.permalink! : null,
        ...(p.caption?.trim() ? { post: cutText(p.caption.trim(), 300) } : {}), messages: messages.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) })
    }
  }
  return [...out.values()]
}

/** The ads chats came from, each with its post. The same for every Page, so a round asks once (`sweepAllComments`, 2027-01-02: each Page asked for itself, 190 ms of the database a time). */
type AdPosts = Array<{ adId: string; postUrl: string | null }>
async function adPostsOf(client: SupabaseClient, wrong?: (error: unknown) => void): Promise<AdPosts> {
  const { data, error } = await client.rpc('lead_ad_posts')
  if (error) wrong?.(error)
  return (data ?? []) as AdPosts
}

async function tenAtATime<T, R>(rows: T[], one: (row: T) => Promise<R[]>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < rows.length; i += 10) out.push(...(await Promise.all(rows.slice(i, i + 10).map(one))).flat())
  return out
}

/**
 * One Page's Instagram account: its newest 50 posts, and with `ads` the ads' own posts too — once an hour, for they
 * take two calls each and hold next to no comments (one, in 110 ads, on 2026-12-30). Null: Meta did not answer.
 */
export async function sweepIgComments(client: SupabaseClient, pageId: string, igId: string, systemToken: string, ads: (() => Promise<AdPosts>) | null, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const token = await pageToken(pageId, systemToken, fetchImpl)
  if (!token) return null
  const [first, rows] = await Promise.all([getJson(graph(`${encodeURIComponent(igId)}/media?fields=${IG_FIELDS}&limit=50`), token, fetchImpl), ads?.()])
  if (!first) return null
  const mine = (rows ?? []).filter(a => a.postUrl?.includes(`/${pageId}_`))
  const media = new Map(await tenAtATime(mine, async a => {
    const r = await getJson(graph(`${encodeURIComponent(a.adId)}?fields=creative{effective_instagram_media_id}`), systemToken, fetchImpl)
    const id = (r?.creative as { effective_instagram_media_id?: string } | undefined)?.effective_instagram_media_id
    return id ? [[id, a.adId] as const] : []
  }))
  const adPosts = await tenAtATime([...media], async ([id, adId]) => {
    const r = await getJson(graph(`${encodeURIComponent(id)}?fields=${IG_FIELDS}`), token, fetchImpl)
    return r ? [{ ...(r as IgPost), adId }] : []
  })
  return keepThreads(client, pageId, igCommentThreads([...adPosts, ...((first.data ?? []) as IgPost[])]))
}

async function keepThreads(client: SupabaseClient, pageId: string, threads: CommentThread[]): Promise<number> {
  if (!threads.length) return 0
  const { data, error } = await client.rpc('lead_sync_comments', { p_page: pageId, p_threads: threads })
  if (error) throw new Error(`lead_sync_comments: ${error.message}`, { cause: error })
  return Number(data ?? 0)
}

/** One Page's newest 50 posts and its ads' posts, read together ten at a time; answers how many messages were new. Null: Meta did not answer. */
export async function sweepComments(client: SupabaseClient, pageId: string, systemToken: string, ads: () => Promise<AdPosts>, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const token = await pageToken(pageId, systemToken, fetchImpl)
  if (!token) return null
  const page = encodeURIComponent(pageId)
  const [first, rows] = await Promise.all([getJson(graph(`${page}/published_posts?fields=${FIELDS}&limit=25`), token, fetchImpl), ads()])
  if (!first) return null
  const posts = (first.data ?? []) as CommentPost[]
  const next = (first.paging as { next?: string } | undefined)?.next
  if (next) posts.push(...(((await getJson(next, token, fetchImpl))?.data ?? []) as CommentPost[]))
  // The ads' first, so that a post which is both keeps its ad.
  const mark = `/${pageId}_`
  const adOf = new Map(rows
    .flatMap(a => (a.postUrl?.includes(mark) ? [[a.postUrl.split('/').pop() as string, a.adId] as const] : [])))
  const adPosts = await tenAtATime([...adOf], async ([id, adId]) => {
    const r = await getJson(graph(`${encodeURIComponent(id)}?fields=${FIELDS}`), token, fetchImpl)
    return r ? [{ ...(r as CommentPost), adId }] : []
  })
  return keepThreads(client, pageId, commentThreads([...adPosts, ...posts], pageId))
}

/** Every Page, and the Instagram account linked to it, at once (2026-12-30 — the user: "双方的对话要同步之余，速度也要快"); one Page's trouble is not the others'. */
export async function sweepAllComments(client: SupabaseClient, systemToken: string, fetchImpl: typeof fetch = fetch, now = new Date(), wrong?: (error: unknown) => void): Promise<Array<{ pageId: string; ig?: true; added: number | null }>> {
  const { data, error } = await client.from('lead_brands').select('fb_page_id, ig_account_id').not('fb_page_id', 'is', null).is('deleted_at', null)
  if (error) throw new Error(`lead_brands: ${error.message}`, { cause: error })
  const brands = (data ?? []) as Array<{ fb_page_id: string; ig_account_id?: string | null }>
  // Whichever Page comes to it first asks; the others take the same answer.
  let asked: Promise<AdPosts> | undefined
  const ads = () => (asked ??= adPostsOf(client, wrong))
  const failed = (pageId: string) => (e: unknown) => {
    console.error('Lead comments failed', pageId, e instanceof Error ? e.message : e)
    // What the database would not keep is told, of whichever Page; that one Page did not answer is that Page's.
    if (e instanceof Error && e.cause) wrong?.(e)
    return null
  }
  return Promise.all([
    ...[...new Set(brands.map(b => b.fb_page_id))].sort().map(async pageId => ({ pageId, added: await sweepComments(client, pageId, systemToken, ads, fetchImpl).catch(failed(pageId)) })),
    ...brands.flatMap(b => (b.ig_account_id ? [{ pageId: b.fb_page_id, igId: b.ig_account_id }] : [])).map(async ({ pageId, igId }) => ({
      pageId, ig: true as const, added: await sweepIgComments(client, pageId, igId, systemToken, now.getUTCMinutes() < 5 ? ads : null, fetchImpl).catch(failed(pageId)),
    })),
  ])
}
