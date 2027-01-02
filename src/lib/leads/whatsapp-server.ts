import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  GRAPH_VERSION, fetchWhatsAppTemplatesFull, mediaMessage, reactionMessage, sendWhatsApp, templateMessage, textMessage, uploadWhatsAppMedia, windowOpen,
} from '@/lib/whatsapp/send'
import { adAccountName } from './ad-account'
import { FILE_LIMIT, type Delivered } from './messenger'
import { keepAndHear } from './voice/hear'
import { leadWhatsAppRows, sendableTemplates, waMediaKind, type LeadWaTemplate, type WhatsAppLines } from './whatsapp'

/** Lead View's WhatsApp with Meta and the database (lib/leads/whatsapp.ts has the rules; mig 20261214200000). */

const graph = (path: string) => `https://graph.facebook.com/${GRAPH_VERSION}/${path}`

export const WA_SHUT = 'More than 24 hours since the customer’s last message — WhatsApp takes only an approved template now.'
const WA_OFF = 'WhatsApp is not connected on this server (no Meta token).'
const WA_NO_NUMBER = 'This conversation has no WhatsApp number to send from.'

/** Which numbers are Lead View's. null = the database did not answer: the delivery must be asked for again, never guessed. */
export async function whatsAppLines(client: SupabaseClient): Promise<WhatsAppLines | null> {
  const { data, error } = await client.rpc('lead_whatsapp_lines')
  // Before mig 20261214200000 there is no such function, and no number of Lead View's.
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return { numbers: [], accounts: [] }
    console.error('lead_whatsapp_lines failed:', error.message)
    return null
  }
  const d = data as Partial<WhatsAppLines> | null
  return { numbers: d?.numbers ?? [], accounts: d?.accounts ?? [] }
}

/** Takes Lead View's half of a delivery: the messages, then what became of ours, then (later) the files' copies and what the voice notes say. */
export async function takeLeadWhatsApp(
  client: SupabaseClient, body: unknown, systemToken: string | undefined, later: (job: () => Promise<unknown>) => void,
): Promise<{ ok: true; messages: number } | { ok: false; error: string }> {
  const { messages, statuses, reactions } = leadWhatsAppRows(body)
  const rows = await Promise.all(messages.map(async m => (m.ad?.sourceId ? { ...m, ad: { ...m.ad, account: await adAccountName(m.ad.sourceId, systemToken) } } : m)))
  // With no message too: the delivery is logged there.
  const { data, error } = await client.rpc('lead_ingest_whatsapp', { p_messages: rows, p_payload: body })
  if (error) return { ok: false, error: error.message }
  const taken = Number((data as { messages?: number } | null)?.messages ?? 0)
  if (statuses.length) {
    const { error } = await client.rpc('lead_ingest_whatsapp_status', { p_statuses: statuses })
    if (error) console.warn('lead_ingest_whatsapp_status failed:', error.message)
  }
  if (reactions.length) {
    const { error } = await client.rpc('lead_ingest_whatsapp_reactions', { p_reactions: reactions })
    if (error) console.warn('lead_ingest_whatsapp_reactions failed:', error.message)
  }
  if (messages.some(m => m.mediaId)) later(() => keepAndHear(client))
  return { ok: true, messages: taken }
}

interface To { number: string | null; waId: string; lastInAt: string | null }

/** The token, and the window when the message needs it; else why not. */
function ready(to: To, token: string | undefined, now: Date, needsWindow = true): { number: string; token: string } | { error: string } {
  if (!to.number) return { error: WA_NO_NUMBER }
  if (needsWindow && !windowOpen(to.lastInAt, now)) return { error: WA_SHUT }
  if (!token) return { error: WA_OFF }
  return { number: to.number, token }
}

/** One reply; Meta's id or why not — never throws. */
export async function deliverWhatsApp(to: To & { body: string; replyToMid?: string | null }, systemToken: string | undefined, now: Date = new Date(), fetchImpl: typeof fetch = fetch): Promise<Delivered> {
  const r = ready(to, systemToken, now)
  if ('error' in r) return r
  const sent = await sendWhatsApp({ phoneNumberId: r.number, token: r.token, message: textMessage(to.waId, to.body, to.replyToMid) }, fetchImpl)
  return sent.ok ? { mid: sent.wamid } : { error: sent.error }
}

/**
 * One photo, video, voice note or file, with its words under it — as the CRM sends them (sendCrmMedia): an Ogg Opus
 * recording as a voice message, an iPhone video as MP4, and what WhatsApp will not show in place as a document.
 */
export async function deliverWhatsAppFile(
  to: To & { caption: string }, file: Blob, filename: string, mime: string, systemToken: string | undefined, now: Date = new Date(), fetchImpl: typeof fetch = fetch,
): Promise<Delivered> {
  const r = ready(to, systemToken, now)
  if ('error' in r) return r
  if (file.size > FILE_LIMIT) return { error: 'Lead View sends a photo or file up to 25 MB.' }
  const type = (mime || file.type || 'application/octet-stream').split(';')[0].trim()
  let kind = waMediaKind(type, file.size)
  const opus = kind === 'audio' && type === 'audio/ogg'
  const sendAs = async (k: typeof kind, voice = false) => {
    const mov = k === 'video' && type === 'video/quicktime'
    const name = mov ? filename.replace(/\.mov$/i, '') + '.mp4' : filename
    const up = await uploadWhatsAppMedia({ phoneNumberId: r.number, token: r.token, file: new Blob([file], { type: mov ? 'video/mp4' : k === 'audio' && opus ? 'audio/ogg; codecs=opus' : type }), filename: name }, fetchImpl)
    return up.ok ? sendWhatsApp({ phoneNumberId: r.number, token: r.token, message: mediaMessage(to.waId, k, up.id, to.caption, name, voice) }, fetchImpl) : up
  }
  let sent = await sendAs(kind, opus)
  if (!sent.ok && opus) sent = await sendAs(kind)
  if (!sent.ok && (kind === 'video' || kind === 'audio')) { kind = 'document'; sent = await sendAs(kind) }
  if (!sent.ok) return { error: sent.error }
  // WhatsApp takes no words with a voice note: they follow as their own message.
  if (kind === 'audio' && to.caption) await sendWhatsApp({ phoneNumberId: r.number, token: r.token, message: textMessage(to.waId, to.caption) }, fetchImpl)
  return { mid: sent.wamid }
}

