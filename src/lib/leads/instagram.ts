// Lead View › Instagram Direct in (2026-10-27, mig 20261027110010). Instagram messaging through Facebook login reaches
// the Messenger webhook as object "instagram": each entry is one of our Instagram professional accounts, each sender an
// Instagram-scoped id (IGSID), and the events are shaped as Messenger's — so Messenger's parser reads them, the entry's
// id being the Instagram account where Messenger's is the Page. Everything Instagram sends is Lead View's (the CRM takes
// no Instagram). A reply goes out through the Facebook Page the account is linked to (lib/leads/messenger.ts › deliver,
// the Page kept on the conversation by the ingest), so only the way IN is new here.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MsgInbound } from '@/lib/messenger/webhook'
import { pageToken } from '@/lib/messenger/send'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { adAccountName } from './ad-account'
import { sendLeadOutbox } from './messenger-outbox'
import { answerLeads } from './ai-answer'
import { leadPageEvents, type PageReply } from './page-events'
import type { MoreFile } from './more-files'
import { fillHistory, keepMore } from './meta-sync'
import { keepAndHear } from './voice/hear'

const graph = (path: string) => `https://graph.facebook.com/${GRAPH_VERSION}/${path}`

/**
 * Instagram's messages from a webhook delivery, and what the account itself sent from elsewhere (its echoes — the
 * Instagram app, Business Suite, Instagram's automatic answer; 2026-12-29); none unless it is object "instagram".
 * `pageId` holds the IG account.
 */
export function parseInstagramDelivery(body: unknown, ourAppId?: string): { messages: MsgInbound[]; replies: PageReply[]; more: MoreFile[] } {
  const b = body as { object?: string } | null
  if (b?.object !== 'instagram') return { messages: [], replies: [], more: [] }
  const { messages, replies, more } = leadPageEvents({ ...b, object: 'page' }, new Set(), ourAppId)
  return { messages, replies, more }
}

let pagesOf: { at: number; map: Map<string, string> } | null = null
const PAGES_MS = 10 * 60 * 1000

/** Instagram account → the Facebook Page it is linked to, as the system user sees them; kept ten minutes. */
export async function instagramPages(systemToken: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Map<string, string>> {
  if (pagesOf && now - pagesOf.at < PAGES_MS) return pagesOf.map
  const map = new Map<string, string>()
  try {
    const res = await fetchImpl(graph('me/accounts?fields=id,instagram_business_account&limit=100'), {
      headers: { Authorization: `Bearer ${systemToken}` }, signal: AbortSignal.timeout(3000),
    })
    const json = res.ok ? ((await res.json()) as { data?: Array<{ id?: string; instagram_business_account?: { id?: string } }> }) : null
    for (const p of json?.data ?? []) if (p.id && p.instagram_business_account?.id) map.set(p.instagram_business_account.id, p.id)
  } catch {
    // Meta did not answer: no names this time; the messages still go in.
  }
  pagesOf = { at: now, map }
  return map
}

/** The Instagram user's name, else their username, or null — asked with the linked Page's token. */
export async function instagramName(igsid: string, token: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  if (!/^[0-9]{5,32}$/.test(igsid)) return null
  try {
    const res = await fetchImpl(graph(`${igsid}?fields=name,username`), {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(3000),
    })
    const json = res.ok ? ((await res.json()) as { name?: string; username?: string }) : null
    return json?.name?.trim() || json?.username?.trim() || null
  } catch {
    return null
  }
}

/**
 * An echo is kept this long after it came: Instagram does not always say which app sent it, and by then a reply of Lead
 * View's own has Meta's id, so it is not kept twice.
 */
export const ECHO_WAIT_MS = 10_000

/**
 * Takes a delivery's Instagram messages into Lead View: names and ad accounts asked of Meta (best effort), then the one
 * ingest function, then — once Meta has its answer — the templates' messages. Answers what the ingest said, or its error.
 */
export async function takeInstagram(
  client: SupabaseClient,
  messages: MsgInbound[],
  systemToken: string | undefined,
  later: (job: () => Promise<unknown>) => void,
  replies: PageReply[] = [],
  more: MoreFile[] = [],
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  if (replies.length) later(async () => {
    await new Promise(r => setTimeout(r, ECHO_WAIT_MS))
    // Lost here, it is found by /api/lead-sync.
    const kept = await client.rpc('lead_ingest_page_replies', { p_messages: replies })
    if (kept.error) console.warn('lead_ingest_page_replies (Instagram) failed:', kept.error.message)
    else await keepAndHear(client)
  })
  if (!messages.length) return { ok: true, data: { messages: 0 } }
  const rows = await Promise.all(messages.map(async m => {
    let name: string | null = null
    if (systemToken) {
      const page = (await instagramPages(systemToken)).get(m.pageId)
      const token = page ? await pageToken(page, systemToken) : null
      name = token ? await instagramName(m.psid, token) : null
    }
    const ad = m.ad?.sourceId ? { ...m.ad, account: await adAccountName(m.ad.sourceId, systemToken) } : m.ad
    return { ...m, name, ad }
  }))
  const { data, error } = await client.rpc('lead_ingest_instagram', { p_messages: rows })
  if (error) return { ok: false, error: error.message }
  const contacts = ((data as { contacts?: string[] } | null)?.contacts ?? []).filter(Boolean)
  // …then the AI Agent answers the conversations in its hands (lib/leads/ai-answer.ts).
  if (contacts.length) later(() => sendLeadOutbox(client, contacts, systemToken).then(() => answerLeads(client, contacts, systemToken)))
  // …and a conversation never filled in gets its earlier messages, then its photos are copied, as Messenger's.
  if (contacts.length) later(() => fillHistory(client, contacts, systemToken).then(() => keepMore(client, more)).then(() => keepAndHear(client)))
  return { ok: true, data }
}

/** For tests: forget the accounts' Pages. */
export function forgetInstagramPages(): void {
  pagesOf = null
}
