// Lead View › a Messenger delivery's events for the brands' Pages (2026-10-27, mig 20261027130000). Two things the CRM's
// parser leaves out matter to Lead View:
//   - `standby`: while Meta's AI (or another app) holds a conversation, its customer's messages reach this app as standby
//     events, not messaging ones — the same shape, read here as messages, so Lead View sees every customer;
//   - echoes: what the Page sends — from Business Suite, its AI, the phone — comes back marked is_echo, and is kept on the
//     conversation (lead_ingest_page_replies) unless this app sent it (its app_id), which Lead View has already.
// The CRM's Pages are never read here (its parser and functions are unchanged).

import { adOf, metaMediaUrl, parseMessengerDelivery, type MsgInbound, type MsgKind, type Referral } from '@/lib/messenger/webhook'
import { OPTION_PAYLOAD } from './messenger'
import { cutText } from './cut'
import { fileMid, moreIn, type MoreFile } from './more-files'

export interface PageReply {
  externalId: string
  pageId: string
  /** The customer the Page wrote to. */
  psid: string
  kind: MsgKind
  body: string | null
  /** A photo, video, voice note or file the Page sent: Meta's own address (mig 20261027180000; it expires after a while). */
  mediaUrl?: string | null
  /** Meta's id of the message this reply quotes (mig 20261027220000). */
  replyToMid?: string | null
  sentAt: string
}

type Ev = {
  sender?: { id?: string }
  recipient?: { id?: string }
  timestamp?: number
  referral?: Referral
  postback?: unknown
  message?: { mid?: string; text?: string; quick_reply?: { payload?: string }; is_echo?: boolean; app_id?: number | string; attachments?: Array<{ type?: string; title?: string; payload?: TemplatePayload & { sticker_id?: number; url?: string } }>; reply_to?: { mid?: string } }
}

type TemplateButton = { title?: string }
type TemplatePayload = { text?: string; buttons?: TemplateButton[]; elements?: Array<{ title?: string; subtitle?: string; buttons?: TemplateButton[] }> }

/**
 * The words of a card the Page sent (2026-10-28 — the user, a "[Message]" in Lead View where Business Suite showed a
 * greeting with three buttons): Meta's `template` attachment — a button template (its title or text, then its
 * buttons) or a generic one (each card's title, subtitle and buttons). A button reads "▸ <title>". Null for anything else.
 */
export function templateText(a: { type?: string; title?: string; payload?: TemplatePayload } | undefined): string | null {
  if (a?.type !== 'template' || !a.payload) return null
  const buttons = (bs?: TemplateButton[]) => (bs ?? []).map(b => b.title?.trim()).filter(Boolean).map(t => '▸ ' + t)
  const parts = [a.title?.trim() || a.payload.text?.trim() || '', ...buttons(a.payload.buttons)]
  for (const el of a.payload.elements ?? []) parts.push(...[el.title?.trim(), el.subtitle?.trim()].filter((x): x is string => !!x), ...buttons(el.buttons))
  const text = parts.filter(Boolean).join('\n')
  return text ? cutText(text, 2000) : null
}

const KINDS: Record<string, MsgKind> = { image: 'image', video: 'video', audio: 'audio', file: 'document', location: 'location' }

/** Meta's receipts for the brands' Pages (mig 20261027190000): messages delivered (their ids) and read (a watermark). */
export interface PageReceipts {
  delivered: { externalId: string }[]
  reads: { pageId: string; psid: string; watermark: string }[]
}

/**
 * A customer who already has a thread tapping an ad again (2026-10-29, mig 20261029170010): Meta says so by a referral on
 * its own (type OPEN_THREAD), with the ad's id and title and no message. lead_ingest_ad_return keeps the ad and asks the
 * reply rules again on their next message.
 */
export interface AdReturn { pageId: string; psid: string; ad: MsgInbound['ad'] }

/**
 * The Lead View Pages' customer messages (messaging and standby), the Page's own replies sent from elsewhere, receipts and returns from an ad.
 * `more`: the files of customers' messages after the first, kept once their message is (meta-sync.ts › keepMore).
 */
