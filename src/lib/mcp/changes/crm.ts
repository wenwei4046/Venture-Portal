import type { CrmWrite } from '@/app/(member)/member/crm-actions'
import { CRM_LOST_REASONS, crmStatusLabel, lostReasonLabel, type CrmLostReason, type CrmStatus } from '@/lib/member/crm'
import type { CrmBlock } from '@/lib/member/crm-data'
import { officeDayStart, officeTime } from '@/lib/office-time'
import { canDo } from '@/lib/permission-actions'
import type { User } from '@/types'
import type { Card, CardLine } from '../card'
import { change, type PortalChange } from '../change'
import { ToolProblem, needChoice, needDay, needText, needWords, optionalChoice, optionalDay, text, words, type ToolContext } from '../tool'
import { theOne } from './shape'

/**
 * The Revenue team's CRM (2026-12-26): a customer's note, status, details, who has them, a showroom visit, and words to them.
 * Each is the CRM's own write (`crmWrite`, `sendCrmMessage`); whose customers they may touch is the database's word
 * (`crm_can_reply`).
 */

type Db = ToolContext['db']

const works = (user: User) => canDo(user, 'crm', 'edit', 'own')
const base = { area: 'CRM', risk: 'normal', tabs: ['rev.leads', 'rev.crm_team'], may: works } as const
const CUSTOMER = needText('The customer’s name, phone number, or the id another CRM tool gave.')
const inCrm = (id: string) => `/member?page=account&view=crm&chat=${id}`

async function answerOf<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as T
}
async function write(name: CrmWrite, args: Record<string, unknown>): Promise<unknown> {
  const { crmWrite } = await import('@/app/(member)/member/crm-actions')
  const r = await crmWrite(name, args)
  if (!r.ok) throw new ToolProblem(r.error)
  return r.data
}

// ── A customer ──────────────────────────────────────────────────────────────

const COLUMNS = 'id, name, phone, channel, status, lost_reason, lost_note, assigned_to, property_type, unit_size, unit_location, requirement, budget, last_customer_at, created_at'
interface Customer {
  id: string; name: string | null; phone: string | null; channel: 'whatsapp' | 'messenger'; status: CrmStatus; lost_reason: CrmLostReason | null; lost_note: string | null
  assigned_to: string | null; property_type: string | null; unit_size: string | null; unit_location: string | null; requirement: string | null; budget: string | null
  last_customer_at: string | null; created_at: string
}
const nameOf = (c: Pick<Customer, 'name' | 'phone'>) => c.name || c.phone || 'No name'
const channelOf = (c: Pick<Customer, 'channel'>) => (c.channel === 'messenger' ? 'Messenger' : 'WhatsApp')
const digitsOf = (phone: string) => phone.replace(/\D/g, '').replace(/^60/, '').replace(/^0+/, '')

/** One of theirs, as it stands — and theirs to change. */
async function customerNow(db: Db, id: string): Promise<Customer> {
  const [c, may] = await Promise.all([answerOf<Customer | null>(db.from('crm_contacts').select(COLUMNS).eq('id', id).maybeSingle()), answerOf<boolean>(db.rpc('crm_can_reply', { p_contact: id }))])
  if (!c) throw new ToolProblem('That customer is not in this person’s CRM.')
  if (may !== true) throw new ToolProblem(`${nameOf(c)} is another salesperson’s: this person may not change them.`)
  return c
}
/** The customer that is meant, among those the person may see; several: asked back, each with its id. */
async function customerOf(db: Db, asked: string): Promise<Customer> {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(asked)) return customerNow(db, asked.toLowerCase())
  const digits = digitsOf(asked), byPhone = digits.length >= 5 && !/\p{L}/u.test(asked)
  const has = (column: string, part: string) => [column, `%${part.replace(/[\\%_]/g, x => `\\${x}`)}%`] as const
  const wanted = byPhone ? [has('phone', digits.slice(-4))] : asked.split(/\s+/).filter(Boolean).map(w => has('name', w))
  const rows = await answerOf<Customer[]>(wanted.reduce((q, [column, like]) => q.ilike(column, like), db.from('crm_contacts').select(COLUMNS)).order('created_at', { ascending: false }).limit(200))
  const found = byPhone ? rows.filter(c => digitsOf(c.phone ?? '').includes(digits)) : rows
  const same = found.filter(c => (byPhone ? digitsOf(c.phone ?? '') === digits : c.name?.toLowerCase() === asked.toLowerCase())), some = same.length ? same : found
  if (some.length === 1) return customerNow(db, some[0].id)
  if (!some.length) throw new ToolProblem(`No customer this person may see is ${asked}. crm_customers searches names, phones and what was said.`)
  throw new ToolProblem(`${some.length} customers match ${asked}. Give the id of one: ${some.slice(0, 10).map(c => `${nameOf(c)}${c.name && c.phone ? ` ${c.phone}` : ''} on ${channelOf(c)}, came in ${officeTime(c.created_at).format('YYYY-MM-DD')} (id ${c.id})`).join('; ')}${some.length > 10 ? '; …' : ''}`)
}

