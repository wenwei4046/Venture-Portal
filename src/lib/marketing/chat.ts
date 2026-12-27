// My Space's chat (`My Space Bento.dc.html` › the chat tile, ⑦-3; mig 20261025039000; the user's answers 35, 36, 37
// and 39): the lobby's thread, which everybody with Marketing · View reads and the roster speaks in, and direct messages
// between two people on the roster — theirs alone. A message is one line of words and/or a task attached; it is kept for
// good, never edited or deleted. Unread is a dot, nothing more. Pure: the tile draws what this returns.

import { officeTime } from '@/lib/office-time'
import { FOODS, KINDS, type BuddyKind, type FoodKind } from './buddy/rules'
import { STICKERS, type Sticker } from './home/catalogue'
import { thingsFromRows, thingsOf, type Thing } from './things'

export interface ChatTask {
  id: string
  track: string
  title: string
}

/** What a message is besides its words (27 Dec 2026 — the buddies' Home, mig 20261227130000): a sticker, which is one of
 * their movements; a photo of somebody's home, or the park's; a snack given to a colleague's buddy; a home liked. Its words
 * say it too, for whoever reads words alone. */
export type ChatExtra =
  | { kind: 'stick'; stick: Sticker; pet: BuddyKind }
  | { kind: 'photo'; path: string; w: number; h: number; of: string | null }
  | { kind: 'fed'; staff: string; pet: BuddyKind; food: FoodKind }
  | { kind: 'liked'; staff: string }

export interface ChatMessage {
  id: number
  /** Its sender's staff id. */
  from: string
  /** Its sender's first name (the list's last messages of a direct chat leave it out: it is one of the two). */
  first: string
  body: string | null
  project: ChatTask | null
  extra?: ChatExtra | null
  /** Those it names with @ (the team's chat alone), by their People records. */
  names?: string[]
  /** What its words mean by a # (mig 20261228014500), as each is called now. */
  things?: Thing[]
  /** Its own id, from the page it was sent from (mig 20261227210500): sent again, it is this one. */
  once?: string
  at: string
}

/** A teammate one may message: on the roster, with a login. */
export interface ChatPeer {
  staff: string
  first: string
  title: string | null
  /** The avatar uploaded on My Space (the user's answer 40). */
  avatarPath: string | null
  last: ChatMessage | null
  unread: boolean
}

export interface ChatList {
  /** The caller's staff id — null off the roster: the lobby only, read only. */
  me: string | null
  /** A full-access title's own login: they may open a direct message on a complaint (⑦-3b — the tile's 🔍 Review). */
  reviewer: boolean
  lobby: { last: ChatMessage | null; unread: boolean }
  dms: ChatPeer[]
}

export interface ChatThread {
  /** 'lobby', or the teammate's staff id. */
  with: string
  /** Oldest first. */
  messages: ChatMessage[]
  /** Older ones remain. */
  more: boolean
  /** Up to which message nothing is missing: the newest of the last reading (threadAgain). None: the last one there. */
  upTo?: number
}

export const LOBBY = 'lobby'
/** A message's words, at most (the database's). */
export const CHAT_MAX = 1000
/** An open thread is read again this often while it is in view and the database cannot be heard (components/mkt/shell/pulse.ts). */
export const CHAT_POLL_MS = 20000

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

function taskFromRow(v: unknown): ChatTask | null {
  if (!isObject(v) || typeof v.id !== 'string' || !v.id) return null
  return { id: v.id, track: str(v.track), title: str(v.title) }
}

const oneOf = <T extends string>(v: unknown, of: readonly T[]): T | null => (of as readonly unknown[]).includes(v) ? (v as T) : null
export function chatExtraFromRow(v: unknown): ChatExtra | null {
  if (!isObject(v)) return null
  const pet = oneOf(v.pet, KINDS)
  const stick = oneOf(v.stick, STICKERS.map(s => s[0]))
  if (stick && pet) return { kind: 'stick', stick, pet }
  if (typeof v.photo === 'string' && /^space\/[0-9a-f-]{36}\/[^/]+$/.test(v.photo)) {
    const n = (x: unknown) => (typeof x === 'number' && x > 0 ? x : 1)
    return { kind: 'photo', path: v.photo, w: n(v.w), h: n(v.h), of: str(v.of) || null }
  }
  const food = oneOf(v.food, FOODS)
  if (typeof v.fed === 'string' && v.fed && pet && food) return { kind: 'fed', staff: v.fed, pet, food }
  return typeof v.liked === 'string' && v.liked ? { kind: 'liked', staff: v.liked } : null
}