export function leadPageEvents(body: unknown, crmPages: Set<string>, ourAppId: string | undefined): { messages: MsgInbound[]; replies: PageReply[]; receipts: PageReceipts; returns: AdReturn[]; more: MoreFile[] } {
  const b = body as { object?: string; entry?: Array<{ id?: string; time?: number; messaging?: Ev[]; standby?: Ev[] }> } | null
  if (b?.object !== 'page' || !Array.isArray(b.entry)) return { messages: [], replies: [], receipts: { delivered: [], reads: [] }, returns: [], more: [] }
  const entries = b.entry
    .filter(e => e?.id && !crmPages.has(e.id))
    .map(e => ({ ...e, messaging: [...(Array.isArray(e.messaging) ? e.messaging : []), ...(Array.isArray(e.standby) ? e.standby : [])] }))
  const parsed = parseMessengerDelivery({ object: 'page', entry: entries })
  // A tapped template button carries its whole option (lib/leads/messenger.ts `messageOf`): the customer's message reads
  // as that option, not the button's 20 characters.
  const options = new Map<string, string>()
  for (const e of entries) for (const ev of e.messaging) {
    const p = ev?.message?.quick_reply?.payload
    if (ev?.message?.mid && p?.startsWith(OPTION_PAYLOAD) && p.length > OPTION_PAYLOAD.length) options.set(ev.message.mid, p.slice(OPTION_PAYLOAD.length))
  }
  const messages = parsed.messages.map(m => (options.has(m.externalId) ? { ...m, body: options.get(m.externalId)! } : m))
  const replies: PageReply[] = []
  for (const e of entries) {
    for (const ev of e.messaging) {
      const m = ev?.message
      if (!m?.is_echo || !m.mid || !ev.recipient?.id) continue
      if (ourAppId && String(m.app_id ?? '') === ourAppId) continue // sent by Lead View itself
      const first = m.attachments?.[0]
      const card = m.text ? null : templateText(first)
      const kind: MsgKind = m.text || card ? 'text' : first ? (first.type === 'image' && first.payload?.sticker_id ? 'sticker' : KINDS[first.type ?? ''] ?? 'other') : 'text'
      const sentAt = new Date(typeof ev.timestamp === 'number' ? ev.timestamp : Date.now()).toISOString()
      replies.push({
        externalId: m.mid, pageId: e.id!, psid: ev.recipient.id, kind, body: m.text ?? card,
        ...(['image', 'video', 'audio', 'file'].includes(first?.type ?? '') && metaMediaUrl(first?.payload?.url) ? { mediaUrl: metaMediaUrl(first?.payload?.url) } : {}),
        ...(m.reply_to?.mid ? { replyToMid: m.reply_to.mid } : {}),
        sentAt,
      })
      // What the Page sends starts nothing here, so its other files go in with it.
      for (const f of moreIn(m.attachments)) replies.push({ externalId: fileMid(m.mid, f.place), pageId: e.id!, psid: ev.recipient.id, kind: f.kind, body: f.body, mediaUrl: f.mediaUrl, sentAt })
    }
  }
  // A referral on its own, from a customer (never the Page itself).
  const returns: AdReturn[] = []
  for (const e of entries) for (const ev of e.messaging) {
    if (!ev?.referral || ev.message || ev.postback || !ev.sender?.id || ev.sender.id === e.id) continue
    const ad = adOf(ev.referral, e.id)
    if (ad?.sourceId) returns.push({ pageId: e.id!, psid: ev.sender.id, ad })
  }
  const more = entries.flatMap(e => e.messaging.flatMap(({ message: m }) => (m?.mid && !m.is_echo ? moreIn(m.attachments).map((f): MoreFile => ({ mid: fileMid(m.mid!, f.place), in: true, body: f.body, mediaUrl: f.mediaUrl })) : [])))
  return { messages, replies, receipts: { delivered: parsed.delivered, reads: parsed.reads }, returns, more }
}
