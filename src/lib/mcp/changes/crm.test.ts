import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { wordsOf } from '../card'
import { asPerson } from '../named'
import { opensFor, readInput } from '../tool'
import { CRM_CHANGES } from './crm'

vi.mock('server-only', () => ({}))
const push = vi.hoisted(() => vi.fn())
vi.mock('@/lib/push/outbox', () => ({ pushSoon: push }))

/** The CRM's changes over a few customers, at 10:00 on Saturday 26 December 2026: the CRM's own writes, down to what the database is asked. */
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
type Row = Record<string, unknown>
const customer = (n: number, name: string | null, over: Row = {}): Row => ({
  id: ID(n), name, phone: `+6012338472${n}`, channel: 'whatsapp', account_id: '1', external_id: `6012338472${n}`, status: 'follow_up', lost_reason: null, lost_note: null, assigned_to: 's1', property_type: 'Condo', unit_size: null,
  unit_location: null, requirement: 'Sofa', budget: null, last_customer_at: '2026-12-26T01:00:00Z', created_at: '2026-12-20T02:00:00Z', ...over,
})
const room = (id: string, name: string, over: Row = {}): Row => ({ id, name, active: true, deleted_at: null, slots: ['10:00'], weekly: [], blocks: [], cap: 2, ...over })
let rows: Record<string, Row[]> = {}, asked: Array<[string, Row]> = [], notTheirs: string[] = [], refuse: string | null = null, counts: Row[] = []
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T02:00:00Z'), toFake: ['Date'] })
  rows = {
    crm_contacts: [customer(1, 'Tan Ah Kow', { status: 'appointment' }), customer(2, 'Tan Mei'), customer(3, 'Siti', { status: 'won' }), customer(4, 'Tan Ah Kow Junior')],
    crm_showrooms: [room('r1', 'KSL Showroom', { slots: ['11:00', '14:00', '16:00@56'] }), room('r2', 'Setia Unit'), room('r3', 'Old Unit', { active: false })],
    crm_appointments: [{ id: 'v1', contact_id: ID(1), showroom: 'r1', start_at: '2026-12-28T03:00:00Z', state: 'booked', kind: 'showroom' }],
  }
  asked = []; notTheirs = []; refuse = null; counts = []; push.mockClear()
})
afterEach(() => vi.useRealTimers())

/** A table as PostgREST answers it: eq, ilike and one row, no more than the changes ask. */
function table(name: string) {
  let found = [...(rows[name] ?? [])]
  const like = (value: unknown, pattern: string) => String(value ?? '').toLowerCase().includes(pattern.slice(1, -1).toLowerCase())
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c: string, v: unknown) => { found = found.filter(r => r[c] === v); return q },
    ilike: (c: string, v: string) => { found = found.filter(r => like(r[c], v)); return q },
    maybeSingle: async () => ({ data: found[0] ?? null, error: null }),
    then: (done: (r: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: found, error: null }).then(done),
  }
  return q
}
const db = {
  from: table,
  rpc: async (fn: string, args: Row = {}) => {
    asked.push([fn, args])
    if (fn === 'crm_can_reply') return { data: !notTheirs.includes(String(args.p_contact)), error: null }
    if (fn === 'crm_slot_counts') return { data: counts, error: null }
    if (fn === 'crm_people') return { data: { me: 's1', people: [{ id: 's1', name: 'PETER', role: 'hod' }, { id: 's2', name: 'KEVIN', role: 'rs' }, { id: 's3', name: 'OFFICE', role: null }] }, error: null }
    return refuse ? { data: null, error: { message: refuse } } : { data: { id: 'new' }, error: null }
  },
} as unknown as SupabaseClient
const seller = (actions: Row = { 'crm.view': 'own', 'crm.edit': 'own' }) => ({ id: 'u1', name: 'PETER', role: 'revenue_member', is_active: true, permissions: ['member_crm'], actions }) as unknown as User

