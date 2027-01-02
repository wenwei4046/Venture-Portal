// Lead View › Inbox v2 (2026-10-22, the redesign v2 handoff `docs/design_handoff_lead_view_inbox/Inbox v2.dc.html`):
// what the screen works out — the columns' widths kept in the browser, who is replying now, where the phone
// stands. Pure, tested in inbox.test.ts.

import type { LeadContact, LeadMessage } from './types'

/** The browser's memory of the Inbox's columns (the handoff's key and shape). */
export const LAYOUT_KEY = 'inboxv2-layout'
export const LIST_W = { start: 304, min: 230, max: 460 } as const
export const RIGHT_W = { start: 352, min: 290, max: 520 } as const

export interface InboxLayout {
  listW: number
  rightW: number
}

export function clampWidth(value: number, range: { start: number; min: number; max: number }): number {
  if (!Number.isFinite(value)) return range.start
  return Math.max(range.min, Math.min(range.max, Math.round(value)))
}

/** What the browser kept, or the handoff's widths — never a width outside a column's range. */
export function readLayout(raw: string | null): InboxLayout {
  let kept: Partial<Record<keyof InboxLayout, unknown>> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object') kept = parsed as typeof kept
  } catch {
    kept = {}
  }
  const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback)
  return {
    listW: clampWidth(num(kept.listW, LIST_W.start), LIST_W),
    rightW: clampWidth(num(kept.rightW, RIGHT_W.start), RIGHT_W),
  }
}

/**
 * The two right-hand panels (2026-10-23, the user: the customer panel "默认展开，但可收起", the timeline "独立做在右手边，
 * 默认收起"): open or folded to a rail, as this browser last left them.
 */
export const PANELS_KEY = 'inboxv2-panels'
export const LOG_W = 300
export interface InboxPanels { card: boolean; log: boolean }
export function readPanels(raw: string | null): InboxPanels {
  try {
    const p: unknown = raw ? JSON.parse(raw) : {}
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    return { card: o.card !== false, log: o.log === true }
  } catch {
    return { card: true, log: false }
  }
}

export type Replier = { kind: 'cs'; label: string } | { kind: 'template'; label: string }

/**
 * Who answers this chat now — the header's NOW pill. A button flow still waiting on the customer is replying
 * ("Template · Sofa enquiry"); otherwise Customer Service, by the signed-in name. The AI Agent never replies by
 * itself yet (copilot only), so it is never NOW.
 */
export function replyingNow(contact: Pick<LeadContact, 'flowState' | 'flowName'>, csName: string): Replier {
  if (contact.flowState === 'running') return { kind: 'template', label: `Template · ${contact.flowName?.trim() || 'Automation'}` }
  return { kind: 'cs', label: `CS · ${csName}` }
}

export type PhoneStage = 'none' | 'detected' | 'confirmed' | 'handed'

/** Where the phone card stands: handed over beats everything; else the phone's own state. */
export function phoneStage(contact: Pick<LeadContact, 'handedAt' | 'phone' | 'phoneState'>): PhoneStage {
  if (contact.handedAt) return 'handed'
  if (!contact.phone || contact.phoneState === 'none') return 'none'
  return contact.phoneState
}

/** The card's three steps, lit up to where it stands. */
export function phoneSteps(stage: PhoneStage): Array<{ label: 'Found' | 'Confirmed' | 'Handed'; reached: boolean }> {
  const reached = stage === 'none' ? -1 : ['detected', 'confirmed', 'handed'].indexOf(stage)
  return (['Found', 'Confirmed', 'Handed'] as const).map((label, i) => ({ label, reached: i <= reached }))
}

/** A visit day the date box can show (YYYY-MM-DD); anything else typed before Inbox v2 is kept as words. */
export function isVisitDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim())
}

/**
 * The list as Messenger counts it (mig 20261028100000 — the user: "我需要跟msg 一摸一样"): a real Messenger conversation
 * whose Page and customer Meta listed takes Messenger's own unread count (Business Suite's); a test, an Instagram one
 * or one Meta did not list keeps Lead View's own. `counts` is keyed "pageId:psid" (lib/leads/meta-sync.ts).
 */
