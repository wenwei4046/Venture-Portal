// The link's Calendar (2027-01-02, mig 20270107100000): who is booked to the showroom, today and two weeks on. What its page is handed (no number and no
// chat: the database keeps those), a day's list, the visit's form as a booking fills it, and a booking the showroom adds. Pure, tested in
// booked.test.ts; the database decides all of it again.
import { addDays, dayOf, dayWords, holds, hourOf, isLive, isOver, placesOn, startAt, type BookedBy, type BookingState, type Kind, type Showroom } from '@/lib/bookings/model'
import { blankForm, optionsOf, type LogForm, type LogHome, type LogProduct } from './model'
import { nameIn } from './products'

export interface LinkBooking {
  id: string; /** An instant; the office's clock reads it. */ start: string; minutes: number; name: string; /** "•••• 4721"; '': none yet. */ phone: string; people: number | null
  kinds: Kind[]; products: string; /** One line for the showroom. */ note: string; by: BookedBy; byName: string; state: BookingState
  /** How they wrote to us, as the form names a source; '': they did not. */ source: string; /** Who logged the visit that came of it; '': nobody yet. */ logged: string
}
export interface LinkCalendar extends Pick<Showroom, 'week' | 'specials' | 'minutes' | 'places'> {
  /** Sent along with the next question, which is answered "the same" while nothing changed. */ key: string
  today: string; /** How many days ahead it looks. */ days: number; /** The showroom may add one, and how many days ahead. */ adds: boolean; ahead: number; list: LinkBooking[]
}
/** What the minute's question is answered (/v/<code>/calendar). `out`: the name is to be picked again, or the link is closed; `off`: there is no calendar on it any more. */
export type CalendarAnswer = { same: true } | { calendar: LinkCalendar } | { out: string } | { off: true }

/** Something taken out of somebody's words by the database. */
const HIDDEN = '••••'
/** The squares it opens on: today and the three days after it. */
export const SQUARES = 4
export const daysOf = (today: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(today, i))
/** "Today", "Tomorrow", "Mon" */
export const dayName = (day: string, today: string): string => (day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : dayWords(day).slice(0, 3))

/** Everybody of a day, by the time. */
export const listOn = (c: Pick<LinkCalendar, 'list'>, day: string): LinkBooking[] => c.list.filter(b => dayOf(b.start) === day)
/** How many parties a day has: one who cancelled is none of them. */
export const partiesOn = (c: Pick<LinkCalendar, 'list'>, day: string): number => listOn(c, day).filter(b => b.state !== 'cancelled').length
/** Of the days before today, whoever nobody has said anything of. */
export const unsaid = (c: Pick<LinkCalendar, 'list' | 'today'>): LinkBooking[] => c.list.filter(b => dayOf(b.start) < c.today && isLive(b))

/** What the showroom may say of somebody now. They came: from the day itself on, and after all, when somebody had said that they did not. */
export function mayBeSaid(b: LinkBooking, today: string, now: number): { came: boolean; noShow: boolean; undo: boolean; cancel: boolean } {
  const day = dayOf(b.start) <= today, live = isLive(b)
  return {
    came: day && !b.logged && b.state !== 'cancelled', noShow: day && live && Date.parse(b.start) <= now, undo: b.state === 'no_show',
    // What the office booked is the office's to cancel.
    cancel: live && b.by === 'showroom' && !isOver(b, now),
  }
}
/** Its time is over and nobody has said. */
export const isAsked = (b: LinkBooking, now: number): boolean => isLive(b) && isOver(b, now)
/** "Wei Lam", "AI", "Elvis · showroom" */
export const byWords = (b: Pick<LinkBooking, 'by' | 'byName'>): string => (b.by === 'ai' ? 'AI' : [b.byName, b.by === 'showroom' ? 'showroom' : ''].filter(Boolean).join(' · ') || 'the office')
/** "Sellat L-shape · 3 people · •••• 4721" */
export const factsOf = (b: LinkBooking): string => [b.products, b.people ? `${b.people} ${b.people === 1 ? 'person' : 'people'}` : '', b.phone || 'no phone'].filter(Boolean).join(' · ')

const plain = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9㐀-鿿]+/g, ' ').trim()} `
/** The showroom's products somebody's words name: "Sellat L-shape, Blatt" are two. The longer name first: "Blatt Plus" is not also "Blatt". */
export function productsIn(all: readonly LogProduct[], said: string): string[] {
  let text = plain(said)
  const named = new Set<string>()
  for (const p of [...all].map(x => ({ of: x.name, as: plain(nameIn(all, x.name)) })).sort((a, b) => b.as.length - a.as.length)) {
    if (p.as.trim().length < 3 || !text.includes(p.as)) continue
    named.add(p.of)
    text = text.split(p.as).join('  ')
  }
  return all.map(p => p.name).filter(n => named.has(n))
}
/** The visit's form, with what the booking knows filled in: theirs to change. The number goes back as it came, and the database puts the whole of it in. */
export function formFrom(b: LinkBooking, home: Pick<LogHome, 'today' | 'from' | 'brands' | 'meId' | 'fields' | 'products'>): LogForm {
  const day = dayOf(b.start), offered = optionsOf(home.fields, 'source').some(o => o.v === b.source && !o.off)
  return {
    ...blankForm(home), visitOn: day > home.today ? home.today : day < home.from ? home.from : day, name: b.name.includes(HIDDEN) ? '' : b.name, phone: b.phone,
    source: offered ? b.source : '', products: productsIn(home.products, b.products),
  }
}

// ── One the showroom adds ──

export interface Adding { kinds: Kind[]; day: string; time: string; name: string; people: string; phone: string; note: string }
export const blankAdding = (day = ''): Adding => ({ kinds: [], day, time: '', name: '', people: '', phone: '', note: '' })
/** The times of a day with what is left of each; those gone by are not there. */
export function timesOn(c: LinkCalendar, day: string, now: number): { time: string; left: number }[] {
  const taken: Record<string, number> = {}
  for (const b of c.list) if (holds(b)) { const k = `${dayOf(b.start)}T${hourOf(b.start)}`; taken[k] = (taken[k] ?? 0) + 1 }
  return placesOn({ ...c, taken }, day, now).filter(t => !t.past)
}
/** What stops it, and the field it stands at; null: it may go. */
export function addProblem(a: Adding): { at: keyof Adding; why: string } | null {
  const digits = a.phone.replace(/\D/g, '')
  if (!a.kinds.length) return { at: 'kinds', why: 'Pick at least one.' }
  if (!a.day) return { at: 'day', why: 'Which day?' }
  if (!a.time) return { at: 'time', why: 'Which time?' }
  if (!a.name.trim()) return { at: 'name', why: 'The customer’s name, please.' }
  if (a.people && !/^([1-9]|[12]\d|30)$/.test(a.people)) return { at: 'people', why: '1 to 30.' }
  if (a.phone.trim() && (digits.length < 8 || digits.length > 15)) return { at: 'phone', why: 'That phone number is not complete.' }
  return null
}
export const addPayload = (a: Adding) => ({ start: startAt(a.day, a.time), kinds: a.kinds, name: a.name.trim(), people: a.people, phone: a.phone.trim(), note: a.note.trim() })
