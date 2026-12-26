import type { Booking, RoomsPeople, RoomsRange } from '@/lib/rooms/model'
import type { PageRoute } from '@/lib/page-tabs'
import type { Card } from '../card'
import { change, mayDo, type PortalChange } from '../change'
import { ToolProblem, needText, optionalDay, text, wholeNumber } from '../tool'
import { dayWords, list, plain, theOne } from './shape'

/** Meeting Rooms (2026-12-26): booking, moving and cancelling one's own meeting — Admin › Meeting Rooms' drawer. */

const PAGES = ['/admin/rooms'] as const satisfies readonly PageRoute[]
/** Where the drawer's own buttons are. */
const may = mayDo(['/admin/guest-link', '/admin/rooms'], 'rooms', 'create')

const load = () => Promise.all([import('@/lib/rooms/read'), import('@/lib/rooms/model'), import('@/lib/rooms/actions')])
let loaded: ReturnType<typeof load> | undefined
const rooms = () => (loaded ??= load())

async function schedule(from: string, to: string): Promise<RoomsRange> {
  const read = await (await rooms())[0].readRoomsRange(from, to)
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.data
}
async function people(): Promise<RoomsPeople> {
  const read = await (await rooms())[0].readRoomsPeople()
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.data
}

/** "10:00", "9.30", "14" → minutes from midnight, on a half hour of the rooms' day. */
export function minutes(asked: string, name: string): number {
  const m = asked.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i)
  const hour = m ? (Number(m[1]) % (m[3] ? 12 : 24)) + (m[3]?.toLowerCase() === 'pm' ? 12 : 0) : NaN
  const at = hour * 60 + Number(m?.[2] ?? 0)
  if (!Number.isFinite(at) || at % 30 || at < 480 || at > 1200) throw new ToolProblem(`${name} is a half hour between 08:00 and 20:00, HH:MM.`)
  return at
}

const guestsOf = (asked: string | undefined) => list(asked).map(g => {
  const m = g.match(/^(.*?)\s*\((.+)\)$/)
  return { name: (m?.[1] ?? g).trim(), company: (m?.[2] ?? '').trim() }
})
const guestWords = (g: { name: string; company: string }) => (g.company ? `${g.name} (${g.company})` : g.name)

/** Taken by another meeting, or a day already over: said before anybody is asked for a yes. */
async function mustBeFree(range: RoomsRange, room: string, day: string, from: number, to: number, but?: string) {
  const { hm } = (await rooms())[1]
  if (to <= from) throw new ToolProblem('It ends before it starts.')
  if (day < range.today) throw new ToolProblem('That day is over.')
  const taken = range.bookings.find(b => !b.cancelled && b.id !== but && b.room === room && b.day === day && b.from < to && from < b.to)
  if (taken) throw new ToolProblem(`${taken.roomName} is taken then: ${taken.title}, ${hm(taken.from)}–${hm(taken.to)}. meeting_rooms lists the hours still free.`)
}

/** A meeting of theirs from today on, by its reference or its words. */
async function theirMeeting(asked: string, today: string): Promise<Booking> {
  const { shiftDay, hm } = (await rooms())[1]
  const { bookings } = await schedule(today, shiftDay(today, 61))
  const mine = bookings.filter(b => !b.cancelled && b.canChange)
  const one = mine.find(b => plain(b.ref) === plain(asked)) ?? theOne(asked, mine, b => `${b.ref} ${b.title} ${b.roomName} ${dayWords(b.day)} ${hm(b.from)}`, 'meeting of theirs')
  if (one.source === 'guest') throw new ToolProblem('That one came through the guest link: change it on the page.')
  return one
}

async function meetingNow(id: string, ref: string): Promise<Booking> {
  const read = await (await rooms())[0].readBooking(id)
  if (!read.ok) throw new ToolProblem(read.reason)
  if (!read.data || read.data.cancelled) throw new ToolProblem(`${ref} is cancelled already.`)
  return read.data
}

