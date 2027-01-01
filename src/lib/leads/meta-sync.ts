import 'server-only'
import { after } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { pageToken } from '@/lib/messenger/send'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { commentNote } from './inbox'
import { cutText } from './cut'
import { fileMid, metaMid, type MoreFile } from './more-files'

/**
 * Lead View the same as Messenger (mig 20261028100000): a new conversation's earlier messages, Messenger's own unread
 * counts, and "seen" when a chat is opened. Every call here asks Meta with the Page's token (the system user's) and
 * never throws — Meta not answering leaves Lead View as it was.
 */

export const graph = (path: string) => `https://graph.facebook.com/${GRAPH_VERSION}/${path}`

export async function getJson(url: string, token: string, fetchImpl: typeof fetch): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export interface GraphMessage {
  id: string
  from?: { id?: string }
  created_time?: string
  message?: string
  attachments?: { data?: Array<{ mime_type?: string; name?: string; image_data?: { url?: string }; video_data?: { url?: string }; file_url?: string; generic_template?: GraphCard }> }
  shares?: { data?: Array<{ name?: string; link?: string }> }
}

/** A card the Page sent, as the Graph reads it back (its webhook echo is a `template` attachment — page-events.ts). */
export interface GraphCard { title?: string; subtitle?: string; cta?: Array<{ title?: string }> }

/** A card's words and buttons ("▸ <title>"), as `templateText` writes a webhook's card. Null for none. */
export function cardText(g: GraphCard | undefined): string | null {
  if (!g) return null
  const parts = [g.title?.trim(), g.subtitle?.trim(), ...(g.cta ?? []).map(c => c.title?.trim()).filter(Boolean).map(t => '▸ ' + t)]
  const text = parts.filter(Boolean).join('\n')
  return text ? cutText(text, 2000) : null
}

/** What a message carried when it had no words: a card, a shared post ("[Shared] <its name>"), else a file's label. */
export function wordlessBody(m: GraphMessage): string {
  const a = m.attachments?.data?.[0]
  const card = cardText(a?.generic_template)
  if (card) return card
  if (a) return placeholder(a)
  const share = m.shares?.data?.[0]
  if (share?.name || share?.link) return ['[Shared]', share.name?.trim(), share.link].filter(Boolean).join(' ')
  return '[Message]'
}

export interface HistoryMessage { mid: string; in: boolean; at: string; body: string; mediaUrl: string | null }

/** Meta's own CDN only — an address anything else wrote is not kept. */
export function metaCdn(url: string | null | undefined): string | null {
  return url && /^https:\/\/[A-Za-z0-9.-]+\.(fbcdn\.net|fbsbx\.com|facebook\.com)\//.test(url) ? url.slice(0, 2000) : null
}

function placeholder(a: { mime_type?: string; name?: string; image_data?: unknown; video_data?: unknown }): string {
  // Instagram says no type, only which address it has (2026-12-29).
  const mime = a.mime_type ?? (a.image_data ? 'image/' : a.video_data ? 'video/' : '')
  if (mime.startsWith('image/')) return '[Photo]'
  if (mime.startsWith('video/')) return '[Video]'
  if (mime.startsWith('audio/')) return '[Voice message]'
  return '[File]' + (a.name ? ' ' + a.name : '')
}

/** A conversation's messages from the Graph, as lead_ingest_history takes them, oldest first. `self` wrote our side: the Page, or the Instagram account. */
export function historyOf(messages: GraphMessage[], self: string): HistoryMessage[] {
  const urlOf = (a: NonNullable<NonNullable<GraphMessage['attachments']>['data']>[number] | undefined) => (a && !a.generic_template ? metaCdn(a.image_data?.url ?? a.video_data?.url ?? a.file_url) : null)
  return messages
    .filter(m => m.id && m.created_time)
    .flatMap((m): HistoryMessage[] => {
      const files = m.attachments?.data ?? []
      // Meta writes "this chat was made from a comment" as the customer's own message.
      const same = { in: m.from?.id !== self && !commentNote(m.message ?? ''), at: m.created_time as string }
      return [
        { mid: m.id, ...same, body: cutText((m.message ?? '').trim() || wordlessBody(m), 2000), mediaUrl: urlOf(files[0]) },
        // Each file after the first stands as a message of its own (more-files.ts).
        ...files.flatMap((a, i) => { const url = i > 0 ? urlOf(a) : null; return url ? [{ mid: fileMid(m.id, i + 1), ...same, body: cutText(placeholder(a), 2000), mediaUrl: url }] : [] }),
      ]
    })
    .sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
}

