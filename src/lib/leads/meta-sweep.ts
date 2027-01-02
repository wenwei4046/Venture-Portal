import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { pageToken } from '@/lib/messenger/send'
import { commentNote } from './inbox'
import { getJson, graph, historyOf, messagesOf } from './meta-sync'

/**
 * Every chat in Messenger is in Lead View (2026-12-15, mig 20261215120000 — the user: "CS反馈有些在messanger 的在lead view
 * 找不到"). Meta sends no webhook for a chat it makes from a comment on a post, and a delivery can be lost (three hours
 * of them on 2026-12-08). So each Page's newest conversations are listed and compared; one missing here, or stopping
 * before Meta's last activity, is read whole. Nothing here answers a customer: lead_sync_chat keeps the messages as
 * history, which starts no template, rule or AI Agent. Instagram's the same way since 2026-12-29 (mig 20261229160000),
 * asked through the Page its account is linked to.
 */

/** `unread` null: Instagram does not say. */
interface Listed { id: string; psid: string; name: string; at: string; unread: number | null }

/** Left to the webhook until then: a customer taken here first would never get their template. */
export const SETTLE_MS = 3 * 60_000

/** Chats read and found to be only our own words, by the time of their last one: not read again until they move. */
const onlyOurs = new Map<string, string>()

/** Chats still unread here that Messenger did not list, asked for one by one: this many a run. */
const ASK_UNREAD = 10

/** Chats read at once: one by one, Instagram's took 40 of the run's 60 seconds (2026-12-30). */
const READ_AT_ONCE = 5

/**
 * Messenger's own unread counts, kept on the chats (2026-12-29, mig 20261229170000 — the user: "未读的讯息 … 两者不同步"):
 * every one just listed, then those Lead View may show unread that were not. A chat Meta no longer has is read. A
 * failure only warns; the next run is in five minutes.
 */
async function keepUnread(client: SupabaseClient, pageId: string, listed: Listed[], token: string, fetchImpl: typeof fetch, wrong?: (error: unknown) => void) {
  const keep = (chats: Array<{ psid: string; at: string; unread: number }>) => client.rpc('lead_sync_unread', { p_page: pageId, p_chats: chats })
  const { data, error } = await keep(listed.map(c => ({ psid: c.psid, at: c.at, unread: c.unread ?? 0 })))
  if (error) { console.error('lead_sync_unread failed:', error.message); wrong?.(error); return }
  const at = new Date().toISOString()
  const said = await Promise.all(((data ?? []) as string[]).slice(0, ASK_UNREAD).map(async psid => {
    const r = await getJson(graph(`${encodeURIComponent(pageId)}/conversations?platform=messenger&user_id=${encodeURIComponent(psid)}&fields=unread_count`), token, fetchImpl)
    return Array.isArray(r?.data) ? [{ psid, at, unread: Number((r.data as Array<{ unread_count?: number }>)[0]?.unread_count ?? 0) }] : []
  }))
  if (!said.flat().length) return
  const more = await keep(said.flat())
  if (more.error) { console.error('lead_sync_unread failed:', more.error.message); wrong?.(more.error) }
}

export interface SweepResult { pageId: string; channel: 'messenger' | 'instagram'; listed: number; read: number; added: number; failed: number }

async function listConversations(pageId: string, igId: string | null, token: string, pages: number, fetchImpl: typeof fetch): Promise<Listed[] | null> {
  const out: Listed[] = []
  let url: string | null = graph(`${encodeURIComponent(pageId)}/conversations?platform=${igId ? 'instagram' : 'messenger'}&fields=id,participants,updated_time${igId ? '' : ',unread_count'}&limit=100`)
  for (let i = 0; url && i < pages; i++) {
    const page = await getJson(url, token, fetchImpl)
    if (!page) return out.length ? out : null
    for (const c of (page.data as Array<{ id?: string; updated_time?: string; unread_count?: number; participants?: { data?: Array<{ id?: string; name?: string; username?: string }> } }> | undefined) ?? []) {
      const who = c.participants?.data?.find(p => p.id && p.id !== (igId ?? pageId))
      if (c.id && who?.id && c.updated_time) out.push({ id: c.id, psid: who.id, name: who.name ?? who.username ?? '', at: c.updated_time, unread: igId ? null : Number(c.unread_count ?? 0) })
    }
    url = ((page.paging as { next?: string } | undefined)?.next) ?? null
  }
  return out
}

/**
 * One Page: its newest `pages` × 100 conversations compared, at most `most` read. `until` (ms) stops a run in time —
 * what is left is found again by the next one. `igId`: the Page's Instagram account, its Direct instead of Messenger.
 * Null when Meta did not answer.
 */