const of = (name: string) => CRM_CHANGES.find(c => c.name === name)!
const as = <T>(work: (ctx: never) => Promise<T>, user = seller()) => asPerson({ user, origin: 'https://portal.test' }, db, work as never) as Promise<T>
const settle = (name: string, given: Row, user?: User) => as(ctx => of(name).settle(readInput(of(name), given) as never, ctx), user)
const card = async (name: string, given: Row) => { const s = await settle(name, given); return { s, words: wordsOf(await as(ctx => of(name).card(s as never, ctx))) } }
const run = (name: string, s: unknown, user?: User) => { asked = []; return as(ctx => of(name).run(s as never, ctx), user) }
const wrote = () => asked.filter(([fn]) => !['crm_can_reply', 'crm_people', 'crm_slot_counts'].includes(fn))

describe('whose AI may', () => {
  it('is whoever works customers in the CRM, through its two pages', () => {
    const has = (user: User, pages: string[]) => CRM_CHANGES.filter(c => opensFor(c, { pages, user })).length
    expect([has(seller(), ['rev.leads']), has(seller(), ['rev.crm_team']), has(seller(), ['rev.today']), has(seller({ 'crm.view': 'all' }), ['rev.leads'])]).toEqual([CRM_CHANGES.length, CRM_CHANGES.length, 0, 0])
  })
})

describe('the customer that is meant', () => {
  it('is found by name, number or id — asked back when several are', async () => {
    expect(await settle('add_crm_note', { customer: 'tan ah kow', note: 'x' })).toEqual({ id: ID(1), note: 'x' })
    expect(await settle('add_crm_note', { customer: '012-338 4722', note: 'x' })).toEqual({ id: ID(2), note: 'x' })
    expect(await settle('add_crm_note', { customer: ID(4), note: 'x' })).toEqual({ id: ID(4), note: 'x' })
    await expect(settle('add_crm_note', { customer: 'tan', note: 'x' })).rejects.toThrow(`3 customers match tan. Give the id of one: Tan Ah Kow +60123384721 on WhatsApp, came in 2026-12-20 (id ${ID(1)});`)
    await expect(settle('add_crm_note', { customer: 'Nobody', note: 'x' })).rejects.toThrow('No customer this person may see is Nobody.')
  })

  it('is theirs to change, asked of the database', async () => {
    notTheirs = [ID(1)]
    await expect(settle('add_crm_note', { customer: 'tan ah kow', note: 'x' })).rejects.toThrow('Tan Ah Kow is another salesperson’s: this person may not change them.')
  })
})