const statusOf = (c: Pick<Customer, 'status' | 'lost_reason' | 'lost_note'>) =>
  c.status === 'lost' && c.lost_reason ? `${crmStatusLabel('lost')} · ${lostReasonLabel({ reason: c.lost_reason, ...(c.lost_note ? { note: c.lost_note } : {}) })}` : crmStatusLabel(c.status)

/** The form's own answers, each no longer than crm_save_details keeps. */
const DETAILS = {
  name: { column: 'name', label: 'Name', most: 120 }, phone: { column: 'phone', label: 'Phone', most: 40 }, property: { column: 'property_type', label: 'Property', most: 10 }, unit_size: { column: 'unit_size', label: 'Unit size', most: 20 },
  location: { column: 'unit_location', label: 'Location', most: 200 }, wants: { column: 'requirement', label: 'Wants', most: 1000 }, budget: { column: 'budget', label: 'Budget', most: 40 },
} as const satisfies Readonly<Record<string, { column: keyof Customer; label: string; most: number }>>
type Detail = keyof typeof DETAILS
const DETAIL_KEYS = Object.keys(DETAILS) as Detail[]
const detail = (c: Customer, key: Detail) => c[DETAILS[key].column] ?? ''

// ── People and showrooms ────────────────────────────────────────────────────

interface People { me: string | null; people: Array<{ id: string; name: string; role: string | null }> }
/** Whoever this person sees in the CRM, their names as it writes them. */
async function peopleNow(db: Db): Promise<People> {
  const [{ personName }, all] = await Promise.all([import('@/lib/member/crm-data'), answerOf<People>(db.rpc('crm_people'))])
  return { me: all.me, people: all.people.map(p => ({ ...p, name: personName(p.name) })) }
}
/** Their salesperson hears of a visit somebody else books, moves or cancels (notify_crm_event). */
const told = (c: Customer, { me, people }: People) => (c.assigned_to && c.assigned_to !== me ? [`${people.find(p => p.id === c.assigned_to)?.name ?? 'Their salesperson'} is told.`] : [])

interface Showroom { id: string; name: string; active: boolean; deleted_at: string | null; slots: string[]; weekly: number[]; blocks: CrmBlock[]; cap: number }
const showrooms = async (db: Db) => (await answerOf<Showroom[]>(db.from('crm_showrooms').select('id, name, active, deleted_at, slots, weekly, blocks, cap'))).filter(r => r.active && !r.deleted_at)

interface Visit { id: string; contact_id: string; showroom: string | null; start_at: string; state: string; kind: string | null }
const VISIT = 'id, contact_id, showroom, start_at, state, kind'
const at = (moment: string) => officeTime(moment).format('ddd D MMM YYYY, HH:mm')
const bookedFor = (db: Db, customer: string) => answerOf<Visit[]>(db.from('crm_appointments').select(VISIT).eq('contact_id', customer).eq('state', 'booked').order('start_at'))

