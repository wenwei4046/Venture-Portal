import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { facebookUrl, pageToken } from '@/lib/messenger/send'
import { getJson, graph, metaCdn, type HistoryMessage } from './meta-sync'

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
export interface CommentPost { id?: string; adId?: string | null; comments?: { data?: GraphComment[] } }
export interface CommentThread { id: string; name: string; adId: string | null; url: string | null; messages: HistoryMessage[] }

const FIELDS = 'id,permalink_url,comments.filter(stream).order(reverse_chronological).limit(50){id,created_time,message,from{id,name},parent{id},permalink_url,attachment{type,media,url}}'

/** The posts' comments as chats: a comment, then everything under it, oldest first. The Page's own post notes are no lead. */
export function commentThreads(posts: CommentPost[], pageId: string): CommentThread[] {
  const out = new Map<string, CommentThread>()
  for (const p of posts) {
    for (const c of p.comments?.data ?? []) {
      if (!c.id || !c.created_time) continue
      const id = c.parent?.id ?? c.id, mine = c.from?.id === pageId
      const t = out.get(id) ?? { id, name: '', adId: p.adId ?? null, url: null, messages: [] }
      if (id === c.id) { t.url = facebookUrl(c.permalink_url); if (!mine) t.name = c.from?.name ?? '' }
      const picture = metaCdn(c.attachment?.media?.image?.src)
      if (!t.messages.some(m => m.mid === c.id)) {
        t.messages.push({ mid: c.id, in: !mine, at: c.created_time, body: (c.message ?? '').trim().slice(0, 2000) || (picture ? '[Photo]' : '[Comment]'), mediaUrl: picture })
      }
      out.set(id, t)
    }
  }
  return [...out.values()].filter(t => t.messages.some(m => m.in))
    .map(t => ({ ...t, messages: t.messages.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) }))
}

/** One Page's newest 50 posts and its ads' posts, read together ten at a time; answers how many messages were new. Null: Meta did not answer. */
export async function sweepComments(client: SupabaseClient, pageId: string, systemToken: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const token = await pageToken(pageId, systemToken, fetchImpl)
  if (!token) return null
  const page = encodeURIComponent(pageId)
  const [first, ads] = await Promise.all([getJson(graph(`${page}/published_posts?fields=${FIELDS}&limit=25`), token, fetchImpl), client.rpc('lead_ad_posts')])
  if (!first) return null
  const posts = (first.data ?? []) as CommentPost[]
  const next = (first.paging as { next?: string } | undefined)?.next
  if (next) posts.push(...(((await getJson(next, token, fetchImpl))?.data ?? []) as CommentPost[]))
  // The ads' first, so that a post which is both keeps its ad.
  const mark = `/${pageId}_`
  const adOf = new Map(((ads.data ?? []) as Array<{ adId: string; postUrl: string | null }>)
    .flatMap(a => (a.postUrl?.includes(mark) ? [[a.postUrl.split('/').pop() as string, a.adId] as const] : [])))
  const asked = [...adOf]
  const adPosts: CommentPost[] = []
  for (let i = 0; i < asked.length; i += 10) {
    adPosts.push(...(await Promise.all(asked.slice(i, i + 10).map(async ([id, adId]) => {
      const r = await getJson(graph(`${encodeURIComponent(id)}?fields=${FIELDS}`), token, fetchImpl)
      return r ? [{ ...(r as CommentPost), adId }] : []
    }))).flat())
  }
  const threads = commentThreads([...adPosts, ...posts], pageId)
  if (!threads.length) return 0
  const { data, error } = await client.rpc('lead_sync_comments', { p_page: pageId, p_threads: threads })
  if (error) throw new Error(`lead_sync_comments: ${error.message}`)
  return Number(data ?? 0)
}

/** Every Page at once (2026-12-30 — the user: "双方的对话要同步之余，速度也要快"); one Page's trouble is not the others'. */
export async function sweepAllComments(client: SupabaseClient, systemToken: string, fetchImpl: typeof fetch = fetch): Promise<Array<{ pageId: string; added: number | null }>> {
  const { data, error } = await client.from('lead_brands').select('fb_page_id').not('fb_page_id', 'is', null).is('deleted_at', null)
  if (error) throw new Error(`lead_brands: ${error.message}`)
  const pages = [...new Set(((data ?? []) as Array<{ fb_page_id: string }>).map(b => b.fb_page_id))].sort()
  return Promise.all(pages.map(async pageId => ({
    pageId,
    added: await sweepComments(client, pageId, systemToken, fetchImpl).catch(e => { console.error('Lead comments failed', pageId, e instanceof Error ? e.message : e); return null }),
  })))
}