export function withMetaUnread(contacts: LeadContact[], counts: Map<string, number>): LeadContact[] {
  return contacts.map(c => {
    // Opened here by anyone of ours since the customer's last message: read, whatever Messenger still says — Meta
    // refuses our "seen" on a message request or an old chat and keeps its count (2026-12-15).
    if (c.read) return c.unread ? { ...c, unread: 0 } : c
    if (c.isTest || c.channel !== 'messenger' || !c.pageId || !c.psid) return c
    const n = counts.get(`${c.pageId}:${c.psid}`)
    return n === undefined ? c : { ...c, unread: n }
  })
}

/**
 * Messenger's own notes — lines Meta writes into the chat as the Page's messages, which Messenger draws as grey lines in
 * the middle, not bubbles (2026-10-28 — the user, Lead View beside Business Suite: "为什么不一样？", then "聊天室能不能就
 * 做到跟msg 一样，改很多次了"). Every kind the Pages' chats held that day: a customer answering an ad, a post or the
 * automated welcome, an auto-label, a conversation assigned. Meta marks only the last (tag admin_text), so they are
 * known by their words. The note as drawn (its first sentence, no full stop), else null.
 */
const NOTES: RegExp[] = [
  /^(.{1,120} replied to an ad).?$/,
  /^(.{1,120} replied to a post).?$/,
  /^(.{1,120} replied to your automated welcome message).(?: To change or remove this greeting, visit Messaging settings.)?$/,
  /^(Auto-label (?:added|removed): .{1,160}?).?$/,
  /^(.{1,80} (?:assigned|unassigned|reassigned) this conversation(?: to .{1,80}?)?).?$/,
  /^(.{1,80} (?:marked this conversation as (?:done|unread|read|spam)|moved this conversation to .{1,40}?)).?$/,
]
/** Meta's line over a chat it made from a comment on a post (2026-12-15), in the Page's language; the note as drawn, else null. */
const COMMENT_NOTES: RegExp[] = [
  /^Facebook created this chat because (.{1,120}? commented on your post)/,
  /^Facebook 创建这个聊天是因为\s*(.{1,120}?评论了你的帖子)/,
  /^(You are responding to a user comment to a post on your Page)/,
  /^(你正在回复你的公共主页帖上的用户评论)/,
]
export function commentNote(body: string): string | null {
  for (const re of COMMENT_NOTES) {
    const hit = re.exec(body.trim())
    if (hit) return hit[1]
  }
  return null
}

export function noteOf(m: Pick<LeadMessage, 'direction' | 'body'>): string | null {
  if (m.direction !== 'out') return null
  const body = m.body.trim()
  for (const re of NOTES) {
    const hit = re.exec(body)
    if (hit) return hit[1]
  }
  return commentNote(body)
}

/**
 * Where each message stands in its run — Messenger names the sender once over a run of one sender's messages and
 * writes the time once under it. A run: the same side and sender, each within two minutes of the one before, on the
 * same day, no note between.
 */
export function runsOf<T extends Pick<LeadMessage, 'direction' | 'sender' | 'byName' | 'at' | 'body'>>(messages: T[], day: (iso: string) => string): Array<{ first: boolean; last: boolean }> {
  const key = (m: T) => (noteOf(m) ? null : `${m.direction}|${m.sender}|${m.byName ?? ''}`)
  const joins = (a: T | undefined, b: T | undefined) => !!a && !!b && key(a) !== null && key(a) === key(b)
    && Date.parse(b.at) - Date.parse(a.at) <= 120_000 && day(a.at) === day(b.at)
  return messages.map((m, i) => ({ first: !joins(messages[i - 1], m), last: !joins(m, messages[i + 1]) }))
}

/**
 * A chat in Messenger's order: by time, and within one second (Meta's times are to the second) the ad note before
 * what the Page sent with it, as Messenger shows it. Otherwise the order handed in stays.
 */
export function inMessengerOrder<T extends Pick<LeadMessage, 'direction' | 'body' | 'at'>>(messages: T[]): T[] {
  const sec = (m: T) => Math.floor(Date.parse(m.at) / 1000)
  return messages
    .map((m, i) => ({ m, i }))
    .sort((a, b) => sec(a.m) - sec(b.m) || Number(!noteOf(a.m)) - Number(!noteOf(b.m)) || a.i - b.i)
    .map(x => x.m)
}

/**
 * A Principal reads a chat without reading it away (2026-12-10 — the user: "我需要设定自己和老板成为principal，点开聊天室
 * 不会消除"): opening it leaves its unread count, its Unread mark and Messenger's own count as they were, so Customer
 * Service still sees it waiting. The real account's role — a Principal viewing as somebody is still the Principal.
 */