/** One customer's conversation's messages from Meta (at most 5 pages of 100). Null when Meta did not answer. */
async function conversationMessages(pageId: string, psid: string, platform: 'messenger' | 'instagram', token: string, fetchImpl: typeof fetch): Promise<GraphMessage[] | null> {
  const conv = await getJson(graph(`${encodeURIComponent(pageId)}/conversations?platform=${platform}&user_id=${encodeURIComponent(psid)}&fields=id`), token, fetchImpl)
  const id = (conv?.data as Array<{ id?: string }> | undefined)?.[0]?.id
  return id ? messagesOf(id, token, fetchImpl) : null
}

/** A conversation's messages by Meta's id of it (at most 5 pages of 100). Null when Meta did not answer. */
export async function messagesOf(id: string, token: string, fetchImpl: typeof fetch): Promise<GraphMessage[] | null> {
  const out: GraphMessage[] = []
  let url: string | null = graph(`${encodeURIComponent(id)}/messages?fields=id,from,created_time,message,attachments{mime_type,image_data,video_data,file_url,name,generic_template},shares{name,link}&limit=100`)
  for (let i = 0; url && i < 5; i++) {
    const page = await getJson(url, token, fetchImpl)
    if (!page) return out.length ? out : null
    out.push(...((page.data as GraphMessage[] | undefined) ?? []))
    url = ((page.paging as { next?: string } | undefined)?.next) ?? null
  }
  return out
}

/**
 * The files of customers' messages after the first (more-files.ts), put beside it once it is there. Kept as history: five photos sent together start
 * one template and one answer, not five. After `fillHistory`, which looks for what a new conversation lacks: this marks it as looked through. A
 * failure only warns.
 */
export async function keepMore(client: SupabaseClient, files: MoreFile[]): Promise<number> {
  if (!files.length) return 0
  const first = await client.from('lead_messages').select('external_id, contact_id, created_at').in('external_id', [...new Set(files.map(f => metaMid(f.mid)))])
  if (first.error) {
    console.error('a message’s other files were not kept:', first.error.message)
    return 0
  }
  const of = new Map((first.data as Array<{ external_id: string; contact_id: string; created_at: string }>).map(m => [m.external_id, m])), by = new Map<string, HistoryMessage[]>()
  for (const f of files) {
    const m = of.get(metaMid(f.mid))
    if (m) by.set(m.contact_id, [...(by.get(m.contact_id) ?? []), { ...f, at: m.created_at }])
  }
  let kept = 0
  for (const [contact, messages] of by) {
    const r = await client.rpc('lead_ingest_history', { p_contact: contact, p_messages: messages })
    if (r.error) console.error('a message’s other files were not kept:', r.error.message)
    else kept += Number(r.data ?? 0)
  }
  return kept
}

/**
 * The conversations a webhook delivery reached that Lead View has never filled in: their earlier messages from Meta,
 * handed to lead_ingest_history (the service role's alone — the webhook's client). A conversation Meta did not answer
 * for stays unfilled and is asked again on its next message. Returns how many messages were added.
 */