describe('what is kept of a customer', () => {
  it('takes a note', async () => {
    const { s, words } = await card('add_crm_note', { customer: ID(1), note: 'Wants it\nbefore CNY' })
    expect(words).toBe('Note on Tan Ah Kow\nNote: Wants it\n  before CNY')
    expect(await run('add_crm_note', s)).toEqual({ said: 'The note is on the customer.', path: `/member?page=account&view=crm&chat=${ID(1)}` })
    expect(wrote()).toEqual([['crm_add_note', { p_contact: ID(1), p_body: 'Wants it\nbefore CNY' }]])
  })

  it('takes a status, Lost with why — never Won, which needs its papers', async () => {
    const { s, words } = await card('set_crm_status', { customer: ID(2), status: 'lost', reason: 'too_expensive' })
    expect(words).toBe('Tan Mei: Lost\nStatus: Follow up → Lost · Too expensive')
    await run('set_crm_status', s)
    expect(wrote()).toEqual([['crm_set_status', { p_contact: ID(2), p_status: 'lost', p_reason: 'too_expensive', p_note: null }]])
    await expect(settle('set_crm_status', { customer: ID(1), status: 'lost' })).rejects.toThrow('Give reason: too_expensive, bought_elsewhere')
    await expect(settle('set_crm_status', { customer: ID(1), status: 'lost', reason: 'other' })).rejects.toThrow('Give what_happened')
    await expect(settle('set_crm_status', { customer: ID(2), status: 'follow_up' })).rejects.toThrow('Tan Mei is Follow up already.')
    await expect(settle('set_crm_status', { customer: ID(3), status: 'lost', reason: 'not_ready' })).rejects.toThrow('Siti is Won: that is changed in the CRM.')
    await expect(settle('set_crm_status', { customer: ID(1), status: 'won' })).rejects.toThrow('status is one of new, follow_up, lost.')
  })

  it('takes their info: the whole form goes, only what was said is new', async () => {
    const { s, words } = await card('update_crm_customer', { customer: ID(1), property: 'Landed', budget: 'RM 8k', wants: 'Sofa' })
    expect(words).toBe('Save Tan Ah Kow’s info\nProperty: Condo → Landed\nBudget: RM 8k')
    // Somebody else typed the size meanwhile: it stays.
    rows.crm_contacts[0].unit_size = '900 sqft'
    await run('update_crm_customer', s)
    expect(wrote()).toEqual([['crm_save_details', { p_contact: ID(1), p_name: 'Tan Ah Kow', p_phone: '+60123384721', p_type: 'Landed', p_size: '900 sqft', p_location: '', p_requirement: 'Sofa', p_budget: 'RM 8k' }]])
    await expect(settle('update_crm_customer', { customer: ID(1), wants: 'Sofa' })).rejects.toThrow('Customer info says that already.')
    await expect(settle('update_crm_customer', { customer: ID(1), unit_size: 'x'.repeat(21) })).rejects.toThrow('Unit size is 20 characters at most.')
    // Nobody named them yet: the CRM saves nothing without a name.
    rows.crm_contacts[1].name = null
    await expect(settle('update_crm_customer', { customer: ID(2), budget: 'RM 8k' })).rejects.toThrow('Give name too')
    expect(await settle('update_crm_customer', { customer: ID(2), budget: 'RM 8k', name: 'Mei' })).toEqual({ id: ID(2), said: { name: 'Mei', budget: 'RM 8k' } })
  })

  it('says the CRM’s own refusal', async () => {
    refuse = 'You may not add a note to this customer.'
    await expect(run('add_crm_note', { id: ID(1), note: 'x' })).rejects.toThrow('You may not add a note to this customer.')
  })
})

describe('who has a customer', () => {
  it('is changed as the person may: a leader within the team, a manager anywhere — and the new one is told', async () => {
    const { s, words } = await card('give_crm_customer', { customer: ID(1), to: 'kevin' })
    expect(words).toBe('Give Tan Ah Kow to Kevin\nWith: Peter → Kevin\nKevin is told.')
    await run('give_crm_customer', s)
    expect(wrote()).toEqual([['crm_assign_member', { p_contact: ID(1), p_member: 's2' }]])
    await run('give_crm_customer', s, seller({ 'crm.view': 'all', 'crm.edit': 'all', 'crm.manage': 'all' }))
    expect(wrote()).toEqual([['crm_send_to', { p_contact: ID(1), p_staff: 's2' }]])
    expect(push).toHaveBeenCalledTimes(2)
    await expect(settle('give_crm_customer', { customer: ID(1), to: 'peter' })).rejects.toThrow('Tan Ah Kow is with Peter already.')
    await expect(settle('give_crm_customer', { customer: ID(1), to: 'office' })).rejects.toThrow('There is no salesperson “office”. There are: Peter, Kevin.')
  })
})