/** A day and an hour as the moment a visit starts: one of the showroom's own times, open and still to come, as its Book visit offers them. */
async function startAt(room: Showroom, day: string, time: string): Promise<string> {
  const { blockHours } = await import('@/lib/member/crm-data')
  const m = time.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i)
  const hour = m ? (Number(m[1]) % (m[3] ? 12 : 24)) + (m[3]?.toLowerCase() === 'pm' ? 12 : 0) : NaN
  if (!Number.isFinite(hour) || Number(m?.[2] ?? 0) > 59) throw new ToolProblem('time is HH:MM.')
  const start = Date.parse(officeDayStart(day)) + (hour * 60 + Number(m?.[2] ?? 0)) * 60_000, clock = officeTime(start).format('HH:mm')
  if (start <= Date.now()) throw new ToolProblem('That time is over.')
  // "HH:MM" every day, or "HH:MM@…" with its weekdays, Monday 0; a weekly closure by Sunday 0; a closure with no hours is the whole day.
  const sunday0 = officeTime(start).day(), monday0 = String((sunday0 + 6) % 7)
  const shut = room.blocks.filter(b => b.a <= day && day <= (b.b || b.a)).map(blockHours)
  const times = room.weekly.includes(sunday0) || shut.some(hours => !hours.length) ? []
    : room.slots.filter(s => !s.includes('@') || s.split('@')[1].includes(monday0)).map(s => s.split('@')[0]).filter(t => !shut.flat().some(h => t >= h.f && t < h.t)).sort()
  if (!times.includes(clock)) throw new ToolProblem(times.length ? `${room.name} takes visits that day at ${times.join(', ')}.` : `${room.name} takes no visit that day.`)
  return new Date(start).toISOString()
}
/** Room for one more at that time, everybody's visits counted (crm_slot_counts); the last word is the database's. */
async function hasRoom(db: Db, room: Showroom, start: string) {
  const at = Date.parse(start), counts = await answerOf<Array<{ start_at: string; booked: number }>>(db.rpc('crm_slot_counts', { p_showroom: room.id, p_from: start, p_to: new Date(at + 60_000).toISOString() }))
  if ((counts.find(x => Date.parse(x.start_at) === at)?.booked ?? 0) >= room.cap) throw new ToolProblem(`That time is full at ${room.name}: choose another.`)
}

/** The visit of theirs still to come. */
async function visitOf(db: Db, c: Customer, day: string | undefined): Promise<Visit> {
  const all = await bookedFor(db, c.id)
  const found = day ? all.filter(v => officeTime(v.start_at).format('YYYY-MM-DD') === day) : all
  if (found.length === 1) return found[0]
  throw new ToolProblem(found.length ? `${nameOf(c)} has ${found.length} visits booked: ${found.map(v => at(v.start_at)).join('; ')}. Say which day.` : `${nameOf(c)} has no visit booked${day ? ' that day' : ''}.`)
}
async function visitNow(db: Db, id: string, customer: string): Promise<Visit> {
  const v = await answerOf<Visit | null>(db.from('crm_appointments').select(VISIT).eq('id', id).maybeSingle())
  if (!v || v.state !== 'booked' || v.contact_id !== customer) throw new ToolProblem('That visit is not booked any more.')
  return v
}
async function placeOf(db: Db, v: Visit): Promise<string> {
  if (v.kind && v.kind !== 'showroom') return v.kind === 'online' ? 'Online' : 'Elsewhere'
  return (await answerOf<{ name: string } | null>(db.from('crm_showrooms').select('name').eq('id', v.showroom ?? '').maybeSingle()))?.name ?? 'A showroom'
}

const NOT_TOLD = 'The customer is not told: the card is sent from the chat.'

// ── The changes ─────────────────────────────────────────────────────────────