export async function fillHistory(client: SupabaseClient, contacts: string[], systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<number> {
  if (!contacts.length || !systemToken) return 0
  const wanted = await client.rpc('lead_history_wanted', { p_contacts: contacts })
  if (wanted.error) {
    console.error('lead_history_wanted failed:', wanted.error.message)
    return 0
  }
  let added = 0
  for (const c of (wanted.data ?? []) as Array<{ id: string; pageId: string; psid: string; channel?: string; self?: string | null }>) {
    const token = await pageToken(c.pageId, systemToken, fetchImpl)
    if (!token) continue
    const messages = await conversationMessages(c.pageId, c.psid, c.channel === 'instagram' ? 'instagram' : 'messenger', token, fetchImpl)
    if (!messages) continue
    const r = await client.rpc('lead_ingest_history', { p_contact: c.id, p_messages: historyOf(messages, c.self ?? c.pageId) })
    if (r.error) console.error('lead_ingest_history failed:', r.error.message)
    else added += Number(r.data ?? 0)
  }
  return added
}

/** "pageId:psid" → Messenger's unread count, for the conversations Meta lists first (the newest 200 per Page). */
export type MetaUnread = Map<string, number>

const UNREAD_TTL = 10_000
/** How old a count may be and still be shown while a new one is read. */
const UNREAD_KEEP = 10 * 60_000
/** How long a screen waits for Meta when nothing is kept; after it, Lead View's own counts stand until the next refresh. */
const UNREAD_WAIT = 400
const unreadCache = new Map<string, { at: number; counts: Map<string, number> }>()
const unreadAsking = new Map<string, Promise<Map<string, number> | null>>()

/** Lets the server finish the read after the screen has gone out. */
function finishLater(p: Promise<unknown>) {
  try { after(p) } catch { /* outside a request */ }
}

/**
 * One Page's unread counts as Business Suite shows them, kept per server instance. Meta takes 2-3 seconds to say them, so
 * no screen waits for it (2026-12-23 — the user: "Lead 的加载速度有点慢"): past 10 seconds the kept ones are shown and new
 * ones read behind; with none kept, 0.4 s at most. Null when there is nothing to show yet.
 */
async function pageUnread(pageId: string, systemToken: string, fetchImpl: typeof fetch, now: number): Promise<Map<string, number> | null> {
  const kept = unreadCache.get(pageId)
  if (kept && now - kept.at < UNREAD_TTL) return kept.counts
  let asking = unreadAsking.get(pageId)
  if (!asking) {
    asking = askUnread(pageId, systemToken, fetchImpl, now).catch(() => null).finally(() => unreadAsking.delete(pageId))
    unreadAsking.set(pageId, asking)
  }
  finishLater(asking)
  if (kept && now - kept.at < UNREAD_KEEP) return kept.counts
  let timer: ReturnType<typeof setTimeout> | undefined
  const first = await Promise.race([asking, new Promise<null>(r => { timer = setTimeout(() => r(null), UNREAD_WAIT) })])
  clearTimeout(timer)
  return first
}

/** The counts from Meta, kept. Null when Meta did not answer. */
async function askUnread(pageId: string, systemToken: string, fetchImpl: typeof fetch, now: number): Promise<Map<string, number> | null> {
  const token = await pageToken(pageId, systemToken, fetchImpl)
  if (!token) return null
  const counts = new Map<string, number>()
  let url: string | null = graph(`${encodeURIComponent(pageId)}/conversations?platform=messenger&fields=participants,unread_count&limit=100`)
  for (let i = 0; url && i < 2; i++) {
    const page = await getJson(url, token, fetchImpl)
    if (!page) return i ? counts : null
    for (const conv of (page.data as Array<{ participants?: { data?: Array<{ id?: string }> }; unread_count?: number }> | undefined) ?? []) {
      const who = conv.participants?.data?.find(p => p.id && p.id !== pageId)?.id
      if (who) counts.set(who, Number(conv.unread_count ?? 0))
    }
    url = ((page.paging as { next?: string } | undefined)?.next) ?? null
  }
  unreadCache.set(pageId, { at: now, counts })
  return counts
}

/** Messenger's own unread counts for these Pages. A Page Meta did not answer for is left out (Lead View's own count stands). */
export async function metaUnread(pageIds: string[], systemToken: string | undefined, fetchImpl: typeof fetch = fetch, now: number = Date.now()): Promise<MetaUnread> {
  const out: MetaUnread = new Map()
  if (!systemToken) return out
  await Promise.all([...new Set(pageIds.filter(Boolean))].map(async pageId => {
    const counts = await pageUnread(pageId, systemToken, fetchImpl, now)
    for (const [psid, n] of counts ?? []) out.set(`${pageId}:${psid}`, n)
  }))
  return out
}

/** Opening a chat in Lead View marks it read in Messenger, as opening it in Business Suite does. True when Meta took it. */
export async function markSeen(o: { pageId: string | null; psid: string | null }, systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!o.pageId || !o.psid || !systemToken) return false
  const token = await pageToken(o.pageId, systemToken, fetchImpl)
  if (!token) return false
  try {
    const res = await fetchImpl(graph(`${encodeURIComponent(o.pageId)}/messages`), {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: o.psid }, sender_action: 'mark_seen' }), signal: AbortSignal.timeout(5000),
    })
    if (res.ok) {
      // This chat reads 0 at once; the others keep their counts, and all are asked again on the next refresh.
      const kept = unreadCache.get(o.pageId)
      if (kept) unreadCache.set(o.pageId, { at: Math.min(kept.at, Date.now() - UNREAD_TTL), counts: new Map(kept.counts).set(o.psid, 0) })
      return true
    }
    // Refused for a message request or an old chat: Messenger keeps its count; Lead View's own read stands.
    console.warn('Messenger mark_seen refused:', res.status)
    return false
  } catch {
    return false
  }
}