describe('a showroom visit', () => {
  it('is booked on one of the showroom’s own times: what becomes of their status, and who is told', async () => {
    const { s, words } = await card('book_crm_visit', { customer: ID(2), showroom: 'ksl', day: '2026-12-29', time: '2pm' })
    expect(words).toBe('Book a visit for Tan Mei\nShowroom: KSL Showroom\nWhen: Tue 29 Dec 2026, 14:00\nStatus: Follow up → Appointment\nThe customer is not told: the card is sent from the chat.')
    expect(await run('book_crm_visit', s)).toMatchObject({ said: 'Booked: Tue 29 Dec 2026, 14:00.' })
    expect(wrote()).toEqual([['crm_book', { p_contact: ID(2), p_showroom: 'r1', p_start: '2026-12-29T06:00:00.000Z', p_minutes: 60 }]])
    // One they have already is said before another is booked.
    expect((await card('book_crm_visit', { customer: ID(1), showroom: 'ksl', day: '2026-12-29', time: '11:00' })).words).toBe('Book a visit for Tan Ah Kow\nShowroom: KSL Showroom\nWhen: Tue 29 Dec 2026, 11:00\nBooked already: Mon 28 Dec 2026, 11:00\nThe customer is not told: the card is sent from the chat.')
    // Another salesperson's customer: they hear of it. Won or Lost, it is Appointment after.
    rows.crm_contacts[2].assigned_to = 's2'
    expect((await card('book_crm_visit', { customer: ID(3), showroom: 'ksl', day: '2026-12-29', time: '11:00' })).words).toContain('Status: Won → Appointment\nKevin is told.\nThe customer is not told')
  })

  it('is refused off its times, on a day over, or at a showroom not open', async () => {
    const book = (over: Row) => settle('book_crm_visit', { customer: ID(2), showroom: 'ksl', day: '2026-12-29', time: '11:00', ...over })
    await expect(book({ time: '12:00' })).rejects.toThrow('KSL Showroom takes visits that day at 11:00, 14:00.')
    // 16:00 is a Saturday's and a Sunday's.
    await expect(book({ day: '2027-01-02', time: '16:00' })).resolves.toMatchObject({ start: '2027-01-02T08:00:00.000Z' })
    await expect(book({ day: '2026-12-25' })).rejects.toThrow('That time is over.')
    // Today is half gone: it is 10:00.
    await expect(book({ day: '2026-12-26', showroom: 'setia', time: '10:00' })).rejects.toThrow('That time is over.')
    await expect(book({ showroom: 'old' })).rejects.toThrow('There is no showroom “old”.')
  })

  it('is refused while the showroom is closed, or full', async () => {
    const book = (over: Row = {}) => card('book_crm_visit', { customer: ID(2), showroom: 'ksl', day: '2026-12-29', time: '11:00', ...over })
    const shut = (over: Row) => { rows.crm_showrooms[0] = { ...rows.crm_showrooms[0], weekly: [], blocks: [], ...over } }
    // 29 December 2026 is a Tuesday, 2 of a week that begins on Sunday.
    shut({ weekly: [2] })
    await expect(book()).rejects.toThrow('KSL Showroom takes no visit that day.')
    shut({ blocks: [{ a: '2026-12-28', b: '2026-12-30', why: 'Stock take' }] })
    await expect(book()).rejects.toThrow('KSL Showroom takes no visit that day.')
    shut({ blocks: [{ a: '2026-12-29', b: '', why: 'Lunch', ranges: [{ f: '10:00', t: '12:00' }] }] })
    await expect(book()).rejects.toThrow('KSL Showroom takes visits that day at 14:00.')
    shut({})
    counts = [{ start_at: '2026-12-29T03:00:00+00:00', booked: 2 }]
    await expect(book()).rejects.toThrow('That time is full at KSL Showroom: choose another.')
    await expect(card('move_crm_visit', { customer: ID(1), day: '2026-12-29' })).rejects.toThrow('That time is full at KSL Showroom')
    counts = [{ start_at: '2026-12-29T03:00:00+00:00', booked: 1 }]
    await expect(book()).resolves.toBeTruthy()
    expect(asked.find(([fn]) => fn === 'crm_slot_counts')).toEqual(['crm_slot_counts', { p_showroom: 'r1', p_from: '2026-12-29T03:00:00.000Z', p_to: '2026-12-29T03:01:00.000Z' }])
  })

  it('is moved with what was, or cancelled; the one meant is asked back when there are two', async () => {
    const moved = await card('move_crm_visit', { customer: ID(1), time: '14:00' })
    expect(moved.words).toBe('Move Tan Ah Kow’s visit\nWhen: Mon 28 Dec 2026, 11:00 → Mon 28 Dec 2026, 14:00\nThe customer is not told: the card is sent from the chat.')
    await run('move_crm_visit', moved.s)
    expect(wrote()).toEqual([['crm_move_appointment', { p_appointment: 'v1', p_start: '2026-12-28T06:00:00.000Z', p_showroom: 'r1' }]])
    const cancelled = await card('cancel_crm_visit', { customer: ID(1) })
    expect(cancelled.words).toBe('Cancel Tan Ah Kow’s visit\nShowroom: KSL Showroom\nWhen: Mon 28 Dec 2026, 11:00\nStatus: Appointment → Follow up\nThe customer is not told: the card is sent from the chat.')
    await run('cancel_crm_visit', cancelled.s)
    expect(wrote()).toEqual([['crm_set_appointment_state', { p_appointment: 'v1', p_state: 'cancelled' }]])
    rows.crm_appointments.push({ id: 'v2', contact_id: ID(1), showroom: 'r2', start_at: '2026-12-30T02:00:00Z', state: 'booked', kind: 'showroom' })
    await expect(settle('cancel_crm_visit', { customer: ID(1) })).rejects.toThrow('Tan Ah Kow has 2 visits booked: Mon 28 Dec 2026, 11:00; Wed 30 Dec 2026, 10:00. Say which day.')
    expect(await settle('cancel_crm_visit', { customer: ID(1), booked_on: '2026-12-30' })).toEqual({ id: ID(1), visit: 'v2' })
    // Another is still to come, so their status stays.
    expect((await card('cancel_crm_visit', { customer: ID(1), booked_on: '2026-12-30' })).words).not.toContain('Status')
    await expect(settle('cancel_crm_visit', { customer: ID(2) })).rejects.toThrow('Tan Mei has no visit booked.')
  })
})