export const CRM_CHANGES: readonly PortalChange[] = [
  change({
    ...base,
    name: 'add_crm_note',
    title: 'Add a note on a customer',
    about: 'Writes a note on a CRM customer, for the team alone.',
    also: 'remark comment note customer remember',
    input: { customer: CUSTOMER, note: needWords('The note.', 2000) },
    settle: async (a, ctx) => ({ id: (await customerOf(ctx.db, a.customer)).id, note: a.note }),
    card: async (s, ctx): Promise<Card> => ({ title: `Note on ${nameOf(await customerNow(ctx.db, s.id))}`, lines: [{ label: 'Note', after: s.note }] }),
    async run(s) {
      await write('crm_add_note', { p_contact: s.id, p_body: s.note })
      return { said: 'The note is on the customer.', path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    name: 'set_crm_status',
    title: 'Set a customer’s status',
    about: 'Marks a CRM customer New, Follow up, or Lost with why. A sale is marked Won in the CRM, with its quotation and bank slip.',
    also: 'mark lost follow up new stage outcome reason',
    input: {
      customer: CUSTOMER,
      status: needChoice('The status.', ['new', 'follow_up', 'lost']),
      reason: optionalChoice('Lost: why.', CRM_LOST_REASONS.map(r => r.value)),
      what_happened: text('Lost for another reason: what happened.'),
    },
    async settle(a, ctx) {
      const c = await customerOf(ctx.db, a.customer)
      if (c.status === 'won') throw new ToolProblem(`${nameOf(c)} is Won: that is changed in the CRM.`)
      if (a.status === 'lost' && !a.reason) throw new ToolProblem(`Give reason: ${CRM_LOST_REASONS.map(r => r.value).join(', ')}.`)
      if (a.status === 'lost' && a.reason === 'other' && !a.what_happened) throw new ToolProblem('Give what_happened when the reason is other.')
      const s = { id: c.id, status: a.status, reason: a.status === 'lost' ? a.reason! : null, note: a.status === 'lost' && a.reason === 'other' ? a.what_happened! : null }
      if (statusOf(c) === statusOf({ status: s.status, lost_reason: s.reason, lost_note: s.note })) throw new ToolProblem(`${nameOf(c)} is ${statusOf(c)} already.`)
      return s
    },
    async card(s, ctx): Promise<Card> {
      const c = await customerNow(ctx.db, s.id)
      if (c.status === 'won') throw new ToolProblem(`${nameOf(c)} is Won: that is changed in the CRM.`)
      return { title: `${nameOf(c)}: ${crmStatusLabel(s.status)}`, lines: [{ label: 'Status', before: statusOf(c), after: statusOf({ status: s.status, lost_reason: s.reason, lost_note: s.note }) }] }
    },
    async run(s) {
      await write('crm_set_status', { p_contact: s.id, p_status: s.status, p_reason: s.reason, p_note: s.note })
      return { said: `Marked ${crmStatusLabel(s.status)}.`, path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    name: 'update_crm_customer',
    title: 'Save a customer’s info',
    about: 'Saves what a CRM customer said in Customer info. What is left out stays.',
    also: 'edit customer details phone property condo landed unit size location requirement budget',
    input: {
      customer: CUSTOMER,
      name: text('Their name.'),
      phone: text('Their phone number.'),
      property: optionalChoice('Their property.', ['Condo', 'Landed']),
      unit_size: text('Its size.'),
      location: text('Where it is.'),
      wants: words('What they need.', 1000),
      budget: text('Their budget.'),
    },
    async settle(a, ctx) {
      const c = await customerOf(ctx.db, a.customer), said: Partial<Record<Detail, string>> = {}
      for (const key of DETAIL_KEYS) {
        const value = a[key]
        if (value === undefined || value === detail(c, key)) continue
        if (value.length > DETAILS[key].most) throw new ToolProblem(`${DETAILS[key].label} is ${DETAILS[key].most} characters at most.`)
        said[key] = value
      }
      if (!Object.keys(said).length) throw new ToolProblem('Customer info says that already.')
      if (!said.name && !detail(c, 'name').trim()) throw new ToolProblem('Give name too: Customer info is not saved without one.')
      return { id: c.id, said }
    },
    async card(s, ctx): Promise<Card> {
      const c = await customerNow(ctx.db, s.id)
      const lines = DETAIL_KEYS.flatMap((key): CardLine[] => (s.said[key] === undefined ? [] : [{ label: DETAILS[key].label, ...(detail(c, key) ? { before: detail(c, key) } : {}), after: s.said[key]! }]))
      return { title: `Save ${nameOf(c)}’s info`, lines }
    },
    async run(s, ctx) {
      // The whole form goes, as the CRM sends it: what was not said is what it says now.
      const c = await customerNow(ctx.db, s.id), now = (key: Detail) => s.said[key] ?? detail(c, key)
      await write('crm_save_details', { p_contact: s.id, p_name: now('name'), p_phone: now('phone'), p_type: now('property'), p_size: now('unit_size'), p_location: now('location'), p_requirement: now('wants'), p_budget: now('budget') })
      return { said: 'Saved in Customer info.', path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    name: 'give_crm_customer',
    title: 'Give a customer to somebody',
    about: 'Gives a CRM customer to another salesperson: a manager to anybody, a team leader within their team.',
    also: 'assign reassign transfer lead salesperson handover pass on',
    input: { customer: CUSTOMER, to: needText('The salesperson, by name.') },
    async settle(a, ctx) {
      const [c, { people }] = await Promise.all([customerOf(ctx.db, a.customer), peopleNow(ctx.db)])
      const to = theOne(a.to, people.filter(p => p.role), p => p.name, 'salesperson')
      if (c.assigned_to === to.id) throw new ToolProblem(`${nameOf(c)} is with ${to.name} already.`)
      return { id: c.id, to: to.id }
    },
    async card(s, ctx): Promise<Card> {
      const [c, { people }] = await Promise.all([customerNow(ctx.db, s.id), peopleNow(ctx.db)])
      const who = (id: string | null) => people.find(p => p.id === id)?.name
      const to = who(s.to)
      if (!to) throw new ToolProblem('That salesperson is not in the CRM any more.')
      return { title: `Give ${nameOf(c)} to ${to}`, lines: [{ label: 'With', before: c.assigned_to ? who(c.assigned_to) ?? 'Somebody else' : 'Nobody', after: to }], also: [`${to} is told.`] }
    },
    async run(s, ctx) {
      await (canDo(ctx.user, 'crm', 'manage') ? write('crm_send_to', { p_contact: s.id, p_staff: s.to }) : write('crm_assign_member', { p_contact: s.id, p_member: s.to }))
      return { said: 'Given.', path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    name: 'book_crm_visit',
    title: 'Book a showroom visit',
    about: 'Books a CRM customer’s visit to a showroom, on one of its visit times. crm_showroom_details lists them.',
    also: 'appointment booking schedule viewing showroom',
    input: { customer: CUSTOMER, showroom: needText('The showroom, by name.'), day: needDay(), time: needText('HH:MM, one of its visit times.') },
    async settle(a, ctx) {
      const [c, rooms] = await Promise.all([customerOf(ctx.db, a.customer), showrooms(ctx.db)])
      const room = theOne(a.showroom, rooms, r => r.name, 'showroom')
      return { id: c.id, room: room.id, start: await startAt(room, a.day, a.time) }
    },
    async card(s, ctx): Promise<Card> {
      const [c, rooms, booked, people] = await Promise.all([customerNow(ctx.db, s.id), showrooms(ctx.db), bookedFor(ctx.db, s.id), peopleNow(ctx.db)])
      const room = rooms.find(r => r.id === s.room)
      if (!room) throw new ToolProblem('That showroom takes no bookings any more.')
      await hasRoom(ctx.db, room, s.start)
      return {
        title: `Book a visit for ${nameOf(c)}`,
        lines: [
          { label: 'Showroom', after: room.name }, { label: 'When', after: at(s.start) }, ...(booked.length ? [{ label: 'Booked already', after: booked.map(v => at(v.start_at)).join('; ') }] : []),
          // Whatever it was, Lost and Won too (crm_book).
          ...(c.status === 'appointment' ? [] : [{ label: 'Status', before: statusOf(c), after: crmStatusLabel('appointment') }]),
        ],
        also: [...told(c, people), NOT_TOLD],
      }
    },
    async run(s) {
      await write('crm_book', { p_contact: s.id, p_showroom: s.room, p_start: s.start, p_minutes: 60 })
      return { said: `Booked: ${at(s.start)}.`, path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    name: 'move_crm_visit',
    title: 'Move a showroom visit',
    about: 'Changes the day, the time or the showroom of a visit that is booked. What is left out stays.',
    also: 'reschedule appointment change visit',
    input: {
      customer: CUSTOMER,
      booked_on: optionalDay('The day it is booked now, when there are several.'),
      day: optionalDay('The new day, YYYY-MM-DD.'),
      time: text('The new time, HH:MM.'),
      showroom: text('Another showroom, by name.'),
    },
    async settle(a, ctx) {
      const c = await customerOf(ctx.db, a.customer)
      const [v, rooms] = await Promise.all([visitOf(ctx.db, c, a.booked_on), showrooms(ctx.db)])
      if (v.kind && v.kind !== 'showroom') throw new ToolProblem('That one is not at a showroom: change it in the CRM.')
      const room = a.showroom ? theOne(a.showroom, rooms, r => r.name, 'showroom') : rooms.find(r => r.id === v.showroom)
      if (!room) throw new ToolProblem('Its showroom takes no bookings any more. Name another.')
      const start = await startAt(room, a.day ?? officeTime(v.start_at).format('YYYY-MM-DD'), a.time ?? officeTime(v.start_at).format('HH:mm'))
      if (room.id === v.showroom && Date.parse(start) === Date.parse(v.start_at)) throw new ToolProblem('The visit is like that already.')
      return { id: c.id, visit: v.id, room: room.id, start }
    },
    async card(s, ctx): Promise<Card> {
      const [c, v, rooms, people] = await Promise.all([customerNow(ctx.db, s.id), visitNow(ctx.db, s.visit, s.id), showrooms(ctx.db), peopleNow(ctx.db)]), was = await placeOf(ctx.db, v)
      const room = rooms.find(r => r.id === s.room)
      if (!room) throw new ToolProblem('That showroom takes no bookings any more.')
      await hasRoom(ctx.db, room, s.start)
      const lines = [{ label: 'Showroom', before: was, after: room.name }, { label: 'When', before: at(v.start_at), after: at(s.start) }].filter(l => l.before !== l.after)
      return { title: `Move ${nameOf(c)}’s visit`, lines, also: [...told(c, people), NOT_TOLD] }
    },
    async run(s) {
      await write('crm_move_appointment', { p_appointment: s.visit, p_start: s.start, p_showroom: s.room })
      return { said: `Moved: ${at(s.start)}.`, path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    name: 'cancel_crm_visit',
    title: 'Cancel a visit',
    about: 'Cancels a CRM customer’s visit that is booked.',
    also: 'cancel appointment visit showroom',
    input: { customer: CUSTOMER, booked_on: optionalDay('Its day, when there are several.') },
    async settle(a, ctx) {
      const c = await customerOf(ctx.db, a.customer)
      return { id: c.id, visit: (await visitOf(ctx.db, c, a.booked_on)).id }
    },
    async card(s, ctx): Promise<Card> {
      const [c, v, booked, people] = await Promise.all([customerNow(ctx.db, s.id), visitNow(ctx.db, s.visit, s.id), bookedFor(ctx.db, s.id), peopleNow(ctx.db)])
      return {
        title: `Cancel ${nameOf(c)}’s visit`,
        lines: [
          { label: 'Showroom', after: await placeOf(ctx.db, v) }, { label: 'When', after: at(v.start_at) },
          // Their last one (crm_set_appointment_state).
          ...(c.status === 'appointment' && booked.length === 1 ? [{ label: 'Status', before: statusOf(c), after: crmStatusLabel('follow_up') }] : []),
        ],
        also: [...told(c, people), NOT_TOLD],
      }
    },
    async run(s) {
      await write('crm_set_appointment_state', { p_appointment: s.visit, p_state: 'cancelled' })
      return { said: 'Cancelled.', path: inCrm(s.id) }
    },
  }),
  change({
    ...base,
    risk: 'high',
    name: 'send_crm_message',
    title: 'Message a customer',
    about: 'Sends a message to a CRM customer on WhatsApp or Messenger, in their chat.',
    also: 'reply answer whatsapp messenger send text customer chat',
    input: { customer: CUSTOMER, message: needWords('The words, as the customer will read them.', 2000) },
    settle: async (a, ctx) => ({ id: (await customerOf(ctx.db, a.customer)).id, message: a.message }),
    async card(s, ctx): Promise<Card> {
      const [c, { messengerWindow }, { windowOpen }] = await Promise.all([customerNow(ctx.db, s.id), import('@/lib/messenger/send'), import('@/lib/whatsapp/send')])
      if (c.channel === 'messenger' ? messengerWindow(c.last_customer_at) === 'shut' : !windowOpen(c.last_customer_at)) {
        throw new ToolProblem(`It is too long since ${nameOf(c)} last wrote: ${channelOf(c)} takes only a template now, sent from the CRM.`)
      }
      return { title: `Message ${nameOf(c)}`, lines: [{ label: 'On', after: `${channelOf(c)}${c.phone ? ` · ${c.phone}` : ''}` }, { label: 'Message', after: s.message }], also: ['The customer gets it at once.'] }
    },
    async run(s) {
      const { sendCrmMessage } = await import('@/app/(member)/member/crm-actions')
      const r = await sendCrmMessage(s.id, s.message)
      if (!r.ok) throw new ToolProblem(r.error)
      if (r.message.status === 'failed') throw new ToolProblem(`It is in the chat, but did not reach the customer: ${r.message.error ?? 'Meta refused it.'}`)
      return { said: 'Sent to the customer.', path: inCrm(s.id) }
    },
  }),
]
