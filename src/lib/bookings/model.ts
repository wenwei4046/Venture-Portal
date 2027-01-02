// Lead View › Calendar (2027-01-02, mig 20270106100000): a customer booked to a showroom. What the pages are handed, which times a showroom
// has, how many places are left, what the days add up to, and the words that tell the customer. Pure, tested in model.test.ts; the database
// refuses what does not fit by the same rules (lead_slot_check).

import { officeTime } from '@/lib/office-time'
import { timeLabel } from '@/lib/leads/follow-up'
import type { SpecialDate, WeekDay } from '@/lib/leads/info'
import type { Reminder } from './remind'

/** What they come to see, as Marketing's products are sorted. The showroom reads this first. */
export const KINDS = ['Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory'] as const
export type Kind = (typeof KINDS)[number]

export type BookingState = 'booked' | 'confirmed' | 'moved' | 'cancelled' | 'came' | 'no_show'
export const STATE_LABEL: Readonly<Record<BookingState, string>> = { booked: 'Booked', confirmed: 'Will come', moved: 'Moved', cancelled: 'Cancelled', came: 'Came', no_show: 'No show' }
export type BookedBy = 'ai' | 'cs' | 'showroom'
export const BY_LABEL: Readonly<Record<BookedBy, string>> = { ai: 'AI', cs: 'Customer Service', showroom: 'Showroom' }

export interface Booking {
  id: string
  shop: string
  shopName: string
  /** An instant; the office's clock reads it (`dayOf`, `hourOf`). */
  start: string
  minutes: number
  /** Their chat; null: somebody who rang or walked in. */
  contactId: string | null
  brandId: string | null
  name: string
  phone: string
  people: number | null
  kinds: Kind[]
  products: string
  /** One line for the showroom. */
  note: string
  by: BookedBy
  byName: string
  state: BookingState
  /** The showroom logged the visit that came of it, on its link. */
  logged?: boolean
  /** Its own story, the oldest first. */
  log: { at: string; by: string; what: string }[]
  /** What it was reminded of, of the time it stands at. */
  reminders?: Reminder[]
  createdAt: string
}

/** A showroom as the calendar knows it. */
export interface Showroom {
  id: string
  name: string
  taking: boolean
  week: WeekDay[]
  specials: SpecialDate[]
  /** A slot's length, the parties in one, how many days ahead. */
  minutes: number
  places: number
  days: number
  address: string
  mapUrl: string
  /** Lead View's outlets that are this showroom (Kelana Jaya is two), and the brands they are of. */
  outletIds: string[]
  brandIds: string[]
  /** How many are booked at each start from today on, by "2027-01-09T14:00". */
  taken: Record<string, number>
}

/** What the form holds. */
export interface BookingDraft { shop: string; day: string; time: string; name: string; phone: string; people: string; kinds: Kind[]; products: string; note: string }

// ── Days and hours, the office's ──

export const dayOf = (iso: string): string => officeTime(iso).format('YYYY-MM-DD')
export const hourOf = (iso: string): string => officeTime(iso).format('HH:mm')
export const startAt = (day: string, time: string): string => `${day}T${time}:00+08:00`
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
/** "Sat 9 Jan" */
export const dayWords = (day: string): string => officeTime(startAt(day, '12:00')).format('ddd D MMM')
/** "Sat 9 Jan, 2:00 pm" */
export const whenWords = (iso: string): string => `${dayWords(dayOf(iso))}, ${timeLabel(hourOf(iso))}`
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** The times a showroom starts a slot on a day; none: it is closed. A day that differs stands over the week. */
export function slotsOn(s: Pick<Showroom, 'week' | 'specials' | 'minutes'>, day: string): string[] {
  const special = s.specials.filter(x => day >= x.from && day <= x.to).sort((a, b) => b.from.localeCompare(a.from))[0]
  const week = s.week.find(d => d.day === (new Date(`${day}T00:00:00Z`).getUTCDay() || 7))
  const open = special ? (special.mode === 'custom' ? [special.open, special.close] : null) : week?.on ? [week.from, week.to] : null
  if (!open) return []
  const out: string[] = []
  for (let m = mins(open[0]), shut = open[1] === '00:00' ? 1440 : mins(open[1]); m + s.minutes <= shut; m += s.minutes) out.push(clock(m))
  return out
}

/** The same times with what is left of each; `own`: where the visit being moved stands, which takes nothing from itself. */
export function placesOn(s: Pick<Showroom, 'week' | 'specials' | 'minutes' | 'places' | 'taken'>, day: string, now: number, own?: string): { time: string; left: number; past: boolean }[] {
  return slotsOn(s, day).map(time => ({
    time,
    left: Math.max(0, s.places - (s.taken[`${day}T${time}`] ?? 0) + (own === `${day}T${time}` ? 1 : 0)),
    past: Date.parse(startAt(day, time)) + s.minutes * 60_000 <= now,
  }))
}

