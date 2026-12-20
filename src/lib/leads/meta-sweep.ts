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
 * history, which starts no template, rule or AI Agent.
 */

interface Listed { id: string; psid: string; name: string; at: string; unread: number }

/** Left to the webhook until then: a customer taken here first would never get their template. */
export const SETTLE_MS = 3 * 60_000

export interface SweepResult { pageId: string; listed: number; read: number; added: number; failed: number }

async function listConversations(pageId: string, token: string, pages: number, fetchImpl: typeof fetch): Promise<Listed[] | null> {
  const out: Listed[] = []
  let url: string | null = graph(`${encodeURIComponent(pageId)}/conversations?platform=messenger&fields=id,participants,updated_time,unread_count&limit=100`)
  for (let i = 0; url && i < pages; i++) {
    const page = await getJson(url, token, fetchImpl)
    if (!page) return out.length ? out : null
    for (const c of (page.data as Array<{ id?: string; updated_time?: string; unread_count?: number; participants?: { data?: Array<{ id?: string; name?: string }> } }> | undefined) ?? []) {
      const who = c.participants?.data?.find(p => p.id && p.id !== pageId)
      if (c.id && who?.id && c.updated_time) out.push({ id: c.id, psid: who.id, name: who.name ?? '', at: c.updated_time, unread: Number(c.unread_count ?? 0) })
    }
    url = ((page.paging as { next?: string } | undefined)?.next) ?? null
  }
  return out
}

/**
 * One Page: its newest `pages` × 100 conversations compared, at most `most` read. `until` (ms) stops a run in time —
 * what is left is found again by the next one. Null when Meta did not answer.
 */
export async function sweepPage(client: SupabaseClient, pageId: string, systemToken: string,
  o: { pages?: number; most?: number; until?: number; now?: number; fetchImpl?: typeof fetch } = {}): Promise<SweepResult | null> {
  const { pages = 3, most = 20, until = Infinity, now = Date.now(), fetchImpl = fetch } = o
  const token = await pageToken(pageId, systemToken, fetchImpl)
  const listed = token ? await listConversations(pageId, token, pages, fetchImpl) : null
  if (!token || !listed) return null
  const settled = listed.filter(c => Date.parse(c.at) < now - SETTLE_MS)
  const check = await client.rpc('lead_sync_check', { p_page: pageId, p_chats: settled.map(({ psid, at, unread }) => ({ psid, at, unread })) })
  if (check.error) throw new Error(`lead_sync_check: ${check.error.message}`)
  const by = new Map(settled.map(c => [c.psid, c]))
  const result: SweepResult = { pageId, listed: listed.length, read: 0, added: 0, failed: 0 }
  for (const psid of ((check.data ?? []) as string[]).slice(0, most)) {
    if (Date.now() > until) break
    const c = by.get(psid)
    if (!c) continue
    const raw = await messagesOf(c.id, token, fetchImpl)
    if (!raw) { result.failed++; continue }
    result.read++
    // The Page greeting somebody who never wrote is not a lead; a comment on a post is.
    if (!raw.some(m => m.from?.id !== pageId || commentNote(m.message ?? ''))) continue
    const kept = await client.rpc('lead_sync_chat', { p_page: pageId, p_psid: psid, p_name: c.name, p_messages: historyOf(raw, pageId) })
    if (kept.error) { result.failed++; console.error('lead_sync_chat failed:', kept.error.message) }
    else result.added += Number(kept.data ?? 0)
  }
  return result
}

/** Every brand's Page, one after the other. */
export async function sweepPages(client: SupabaseClient, systemToken: string, budgetMs = 45_000): Promise<SweepResult[]> {
  const until = Date.now() + budgetMs
  const { data, error } = await client.from('lead_brands').select('fb_page_id').not('fb_page_id', 'is', null).is('deleted_at', null)
  if (error) throw new Error(`lead_brands: ${error.message}`)
  const out: SweepResult[] = []
  for (const pageId of new Set(((data ?? []) as Array<{ fb_page_id: string }>).map(b => b.fb_page_id))) {
    if (Date.now() > until) break
    try {
      const r = await sweepPage(client, pageId, systemToken, { until })
      if (r) out.push(r)
      else console.warn('Lead sync: Meta did not answer for Page', pageId)
    } catch (e) {
      console.error('Lead sync failed for Page', pageId, e instanceof Error ? e.message : e)
    }
  }
  return out
}