/** `all`: what came along with the thread it stands in. */
export function chatMessageFromRow(v: unknown, all?: readonly Thing[]): ChatMessage | null {
  if (!isObject(v)) return null
  const id = typeof v.id === 'number' ? v.id : Number(v.id)
  if (!Number.isFinite(id) || typeof v.from !== 'string') return null
  const body = typeof v.body === 'string' && v.body ? v.body : null
  const project = taskFromRow(v.project)
  if (!body && !project) return null
  const extra = chatExtraFromRow(v.data)
  const names = isObject(v.data) && Array.isArray(v.data.names) ? v.data.names.filter((x): x is string => typeof x === 'string') : []
  const once = isObject(v.data) ? str(v.data.once) : ''
  const things = body ? thingsOf(body, all ?? thingsFromRows(v.things)) : []
  return { id, from: v.from, first: str(v.first), body, project, ...(extra ? { extra } : {}), ...(names.length ? { names } : {}), ...(things.length ? { things } : {}), ...(once ? { once } : {}), at: str(v.at) }
}

export function chatListFromRow(row: unknown): ChatList {
  const r = isObject(row) ? row : {}
  const lobby = isObject(r.lobby) ? r.lobby : {}
  const dms: ChatPeer[] = []
  for (const d of Array.isArray(r.dms) ? r.dms : []) {
    if (!isObject(d) || typeof d.staff !== 'string' || !d.staff) continue
    dms.push({
      staff: d.staff, first: str(d.first) || 'Someone', title: typeof d.title === 'string' && d.title ? d.title : null,
      avatarPath: typeof d.avatarPath === 'string' && d.avatarPath ? d.avatarPath : null, last: chatMessageFromRow(d.last), unread: d.unread === true,
    })
  }
  return {
    me: typeof r.me === 'string' && r.me ? r.me : null,
    reviewer: r.reviewer === true,
    lobby: { last: chatMessageFromRow(lobby.last), unread: lobby.unread === true },
    dms,
  }
}

export function chatThreadFromRow(row: unknown): ChatThread | null {
  if (!isObject(row) || typeof row.with !== 'string') return null
  const messages: ChatMessage[] = []
  const things = thingsFromRows(row.things)
  for (const m of Array.isArray(row.messages) ? row.messages : []) {
    const msg = chatMessageFromRow(m, things)
    if (msg) messages.push(msg)
  }
  return { with: row.with, messages, more: row.more === true }
}

/** A thread read again: its newest messages as they are now, and what was read before them — as long as the two meet. More
 * came than one reading brings (the page was hidden a while): what lies between is not here, so the older ones go, and
 * *Earlier* fetches them all. */
export function threadAgain(was: ChatThread | undefined, now: ChatThread): ChatThread {
  const from = now.messages[0]?.id ?? 0
  const last = now.messages.at(-1)?.id ?? 0
  const before = was?.with === now.with ? was : null
  // What was sent from here is there at once, whatever came before it: it says nothing of what is missing.
  const met = !!before && (before.upTo ?? before.messages.at(-1)?.id ?? 0) >= from
  const older = before && met && now.more ? before.messages.filter(m => m.id < from) : []
  // Sent from here a moment ago, and not in that answer yet.
  const newer = before?.messages.filter(m => m.id > last) ?? []
  return { with: now.with, messages: [...older, ...now.messages, ...newer], more: older.length ? (before as ChatThread).more : now.more, upTo: Math.max(last, met ? before.upTo ?? 0 : 0) }
}
/** Said right after one another by the same person: drawn as one. */
export const saidOn = (before: ChatMessage | undefined, m: ChatMessage): boolean =>
  !!before && before.from === m.from && !isNote(before) && !isNote(m) && Date.parse(m.at) - Date.parse(before.at) < 10 * 60_000
/** A line of its own in the middle: what somebody did, not what they said. */
export const isNote = (m: ChatMessage) => m.extra?.kind === 'fed' || m.extra?.kind === 'liked'

/** The direct chats in the list's order: unread first, then the latest message, then those never begun — by name. */
export function peersInOrder(dms: ChatPeer[]): ChatPeer[] {
  return [...dms].sort((a, b) =>
    Number(b.unread) - Number(a.unread) ||
    (b.last?.id ?? 0) - (a.last?.id ?? 0) ||
    a.first.localeCompare(b.first) || a.staff.localeCompare(b.staff))
}

/** When, by the office's clock: the time today, the weekday and time this past week, the date before that. */
export function chatTime(at: string, now: Date = new Date()): string {
  if (!at) return ''
  const t = officeTime(at)
  const today = officeTime(now)
  if (t.format('YYYY-MM-DD') === today.format('YYYY-MM-DD')) return t.format('HH:mm')
  const days = today.startOf('day').diff(t.startOf('day'), 'day')
  if (days > 0 && days < 7) return t.format('ddd HH:mm')
  return t.format('D MMM')
}

/** Whether the list has anything unread — the tabs' dots. */
export const anyUnread = (list: ChatList) => ({ dms: list.dms.some(d => d.unread), lobby: list.lobby.unread })

/** A message as it would read once sent — one line, tidied, as the database keeps it (null: nothing to send). */
export function tidyMessage(text: string): string | null {
  const t = text.replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, CHAT_MAX) : null
}