/** The rows of a grid over some days: every time a slot begins on one of them, and the time of whoever was booked before the hours were changed. */
export const timesOver = (s: Showroom, days: readonly string[], list: readonly Booking[]): string[] =>
  [...new Set([...days.flatMap(d => slotsOn(s, d)), ...list.filter(b => days.includes(dayOf(b.start))).map(b => hourOf(b.start))])].sort()

/** Monday to Sunday, of the week a day is in. */
export function weekOf(day: string): string[] {
  const first = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
}
/** A month as it is drawn: whole weeks, the days of its neighbours among them. */
export function monthOf(day: string): string[][] {
  const last = addDays(addDays(`${day.slice(0, 7)}-28`, 4).slice(0, 7) + '-01', -1), rows: string[][] = []
  for (let w = weekOf(`${day.slice(0, 7)}-01`); w[0] <= last; w = weekOf(addDays(w[0], 7))) rows.push(w)
  return rows
}
export type CalendarView = 'day' | 'week' | 'month'
/** The days a view asks for, both counted. */
export function rangeOf(view: CalendarView, day: string): { from: string; to: string } {
  const days = view === 'day' ? [day] : view === 'week' ? weekOf(day) : monthOf(day).flat()
  return { from: days[0], to: days[days.length - 1] }
}
/** "Sat 9 Jan 2027", "4 – 10 Jan 2027", "28 Dec – 3 Jan 2027", "Jan 2027" */
export function rangeWords(view: CalendarView, day: string): string {
  const at = (d: string, f: string) => officeTime(startAt(d, '12:00')).format(f)
  if (view === 'day') return at(day, 'ddd D MMM YYYY')
  if (view === 'month') return at(day, 'MMM YYYY')
  const w = weekOf(day)
  return `${at(w[0], w[0].slice(0, 7) === w[6].slice(0, 7) ? 'D' : 'D MMM')} – ${at(w[6], 'D MMM YYYY')}`
}
/** One back or on: a day, a week, a month. */
export const stepped = (view: CalendarView, day: string, by: 1 | -1): string =>
  (view === 'day' ? addDays(day, by) : view === 'week' ? addDays(day, 7 * by) : addDays(`${day.slice(0, 7)}-15`, 30 * by).slice(0, 7) + '-01')

// ── How they stand ──

/** To come, or not yet said to have come. */
export const isLive = (b: Pick<Booking, 'state'>): boolean => b.state === 'booked' || b.state === 'confirmed' || b.state === 'moved'
/** Takes one of an hour's places: whoever did not come too, or taking that back would make a sixth of five. */
export const holds = (b: Pick<Booking, 'state'>): boolean => b.state !== 'cancelled'
export const isOver = (b: Pick<Booking, 'start' | 'minutes'>, now: number): boolean => Date.parse(b.start) + b.minutes * 60_000 <= now
/** The visit a chat has ahead of it: no second one is booked beside it. */
export const isComing = (b: Booking | null | undefined, now: number): b is Booking => !!b && isLive(b) && !isOver(b, now)
/** "Sat 9 Jan, 2:00 pm · 2990s PJ", of a visit still to come; '' of any other. */
export const bookedWords = (b: Booking | null | undefined, now = Date.now()): string => (isComing(b, now) ? `${whenWords(b.start)} · ${b.shopName}` : '')
/** Somebody may say that they came, or did not: from the day itself on. */
export const canSay = (b: Booking, today: string): boolean => b.state !== 'cancelled' && dayOf(b.start) <= today

export interface Tally { booked: number; came: number; noShow: number }
export interface Figures extends Tally { /** Their time is over and nobody has said: never counted as not come. */ unsaid: number; toCome: number; by: Record<BookedBy, Tally> }
/** What some days add up to. A cancelled one is in none of it. */
export function figuresOf(list: readonly Booking[], now: number): Figures {
  const tally = (l: readonly Booking[]): Tally => ({ booked: l.length, came: l.filter(b => b.state === 'came').length, noShow: l.filter(b => b.state === 'no_show').length })
  const all = list.filter(b => b.state !== 'cancelled'), live = all.filter(isLive), of = (by: BookedBy) => tally(all.filter(b => b.by === by))
  return { ...tally(all), unsaid: live.filter(b => isOver(b, now)).length, toCome: live.filter(b => !isOver(b, now)).length, by: { ai: of('ai'), cs: of('cs'), showroom: of('showroom') } }
}

// ── The form ──