export function readsWithoutSeeing(user: { role: string; actualRole?: string }): boolean {
  return (user.actualRole ?? user.role) === 'principal'
}

/** The list's unread badge (mig 20261027160000), as WhatsApp writes it: the number, 99+ past 99. */
export function unreadLabel(n: number): string {
  return n > 99 ? '99+' : String(n)
}

/**
 * What a message's file is, to draw it as Messenger does: by its type when Lead View sent it, else by Meta's label. A voice
 * note goes by its label first: Messenger keeps many as an mp4 with no picture in it (`video/mp4`).
 */
export function mediaKind(mime: string | null | undefined, body: string): 'image' | 'video' | 'audio' | 'file' {
  if (body.startsWith('[Voice message]')) return 'audio'
  if (mime) return mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file'
  return /^\[(Photo|Sticker)\]/.test(body) ? 'image' : body.startsWith('[Video]') ? 'video' : 'file'
}

/** Only a label standing for the file ("[Photo]", "[File] plan.pdf") — not shown beside the file itself, as Messenger shows none. */
export function isMediaPlaceholder(body: string): boolean {
  return /^\[(Photo|Video|Voice message|Sticker|File)\]( [^\n]*)?$/.test(body.trim())
}

/** A file's name as the chat shows it: "[File] name" says it, else its path's less our prefixes (a uuid, meta-<id>-). */
export function mediaFileName(m: Pick<LeadMessage, 'body' | 'mediaPath'>): string {
  const named = /^\[File\] (.+)$/.exec(m.body.trim())?.[1]?.trim()
  if (named) return named
  if (!m.mediaPath) return 'Attachment'
  return m.mediaPath.replace(/^.*\//, '').replace(/^[0-9a-f-]{36}-/, '').replace(/^meta-\d+-/, '') || 'Attachment'
}

/** The name a forwarded file gets in the other conversation's folder (no slashes, an extension for a bare photo). */
export function forwardName(m: Pick<LeadMessage, 'body' | 'mediaPath' | 'mediaMime'>): string {
  const name = mediaFileName(m).replace(/[\\/]/g, '_').slice(-120)
  if (name !== 'Attachment') return name
  const mime = m.mediaMime ?? ''
  return mime.startsWith('image/') ? 'photo.jpg' : mime.startsWith('video/') ? 'video.mp4' : mime.startsWith('audio/') ? 'voice.m4a' : 'file'
}

/** What became of a message out, as WhatsApp ticks it: one tick sent, two delivered, two blue read (Meta's receipts). */
export type Receipt = 'recorded' | 'failed' | 'sent' | 'delivered' | 'read'
export function receiptOf(m: Pick<LeadMessage, 'direction' | 'delivery' | 'at'>, c: Pick<LeadContact, 'deliveredAt' | 'readAt'> | null): Receipt | null {
  if (m.direction !== 'out') return null
  if (m.delivery !== 'sent') return m.delivery
  const at = Date.parse(m.at)
  if (c?.readAt && Date.parse(c.readAt) >= at) return 'read'
  if (c?.deliveredAt && Date.parse(c.deliveredAt) >= at) return 'delivered'
  return 'sent'
}

/** How many conversations each brand has in what the list shows now (its status tab and search), and all of them. */
export function brandCounts(rows: Array<Pick<LeadContact, 'brandId'> & { n?: number }>): Record<string, number> {
  const n: Record<string, number> = { all: 0 }
  for (const r of rows) {
    n.all += r.n ?? 1
    n[r.brandId] = (n[r.brandId] ?? 0) + (r.n ?? 1)
  }
  return n
}

// ── Lead View v2 (2026-11-02, the handoff `docs/design_handoff_lead_view_v2`, §7.1 — `renderVals` of the reference) ──

/** The phone block's label: "Phone", "· found in the chat", "· confirmed" (handed too), or "· added by you" (typed). */
export function phoneLabel(c: Pick<LeadContact, 'phone' | 'phoneState' | 'handedAt' | 'phoneTyped'>): string {
  if (!c.phone || c.phoneState === 'none') return 'Phone'
  if (c.phoneTyped) return 'Phone · added by you'
  if (c.handedAt || c.phoneState === 'confirmed') return 'Phone · confirmed'
  return 'Phone · found in the chat'
}

export type RowTone = 'rust' | 'pos' | 'muted'

/**
 * A row's status line (the reference's `status` / `stC`): where the lead stands for CS — rust while it waits, green once
 * handed, muted otherwise.
 */
export function rowStatus(c: Pick<LeadContact, 'phone' | 'phoneState' | 'handedAt' | 'handedSalesName' | 'flowState' | 'flowName' | 'apptAt' | 'cameAt'>, state: 'waiting' | 'answered' | 'handed'): { text: string; tone: RowTone } {
  const tone: RowTone = state === 'waiting' ? 'rust' : state === 'handed' ? 'pos' : 'muted'
  if (c.handedAt) return { text: `Handed to ${c.handedSalesName ?? 'Sales group'}`, tone }
  if (c.cameAt || c.apptAt) return { text: c.cameAt ? 'Came' : 'Visit booked', tone }
  if (c.flowState === 'running') return { text: `Template · ${c.flowName?.trim() || 'running'}`, tone }
  if (!c.phone || c.phoneState === 'none') return { text: state === 'waiting' ? 'No phone yet' : 'Follow up', tone }
  return { text: c.phoneState === 'detected' ? 'Phone found' : 'Phone confirmed', tone }
}

/** The chat header's line: "2990s mini · Instagram · Organic · since 17 Oct" (an ad: "Ad · <its name>"). */
export function chatSub(brand: string, channel: string, ad: string, since: string): string {
  return [brand, channel, ad ? `Ad · ${ad}` : 'Organic', `since ${since}`].filter(Boolean).join(' · ')
}

/** A visit day as the panel shows it: 2026-10-24 → "Sat 24 Oct"; words typed before the date box stay as typed. */
export function visitShown(value: string): string {
  if (!isVisitDate(value)) return value
  const d = new Date(value.trim() + 'T00:00:00Z')
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]
  return `${DAY} ${d.getUTCDate()} ${MON}`
}