/** Our emoji on the customer's message (null takes it back). Null when Meta took it, else why not. */
export async function reactWhatsApp(to: { number: string | null; waId: string; mid: string }, emoji: string | null, systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  if (!to.number) return WA_NO_NUMBER
  if (!systemToken) return WA_OFF
  const sent = await sendWhatsApp({ phoneNumberId: to.number, token: systemToken, message: reactionMessage(to.waId, to.mid, emoji ?? '') }, fetchImpl)
  return sent.ok ? null : sent.error
}

/** The customer sees their messages read (the blue ticks), as Messenger's "Seen". Best effort. */
export async function readWhatsApp(number: string | null, mid: string | null, systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!number || !mid || !systemToken) return
  try {
    await fetchImpl(graph(`${encodeURIComponent(number)}/messages`), {
      method: 'POST', headers: { Authorization: `Bearer ${systemToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: mid }), signal: AbortSignal.timeout(3000),
    })
  } catch {
    // Not told: the next opening tells it.
  }
}

/** An approved template: the one message WhatsApp takes past 24 hours. */
export async function deliverWhatsAppTemplate(
  to: { number: string | null; waId: string }, t: { name: string; language: string; params: string[] }, systemToken: string | undefined, fetchImpl: typeof fetch = fetch,
): Promise<Delivered> {
  const r = ready({ ...to, lastInAt: null }, systemToken, new Date(), false)
  if ('error' in r) return r
  const sent = await sendWhatsApp({ phoneNumberId: r.number, token: r.token, message: templateMessage(to.waId, t.name, t.language, t.params) }, fetchImpl)
  return sent.ok ? { mid: sent.wamid } : { error: sent.error }
}

/** The templates of the number's own WhatsApp Business Account that Lead View can send. */
export async function accountTemplates(account: string, systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; templates: LeadWaTemplate[] } | { ok: false; error: string }> {
  if (!systemToken) return { ok: false, error: WA_OFF }
  const r = await fetchWhatsAppTemplatesFull({ wabaId: account, token: systemToken }, fetchImpl)
  return r.ok ? { ok: true, templates: sendableTemplates(r.rows) } : r
}

export interface WaLine { id: string; phone: string; name: string; nameStatus: string; registered: boolean }

/** A WhatsApp Business Account's numbers (Settings › Connect page), or why Meta did not give them. */
export async function accountNumbers(account: string, systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; lines: WaLine[] } | { ok: false; error: string }> {
  if (!systemToken) return { ok: false, error: WA_OFF }
  try {
    const res = await fetchImpl(graph(`${encodeURIComponent(account)}/phone_numbers?fields=id,display_phone_number,verified_name,name_status,platform_type,status&limit=50`), {
      headers: { Authorization: `Bearer ${systemToken}` }, cache: 'no-store', signal: AbortSignal.timeout(8000),
    })
    const json = (await res.json().catch(() => null)) as { data?: Array<{ id?: string; display_phone_number?: string; verified_name?: string; name_status?: string; platform_type?: string; status?: string }> } | null
    if (!res.ok || !json?.data) return { ok: false, error: 'Meta did not open that WhatsApp Business Account — check its ID, and that RevTeam CRM has Full control of it.' }
    return {
      ok: true,
      lines: json.data.flatMap(n => (n.id && /^\d{5,30}$/.test(n.id)
        ? [{ id: n.id, phone: n.display_phone_number ?? n.id, name: n.verified_name ?? '', nameStatus: n.name_status ?? '', registered: n.platform_type === 'CLOUD_API' }] : [])),
    }
  } catch {
    return { ok: false, error: 'Meta could not be reached. Please try again.' }
  }
}

/** Subscribe the app to an account's messages, or stop (idempotent at Meta). Null when done, else why not. */
export async function subscribeAccount(account: string, on: boolean, systemToken: string | undefined, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  if (!systemToken) return WA_OFF
  try {
    const res = await fetchImpl(graph(`${encodeURIComponent(account)}/subscribed_apps`), {
      method: on ? 'POST' : 'DELETE', headers: { Authorization: `Bearer ${systemToken}` }, cache: 'no-store', signal: AbortSignal.timeout(8000),
    })
    const json = (await res.json().catch(() => null)) as { success?: boolean; error?: { message?: string } } | null
    if (res.ok && json?.success) return null
    console.error('[lead-whatsapp] subscribed_apps refused', res.status, json?.error?.message)
    return 'Meta did not hand that account’s messages to the portal. Please try again.'
  } catch {
    return 'Meta could not be reached. Please try again.'
  }
}