/** The showrooms a chat's brand may go to; a brand with none of its own (2990s mini), any. */
export const roomsFor = (all: readonly Showroom[], brandId: string | null): Showroom[] => {
  const own = all.filter(s => brandId !== null && s.brandIds.includes(brandId))
  return (own.length || brandId === null ? (brandId === null ? [...all] : own) : [...all]).filter(s => s.taking)
}
/** The one a window opens on: where the chat's own outlet is, else the first. */
export const roomFor = (all: readonly Showroom[], brandId: string | null, outletId?: string | null): string => {
  const rooms = roomsFor(all, brandId)
  return (rooms.find(s => !!outletId && s.outletIds.includes(outletId)) ?? rooms[0])?.id ?? ''
}
export const blankDraft = (shop: string, name = ''): BookingDraft => ({ shop, day: '', time: '', name, phone: '', people: '', kinds: [], products: '', note: '' })
export const draftOf = (b: Booking): BookingDraft =>
  ({ shop: b.shop, day: dayOf(b.start), time: hourOf(b.start), name: b.name, phone: b.contactId ? '' : b.phone, people: b.people ? String(b.people) : '', kinds: [...b.kinds], products: b.products, note: b.note })

/** What stops it, in the words the form says; null: it may go. */
export function draftProblem(d: BookingDraft): string | null {
  if (!d.shop) return 'Choose a showroom.'
  if (!d.kinds.length) return 'What do they come to see?'
  if (!d.day || !d.time) return 'Pick a day and a time.'
  if (!d.name.trim()) return 'Whose visit is it? A name, please.'
  if (d.people && !/^([1-9]|[12]\d|30)$/.test(d.people)) return 'How many people: 1 to 30.'
  return null
}
export const draftPayload = (d: BookingDraft, contactId: string | null) =>
  ({ shop: d.shop, start: startAt(d.day, d.time), contactId: contactId ?? '', name: d.name.trim(), phone: d.phone.trim(), people: d.people, kinds: d.kinds, products: d.products.trim(), note: d.note.trim() })

/** "Sofa, Dining · Sellat L-shape" */
export const seeWords = (b: Pick<Booking, 'kinds' | 'products'>): string => [b.kinds.join(', '), b.products].filter(Boolean).join(' · ')

// ── What the customer is told: put in the reply box, sent by whoever presses Send ──

const ZH_DAYS = ['礼拜日', '礼拜一', '礼拜二', '礼拜三', '礼拜四', '礼拜五', '礼拜六']
const ZH_KINDS: Readonly<Record<Kind, string>> = { Sofa: '沙发', Mattress: '床垫', 'Bed frame': '床架', Dining: '餐桌', Accessory: '配件' }
/** `chinese`: they write Chinese (`writesChinese`). `moved`: it is a new time of a visit they knew of. The number is asked for once, and only from who has given none. */
export function confirmText(b: Pick<Booking, 'start' | 'kinds' | 'products' | 'phone'>, s: Pick<Showroom, 'name' | 'address' | 'mapUrl'>, chinese: boolean, moved = false): string {
  const at = officeTime(b.start), day = at.format('D MMM'), time = timeLabel(hourOf(b.start))
  const see = chinese ? [b.kinds.map(k => ZH_KINDS[k]).join('、'), b.products].filter(Boolean).join(' · ') : seeWords(b)
  return [
    chinese ? (moved ? '时间帮你改好了 😊' : '帮你约好了 😊') : moved ? 'Your visit is moved 😊' : 'Your visit is booked 😊',
    chinese ? `${ZH_DAYS[at.day()]} ${day}，${time}` : `${at.format('ddd')} ${day}, ${time}`,
    [s.name, s.address].filter(Boolean).join(' · '), ...(s.mapUrl ? [s.mapUrl] : []), chinese ? `要看：${see}` : `To see: ${see}`,
    ...(b.phone || moved ? [] : ['', chinese ? '方便留 WhatsApp 号码吗？只是用来提醒你，不留也没关系。' : 'May we have your WhatsApp number? It is only to remind you, and it is fine not to.']),
  ].join('\n')
}
/** What a booking puts in the reply box. `fresh`: the same said to somebody who was not told of the visit yet. `was`: what was put there before. */
export interface Telling { words: string; fresh: string; was: string[] }
/** The reply box with it: in place of what still lies there unsent, else after whatever is typed. A visit cancelled (no words) only takes its own away. */
export function withTelling(typed: string, t: Telling): string {
  const unsent = t.was.find(w => w && typed.includes(w))
  if (unsent) return typed.replace(unsent, () => t.fresh).trim()
  return !t.words ? typed : typed.trim() ? `${typed.trimEnd()}\n\n${t.words}` : t.words
}
/** By the customer's own last words: the language box of the card is empty on nearly every one. */
export const writesChinese = (words: readonly string[]): boolean => /[㐀-鿿]/.test(words[words.length - 1] ?? '') || words.filter(w => /[㐀-鿿]/.test(w)).length * 2 > words.length