describe('words to a customer', () => {
  it('wait for the person’s own yes, and only while the channel takes them', async () => {
    expect(of('send_crm_message').risk).toBe('high')
    expect((await card('send_crm_message', { customer: ID(1), message: 'Hi, still keen?' })).words).toBe('Message Tan Ah Kow\nOn: WhatsApp · +60123384721\nMessage: Hi, still keen?\nThe customer gets it at once.')
    rows.crm_contacts[0].last_customer_at = '2026-12-24T01:00:00Z'
    await expect(card('send_crm_message', { customer: ID(1), message: 'Hi' })).rejects.toThrow('It is too long since Tan Ah Kow last wrote: WhatsApp takes only a template now, sent from the CRM.')
    rows.crm_contacts[0].channel = 'messenger'
    await expect(card('send_crm_message', { customer: ID(1), message: 'Hi' })).resolves.toBeTruthy()
  })

  it('go out as the CRM sends them, and one that did not is no success', async () => {
    vi.stubEnv('META_SYSTEM_USER_TOKEN', 'token')
    const meta = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }))
    vi.stubGlobal('fetch', meta)
    expect(await run('send_crm_message', { id: ID(1), message: 'Hi, still keen?' })).toMatchObject({ said: 'Sent to the customer.' })
    expect(wrote().map(([fn, args]) => [fn, args.p_body])).toEqual([['crm_record_out', 'Hi, still keen?']])
    meta.mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Invalid number', code: 100 } }), { status: 400 }))
    await expect(run('send_crm_message', { id: ID(1), message: 'Hi' })).rejects.toThrow()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })
})