export async function sweepPage(client: SupabaseClient, pageId: string, systemToken: string,
  o: { igId?: string | null; pages?: number; most?: number; until?: number; now?: number; fetchImpl?: typeof fetch; wrong?: (error: unknown) => void } = {}): Promise<SweepResult | null> {
  const { igId = null, pages = 3, most = 20, until = Infinity, now = Date.now(), fetchImpl = fetch } = o
  const channel = igId ? 'instagram' : 'messenger', self = igId ?? pageId
  const token = await pageToken(pageId, systemToken, fetchImpl)
  const listed = token ? await listConversations(pageId, igId, token, pages, fetchImpl) : null
  if (!token || !listed) return null
  if (!igId) await keepUnread(client, pageId, listed, token, fetchImpl, o.wrong)
  const settled = listed.filter(c => Date.parse(c.at) < now - SETTLE_MS && onlyOurs.get(c.id) !== c.at)
  const check = await client.rpc('lead_sync_check', { p_page: pageId, p_chats: settled.map(({ psid, at, unread }) => ({ psid, at, unread })), p_channel: channel })
  if (check.error) throw new Error(`lead_sync_check: ${check.error.message}`, { cause: check.error })
  const by = new Map(settled.map(c => [c.psid, c]))
  const result: SweepResult = { pageId, channel, listed: listed.length, read: 0, added: 0, failed: 0 }
  const readChat = async (psid: string) => {
    const c = by.get(psid)
    if (!c) return
    const raw = await messagesOf(c.id, token, fetchImpl)
    if (!raw) { result.failed++; return }
    result.read++
    // The Page greeting somebody who never wrote is not a lead; a comment on a post is.
    if (!raw.some(m => m.from?.id !== self || commentNote(m.message ?? ''))) {
      onlyOurs.set(c.id, c.at)
      return
    }
    const kept = await client.rpc('lead_sync_chat', { p_page: pageId, p_psid: psid, p_name: c.name, p_messages: historyOf(raw, self), p_channel: channel })
    if (kept.error) { result.failed++; console.error('lead_sync_chat failed:', kept.error.message); o.wrong?.(kept.error) }
    else result.added += Number(kept.data ?? 0)
  }
  const wanted = ((check.data ?? []) as string[]).slice(0, most)
  for (let i = 0; i < wanted.length && Date.now() <= until; i += READ_AT_ONCE) await Promise.all(wanted.slice(i, i + READ_AT_ONCE).map(readChat))
  return result
}

/**
 * Every brand's Page, its Messenger and its Instagram (Meta hands 50 chats a page there), all at once (2026-12-30): one
 * after the other took 45 of the run's 60 seconds, and left none for the photos.
 *
 * `wrong` is told what the database would not keep, and where Meta gave nothing at all: not one Page, or not one of three chats and more.
 * One Page alone, or one chat, is that one's trouble.
 */
export async function sweepPages(client: SupabaseClient, systemToken: string, budgetMs = 30_000, wrong?: (error: unknown) => void): Promise<SweepResult[]> {
  const until = Date.now() + budgetMs
  const { data, error } = await client.from('lead_brands').select('fb_page_id, ig_account_id').not('fb_page_id', 'is', null).is('deleted_at', null)
  if (error) throw new Error(`lead_brands: ${error.message}`, { cause: error })
  const brands = (data ?? []) as Array<{ fb_page_id: string; ig_account_id: string | null }>
  const asks = [...new Set(brands.map(b => b.fb_page_id))].map(pageId => ({ pageId, igId: null as string | null }))
    .concat(brands.filter(b => b.ig_account_id).map(b => ({ pageId: b.fb_page_id, igId: b.ig_account_id })))
  let why: unknown
  const swept = await Promise.all(asks.map(async ({ pageId, igId }) => {
    try {
      const r = await sweepPage(client, pageId, systemToken, { igId, until, wrong })
      if (!r) {
        why ??= 'no-answer'
        console.warn('Lead sync: Meta did not answer for Page', pageId, igId ? 'Instagram' : 'Messenger')
      }
      return r
    } catch (e) {
      why ??= e
      console.error('Lead sync failed for Page', pageId, e instanceof Error ? e.message : e)
      return null
    }
  }))
  const gone = swept.filter(r => r !== null)
  if (why && !gone.length) wrong?.(why)
  if (gone.every(r => !r.read) && gone.reduce((n, r) => n + r.failed, 0) >= 3) wrong?.('no-answer')
  return gone
}