/** Who an outgoing message is from, as the bubble's byline reads: "CS · Mei Ling", "Template · Size question", "✦ AI Agent". */
export function bylineOf(m: Pick<LeadMessage, 'sender' | 'byName'>): string {
  if (m.sender === 'cs') return `CS · ${m.byName}`
  // A visit's reminder says so, with what the team calls its agent (lib/bookings/remind-send.ts): "✦ Nino · Reminder".
  if (m.sender === 'ai') return `✦ ${m.byName.endsWith(' · Reminder') ? m.byName : 'AI Agent'}`
  if (m.sender === 'campaign') return `Campaign · ${m.byName}`
  if (m.sender === 'page') return `Page · ${m.byName || 'Business Suite'}`
  return `Template · ${m.byName}`
}

/**
 * The reply window under the chat's head (2026-12-11 — the user: "会有7天的回复时间限制，我要让客服清楚的卡到目前的时间线，
 * 然后她能在时间内尽快去f/up"). Messenger lets a person reply for 7 days after the customer's last message (Human Agent,
 * lib/messenger/send.ts); templates and the AI only for the first 24 hours. `pct` = how much of the 7 days has gone.
 * tone: ok (more than 2 days left), soon (under 2 days), last (under 24 hours), shut.
 */
export const REPLY_DAYS = 7
export interface ReplyWindow { pct: number; tone: 'ok' | 'soon' | 'last' | 'shut'; left: string; autoOpen: boolean; endsAt: number }
/** WhatsApp's window is one day (`days` 1): a person too may only send an approved template after it. */
export function replyWindowOf(lastInAt: string | null | undefined, now: number, days = REPLY_DAYS): ReplyWindow | null {
  const t = lastInAt ? Date.parse(lastInAt) : NaN
  if (!Number.isFinite(t)) return null
  const span = days * 864e5
  const [soon, last] = days === 1 ? [8 * 36e5, 2 * 36e5] : [2 * 864e5, 864e5]
  const gone = Math.max(0, now - t)
  const leftMs = span - gone
  const pct = Math.min(100, Math.round((gone / span) * 1000) / 10)
  const autoOpen = gone < 864e5
  if (leftMs <= 0) return { pct: 100, tone: 'shut', left: 'Closed', autoOpen: false, endsAt: t + span }
  const h = Math.floor(leftMs / 36e5)
  const left = h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left` : h >= 1 ? `${h}h ${Math.floor((leftMs % 36e5) / 6e4)}m left` : `${Math.max(1, Math.floor(leftMs / 6e4))}m left`
  const tone = leftMs > soon ? 'ok' : leftMs > last ? 'soon' : 'last'
  return { pct, tone, left, autoOpen, endsAt: t + span }
}