const onDay = (day: string) => `/admin/rooms?day=${day}`
const othersTold = (n: number) => (n ? ['The colleagues in it are told.'] : [])

export const ROOMS: readonly PortalChange[] = [
  change({
    name: 'book_room',
    title: 'Book a meeting room',
    area: 'Everyone',
    risk: 'normal',
    about: 'Books a meeting room for the person asking.',
    also: 'reserve room meeting schedule book',
    pages: PAGES,
    may,
    input: {
      room: needText('The room’s name; meeting_rooms lists them.'),
      day: needText('YYYY-MM-DD.'),
      from: needText('HH:MM, on a half hour from 08:00.'),
      to: needText('HH:MM, on a half hour up to 20:00.'),
      title: needText('What the meeting is.'),
      attending: text('Colleagues in it besides the person, by name, with commas between.'),
      guests: text('People from outside: Name (Company), with commas between.'),
      people: wholeNumber('How many people in all, when more than those named.', 0, 500, 0),
    },
    async settle(a, ctx) {
      const from = minutes(a.from, 'from'), to = minutes(a.to, 'to')
      const [range, who] = await Promise.all([schedule(a.day, a.day), people()])
      const room = theOne(a.room, range.rooms, r => r.name, 'room')
      await mustBeFree(range, room.id, a.day, from, to)
      const colleagues = list(a.attending).map(name => theOne(name, who.people, p => p.name, 'colleague'))
      const internal = [...new Set([...(who.me ? [who.me.staffId] : []), ...colleagues.map(p => p.id)])]
      const guests = guestsOf(a.guests)
      if (!internal.length && !guests.length) throw new ToolProblem('Say who is attending.')
      return {
        room: room.id, day: a.day, from, to, title: a.title, department: who.me?.departmentId ?? null, bookedBy: who.me?.staffId ?? null,
        internal, guests, pax: Math.max(a.people, internal.length + guests.length), as: who.me?.name ?? ctx.user.name,
      }
    },
    async card(s): Promise<Card> {
      const { hm } = (await rooms())[1]
      const [range, who] = await Promise.all([schedule(s.day, s.day), people()])
      const room = range.rooms.find(r => r.id === s.room)
      if (!room) throw new ToolProblem('That room is not open for booking any more.')
      await mustBeFree(range, s.room, s.day, s.from, s.to)
      const names = s.internal.map(id => who.people.find(p => p.id === id)?.name ?? (id === s.bookedBy ? s.as : '—'))
      return {
        title: `Book ${room.name}`,
        lines: [
          { label: 'When', after: `${dayWords(s.day)}, ${hm(s.from)}–${hm(s.to)}` },
          { label: 'Meeting', after: s.title },
          ...(names.length ? [{ label: 'Attending', after: names.join(', ') }] : []),
          ...(s.guests.length ? [{ label: 'Guests', after: s.guests.map(guestWords).join(', ') }] : []),
          { label: 'People', after: `${s.pax} of ${room.seats} seats` },
        ],
        also: othersTold(s.internal.filter(id => id !== s.bookedBy).length),
      }
    },
    async run(s) {
      const done = await (await rooms())[2].bookRoom({
        room: s.room, day: s.day, from: s.from, to: s.to, title: s.title, department: s.department, bookedBy: s.bookedBy, internal: s.internal, guests: s.guests, pax: s.pax, source: 'portal',
      })
      if (!done.ok) throw new ToolProblem(done.reason)
      return { said: `Booked: ${done.ref}, ${done.room}, ${dayWords(s.day)}, ${done.time}.`, path: onDay(s.day) }
    },
  }),
  change({
    name: 'move_meeting',
    title: 'Move a meeting',
    area: 'Everyone',
    risk: 'normal',
    about: 'Changes the day, the time, the room or the title of a meeting the person booked. What is left out stays.',
    also: 'reschedule change booking edit meeting room',
    pages: PAGES,
    may,
    input: {
      meeting: needText('Its reference (BK-301), or words of its title.'),
      day: optionalDay('The new day, YYYY-MM-DD.'),
      from: text('The new start, HH:MM. Without a new end, it stays as long as it was.'),
      to: text('The new end, HH:MM.'),
      room: text('Another room, by name.'),
      title: text('A new title.'),
    },
    async settle(a, ctx) {
      const was = await theirMeeting(a.meeting, ctx.today)
      const day = a.day ?? was.day
      const from = a.from ? minutes(a.from, 'from') : was.from
      const to = a.to ? minutes(a.to, 'to') : a.from ? from + (was.to - was.from) : was.to
      if (to > 1200) throw new ToolProblem('It would end after 20:00. Give its new end.')
      const range = await schedule(day, day)
      const room = a.room ? theOne(a.room, range.rooms, r => r.name, 'room').id : was.room
      const title = a.title ?? was.title
      if (day === was.day && from === was.from && to === was.to && room === was.room && title === was.title) throw new ToolProblem(`${was.ref} is like that already.`)
      await mustBeFree(range, room, day, from, to, was.id)
      return { id: was.id, ref: was.ref, room, day, from, to, title }
    },
    async card(s): Promise<Card> {
      const { hm } = (await rooms())[1]
      const [was, range] = await Promise.all([meetingNow(s.id, s.ref), schedule(s.day, s.day)])
      const room = range.rooms.find(r => r.id === s.room)
      if (!room) throw new ToolProblem('That room is not open for booking any more.')
      await mustBeFree(range, s.room, s.day, s.from, s.to, s.id)
      const lines = [
        { label: 'Title', before: was.title, after: s.title },
        { label: 'Room', before: was.roomName, after: room.name },
        { label: 'When', before: `${dayWords(was.day)}, ${hm(was.from)}–${hm(was.to)}`, after: `${dayWords(s.day)}, ${hm(s.from)}–${hm(s.to)}` },
      ].filter(l => l.before !== l.after)
      return { title: `Change ${was.ref} · ${was.title}`, lines, also: othersTold(was.internal.filter(p => p.id !== was.bookedByStaff).length) }
    },
    async run(s) {
      const was = await meetingNow(s.id, s.ref)
      const done = await (await rooms())[2].bookRoom({
        id: s.id, room: s.room, day: s.day, from: s.from, to: s.to, title: s.title,
        department: was.departmentId, bookedBy: was.bookedByStaff, internal: was.internal.map(p => p.id), guests: was.guests, pax: was.pax,
      })
      if (!done.ok) throw new ToolProblem(done.reason)
      return { said: `Changed: ${done.ref}, ${done.room}, ${dayWords(s.day)}, ${done.time}.`, path: onDay(s.day) }
    },
  }),
  change({
    name: 'cancel_meeting',
    title: 'Cancel a meeting',
    area: 'Everyone',
    risk: 'normal',
    about: 'Cancels a meeting the person booked, so the room is free again.',
    also: 'cancel booking meeting room release',
    pages: PAGES,
    may,
    input: { meeting: needText('Its reference (BK-301), or words of its title.') },
    async settle(a, ctx) {
      const was = await theirMeeting(a.meeting, ctx.today)
      return { id: was.id, ref: was.ref, day: was.day }
    },
    async card(s): Promise<Card> {
      const { hm } = (await rooms())[1]
      const was = await meetingNow(s.id, s.ref)
      return {
        title: `Cancel ${was.ref} · ${was.title}`,
        lines: [{ label: 'Room', after: was.roomName }, { label: 'When', after: `${dayWords(was.day)}, ${hm(was.from)}–${hm(was.to)}` }, { label: 'Status', before: 'Booked', after: 'Cancelled' }],
        also: othersTold(was.internal.filter(p => p.id !== was.bookedByStaff).length),
      }
    },
    async run(s) {
      const done = await (await rooms())[2].cancelBooking(s.id)
      if (!done.ok) throw new ToolProblem(done.reason)
      return { said: `Cancelled: ${s.ref}, ${done.title}, ${done.room}.`, path: onDay(s.day) }
    },
  }),
]
