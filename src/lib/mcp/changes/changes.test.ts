import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PAGE_TABS } from '@/lib/page-tabs'
import { TAB_BY_ID } from '@/lib/permission-tabs'
import { browserOnly } from '@/test/server-graph'
import type { User } from '@/types'
import { wordsOf } from '../card'
import type { PortalChange } from '../change'
import { CHANGE_TOOLS } from '../changing'
import { REPORTS } from '../page-data'
import { ToolProblem, readInput, schemaOf, type ToolContext } from '../tool'
import { TOOLKIT } from '../toolkit'
import { TOOLS } from '../tools'
import { CHANGES } from './index'
import { minutes } from './rooms'

vi.mock('server-only', () => ({}))
const m = vi.hoisted(() => ({ range: vi.fn(), people: vi.fn(), booking: vi.fn(), book: vi.fn(), cancel: vi.fn(), queue: vi.fn(), batches: vi.fn(), approve: vi.fn(), reject: vi.fn() }))
vi.mock('@/lib/rooms/read', () => ({ readRoomsRange: m.range, readRoomsPeople: m.people, readBooking: m.booking }))
vi.mock('@/lib/rooms/actions', () => ({ bookRoom: m.book, cancelBooking: m.cancel }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/app/(portal)/approvals/_lib/queue-read', () => ({ readApprovalQueue: m.queue }))
vi.mock('@/app/(portal)/approvals/_lib/request-find', () => ({ payrollBatchesOf: m.batches }))
vi.mock('@/app/(portal)/approvals/actions', () => ({ approveRequestsBulk: m.approve, rejectRequestsBulk: m.reject }))

describe('every change', () => {
  const names = CHANGES.map(c => c.name)

  it('has a name of its own among everything an AI can call', () => {
    const others = [...TOOLKIT, ...TOOLS, ...CHANGE_TOOLS].map(t => t.name)
    expect(names.filter((n, i) => names.indexOf(n) !== i || others.includes(n) || REPORTS.has(n) || !/^[a-z][a-z0-9_]{2,59}$/.test(n))).toEqual([])
  })

  it('belongs to a page, and is never everybody’s: its page’s level decides', () => {
    expect(CHANGES.filter(c => c.tabs.length === 0 || c.pages.some(p => !(p in PAGE_TABS)) || c.tabs.some(id => !TAB_BY_ID.has(id))).map(c => c.name)).toEqual([])
  })

  it('opens by a tab its page opens from — of a queue several pages lead to, its own alone', () => {
    const of_ = PAGE_TABS as Readonly<Record<string, readonly string[]>>, portal = new Set(Object.values(of_).flat())
    // A screen of the Revenue app is no page of the portal: its tab is named by hand, and is no portal page's either.
    const from = (c: PortalChange) => (c.pages.length ? c.pages.flatMap(p => of_[p]) : c.tabs.filter(t => t.startsWith('rev.') && !portal.has(t)))
    expect(CHANGES.filter(c => c.tabs.some(t => !from(c).includes(t))).map(c => c.name)).toEqual([])
    expect(of('approve_requests').tabs).toEqual(['fin.approvals', 'pri.approvals'])
  })

  it('takes nothing away for good, and no password or key', () => {
    expect(CHANGES.filter(c => /delete|remove|password|pin\b|sign.?in|token|api.?key/i.test(`${c.name} ${c.title} ${c.about}`)).map(c => c.name)).toEqual([])
  })

  it('says what it does and what each argument is, in few words', () => {
    expect(CHANGES.filter(c => c.about.length < 20 || c.about.length > 300 || !/[.!?…)]$/.test(c.about) || c.title.length > 40).map(c => `${c.name} (${c.about.length})`)).toEqual([])
    expect(CHANGES.flatMap(c => Object.entries(schemaOf(c).properties as Record<string, { description?: string }>).filter(([, p]) => !p.description).map(([name]) => `${c.name}.${name}`))).toEqual([])
  })

  it('runs on the server', () => {
    expect(browserOnly('src/lib/mcp/changes/index.ts').map(b => `${b.file} [${b.why}] by ${b.by.slice(-2).join(' <- ')}`)).toEqual([])
  })
})

// ── The first two modules, as the database answers them ──

const user = (over: object = {}) => ({ id: 'u1', name: 'WEI', permissions: [], actions: {}, ...over }) as unknown as User
const ctx = (over: object = {}): ToolContext => ({ db: {} as never, user: user(over), today: '2026-12-26', month: '2026-12', link: path => path })
const of = (name: string) => CHANGES.find(c => c.name === name) as PortalChange
const ask = async (name: string, args: Record<string, unknown>, c = ctx()) => {
  const settled = await of(name).settle(readInput(of(name), args) as never, c)
  return { settled, card: wordsOf(await of(name).card(settled as never, c)) }
}
beforeEach(() => vi.resetAllMocks())

describe('a meeting room', () => {
  const ROOMS = [{ id: 'r1', name: 'Meeting Room 1', seats: 8 }, { id: 'r2', name: 'Boardroom', seats: 20 }]
  const booking = (over: object = {}) => ({ id: 'b1', ref: 'BK-301', room: 'r1', roomName: 'Meeting Room 1', day: '2026-12-28', from: 600, to: 660, title: 'Stock check', source: 'portal', departmentId: 'mkt', bookedByStaff: 'wei', mine: true, canChange: true, cancelled: false, internal: [{ id: 'wei', name: 'WEI' }, { id: 'ky', name: 'LOKE KAI YEE' }], guests: [], pax: 5, ...over })
  beforeEach(() => {
    m.range.mockResolvedValue({ ok: true, data: { today: '2026-12-26', rooms: ROOMS, bookings: [booking()] } })
    m.booking.mockResolvedValue({ ok: true, data: booking() })
    m.people.mockResolvedValue({ ok: true, data: { me: { staffId: 'wei', name: 'WEI', departmentId: 'mkt' }, people: [{ id: 'wei', name: 'WEI' }, { id: 'ky', name: 'LOKE KAI YEE' }, { id: 'kw', name: 'KHO WEI JIE' }] } })
    m.book.mockResolvedValue({ ok: true, ref: 'BK-302', room: 'Boardroom', time: '14:00–15:30' })
  })

  it('is booked as the form books it: them attending, from their department', async () => {
    const { settled, card } = await ask('book_room', { room: 'board', day: '2026-12-28', from: '2pm', to: '15:30', title: 'Year end', attending: 'kai yee', guests: 'Mr Tan (Maybank), Ms Lee' })
    expect(card).toBe('Book Boardroom\nWhen: Mon 28 Dec 2026, 14:00–15:30\nMeeting: Year end\nAttending: WEI, LOKE KAI YEE\nGuests: Mr Tan (Maybank), Ms Lee\nPeople: 4 of 20 seats\nThe colleagues in it are told.')
    expect(m.book).not.toHaveBeenCalled()
    expect(await of('book_room').run(settled as never, ctx())).toEqual({ said: 'Booked: BK-302, Boardroom, Mon 28 Dec 2026, 14:00–15:30.', path: '/admin/rooms?day=2026-12-28' })
    expect(m.book).toHaveBeenCalledWith({
      room: 'r2', day: '2026-12-28', from: 840, to: 930, title: 'Year end', department: 'mkt', bookedBy: 'wei', internal: ['wei', 'ky'],
      guests: [{ name: 'Mr Tan', company: 'Maybank' }, { name: 'Ms Lee', company: '' }], pax: 4, source: 'portal',
    })
  })

  it('is refused before anybody is asked for a yes: taken, over, off the hours, or nobody’s name', async () => {
    const at = (over: object) => ask('book_room', { room: 'Meeting Room 1', day: '2026-12-28', from: '10:30', to: '11:30', title: 'X', ...over })
    await expect(at({})).rejects.toThrow('Meeting Room 1 is taken then: Stock check, 10:00–11:00.')
    await expect(at({ day: '2026-12-25' })).rejects.toThrow('That day is over.')
    await expect(at({ from: '10:15' })).rejects.toThrow('from is a half hour between 08:00 and 20:00')
    await expect(at({ from: '15:00', to: '14:00' })).rejects.toThrow('It ends before it starts.')
    await expect(at({ room: 'Cinema' })).rejects.toThrow('There is no room “Cinema”. There are: Meeting Room 1, Boardroom.')
    await expect(at({ from: '15:00', to: '16:00', attending: 'k' })).rejects.toThrow('Which colleague is “k”: LOKE KAI YEE, KHO WEI JIE?')
  })

  it('reads a time however it is typed', () => {
    expect(['08:00', '9.30', '14', '2pm', '12pm', '12:30 pm', '20:00'].map(t => minutes(t, 't'))).toEqual([480, 570, 840, 840, 720, 750, 1200])
    for (const bad of ['7:30', '20:30', '25:00', '10:10', 'noon', '12am']) expect(() => minutes(bad, 't')).toThrow(ToolProblem)
  })

  it('is moved with what was, and the rest left as it is', async () => {
    const { settled, card } = await ask('move_meeting', { meeting: 'BK-301', from: '10:30' })
    expect(card).toBe('Change BK-301 · Stock check\nWhen: Mon 28 Dec 2026, 10:00–11:00 → Mon 28 Dec 2026, 10:30–11:30\nThe colleagues in it are told.')
    await of('move_meeting').run(settled as never, ctx())
    expect(m.book).toHaveBeenCalledWith({ id: 'b1', room: 'r1', day: '2026-12-28', from: 630, to: 690, title: 'Stock check', department: 'mkt', bookedBy: 'wei', internal: ['wei', 'ky'], guests: [], pax: 5 })
    await expect(ask('move_meeting', { meeting: 'BK-301', from: '10:00' })).rejects.toThrow('BK-301 is like that already.')
  })

  it('is cancelled only by whoever may, and said by its reference or its words', async () => {
    const { settled, card } = await ask('cancel_meeting', { meeting: 'stock' })
    expect(card).toBe('Cancel BK-301 · Stock check\nRoom: Meeting Room 1\nWhen: Mon 28 Dec 2026, 10:00–11:00\nStatus: Booked → Cancelled\nThe colleagues in it are told.')
    m.cancel.mockResolvedValue({ ok: false, reason: 'Only WEI can cancel this meeting.' })
    await expect(of('cancel_meeting').run(settled as never, ctx())).rejects.toThrow('Only WEI can cancel this meeting.')
    m.range.mockResolvedValue({ ok: true, data: { today: '2026-12-26', rooms: ROOMS, bookings: [booking({ canChange: false })] } })
    await expect(ask('cancel_meeting', { meeting: 'BK-301' })).rejects.toThrow('There is no meeting of theirs “BK-301”.')
    m.booking.mockResolvedValue({ ok: true, data: booking({ cancelled: true }) })
    await expect(of('cancel_meeting').card(settled as never, ctx())).rejects.toThrow('BK-301 is cancelled already.')
  })
})

describe('what waits for approval', () => {
  const row = (over: object = {}) => ({ key: 'a1', id: 'a1', groupId: null, voucherNo: 'HV-PV-202612-0975', description: 'Office rent', typeLabel: 'Payment voucher', requestTypes: ['payment_voucher'], amount: 1200, hasAmount: true, payee: 'Landlord Sdn Bhd', pool: 'Venture Pool', category: 'Rental', payBy: 'Bank transfer · Maybank', submitterName: 'Finance', members: [{ id: 'a1', voucherNo: 'HV-PV-202612-0975', typeLabel: 'Payment voucher', amount: 1200, description: 'Office rent' }], voucherIds: ['v1'], ...over })
  const group = row({ key: 'g:g1', id: null, groupId: 'g1', voucherNo: 'HV-PV-202612-0980', description: 'Salary WEI', amount: 9000, payee: 'WEI + 1 more', category: '', members: [{ id: 's1', voucherNo: 'HV-PV-202612-0980', typeLabel: 'Payment voucher', amount: 5000, description: 'Salary WEI' }, { id: 's2', voucherNo: 'HV-PV-202612-0981', typeLabel: 'Payment voucher', amount: 4000, description: 'Salary HANA' }], voucherIds: ['v2', 'v3'] })
  const loan = row({ key: 'l1', id: 'l1', voucherNo: null, description: 'Loan to Carres', typeLabel: 'New loan', requestTypes: ['new_loan'], amount: 50_000, payee: '', pool: '', category: '', members: [{ id: 'l1', voucherNo: null }], voucherIds: [] })
  beforeEach(() => {
    m.queue.mockResolvedValue({ queue: [row(), group, loan], undecidable: { l1: 'You raised it, so somebody else decides it.' } })
    m.batches.mockResolvedValue(new Map([['v2', 'Payroll disbursement Nov 2026']]))
  })

  it('is approved by its numbers, a combined one whole — a salary by its batch for a reader without payroll', async () => {
    const { settled, card } = await ask('approve_requests', { requests: 'HV-PV-202612-0975, hv-pv-202612-0981', note: 'ok' })
    expect(card).toBe([
      'Approve 2 requests · RM 10,200.00',
      'HV-PV-202612-0975: RM 1,200.00 · Landlord Sdn Bhd · Office rent · Venture Pool · Rental · Bank transfer · Maybank · sent by Finance',
      'HV-PV-202612-0980: RM 9,000.00 · Payroll disbursement Nov 2026 · Venture Pool · Bank transfer · Maybank · sent by Finance',
      '↳: 2 requests together',
      'Note: ok',
      'Approving a payment voucher pays it: the bank, the pools and the books move at once.',
    ].join('\n'))
    m.approve.mockResolvedValue({ approved: 2, failed: [{ id: 'x', description: 'HV-PV-202612-0981', error: 'The bank holds less.' }] })
    expect(await of('approve_requests').run(settled as never, ctx())).toEqual({ said: 'Approved 2 requests. Not: HV-PV-202612-0981: The bank holds less.', path: '/approvals' })
    // Never over what a pool or a bank holds: that is ticked on the page, by a person.
    expect(m.approve).toHaveBeenCalledWith({ ids: ['a1'], groupIds: ['g1'], notes: 'ok' })
  })

  it('is read as the hub draws it: what is paid, to whom, from where — and each request of a combined one', async () => {
    expect((await ask('approve_requests', { requests: 'HV-PV-202612-0975' })).card).toBe([
      'Approve HV-PV-202612-0975', 'Amount: RM 1,200.00', 'Pay to: Landlord Sdn Bhd', 'For: Office rent', 'From: Venture Pool · Rental', 'Paid by: Bank transfer · Maybank', 'Sent by: Finance',
      'Approving a payment voucher pays it: the bank, the pools and the books move at once.',
    ].join('\n'))
    const boss = ctx({ permissions: ['payroll_payouts', 'hr_costing'], actions: { 'hr_costing.view': 'all' } })
    expect((await ask('approve_requests', { requests: 'HV-PV-202612-0980' }, boss)).card).toContain('↳ HV-PV-202612-0980: RM 5,000.00 · Salary WEI\n↳ HV-PV-202612-0981: RM 4,000.00 · Salary HANA')
  })

  it('goes to the very rows on its card, whatever else is kept beside them', async () => {
    const { settled } = await ask('approve_requests', { requests: 'HV-PV-202612-0975' })
    m.approve.mockResolvedValue({ approved: 1, failed: [] })
    await of('approve_requests').run({ ...settled, ids: ['l1'], groupIds: ['g1'] } as never, ctx())
    expect(m.approve).toHaveBeenCalledWith({ ids: ['a1'], groupIds: [], notes: undefined })
  })

  it('is refused where the person may not decide, or it waits no more', async () => {
    await expect(ask('approve_requests', { requests: 'l1' })).rejects.toThrow('New loan: Loan to Carres: You raised it, so somebody else decides it.')
    await expect(ask('approve_requests', { requests: 'HV-PV-202612-0001' })).rejects.toThrow('“HV-PV-202612-0001” is not waiting for approval.')
    const { settled } = await ask('reject_requests', { requests: 'HV-PV-202612-0975', reason: 'Wrong bank' })
    m.queue.mockResolvedValue({ queue: [group], undecidable: {} })
    await expect(of('reject_requests').card(settled as never, ctx())).rejects.toThrow('HV-PV-202612-0975 is not waiting any more.')
  })

  it('is rejected with its reason, and nothing decided is a refusal', async () => {
    const { settled, card } = await ask('reject_requests', { requests: 'HV-PV-202612-0975', reason: 'Wrong bank' })
    expect(card).toMatch(/^Reject HV-PV-202612-0975\n[\s\S]*Reason: Wrong bank\nA rejected payment voucher is voided\.$/)
    m.reject.mockResolvedValue({ rejected: 0, failed: [{ id: 'a1', description: 'Office rent', error: 'Not found or already processed' }] })
    await expect(of('reject_requests').run(settled as never, ctx())).rejects.toThrow('Office rent: Not found or already processed')
    await expect(ask('reject_requests', { requests: 'HV-PV-202612-0975' })).rejects.toThrow('Give reason.')
  })

  it('is high-risk, both ways', () => {
    expect(['approve_requests', 'reject_requests'].map(n => of(n).risk)).toEqual(['high', 'high'])
  })
})
