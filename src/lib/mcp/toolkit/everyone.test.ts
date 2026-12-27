import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import type { AgentCaller } from '../caller'
import { runNamed } from '../named'
import { EVERYONE } from './everyone'

vi.mock('server-only', () => ({}))

/**
 * One's own things as an AI's tools (2026-12-25). Nobody's own login is there to try them with on the real data, so the
 * database's answers stand here as its functions write them: Wei Ling of Marketing, Wednesday 14 October 2026, 10:09.
 */
const work = { type: 'work', start: '09:00', end: '18:00', break: 60 }
const punch = (day: string, dir: string, time: string, staffId = 'ann') => ({ id: day + dir + staffId, staffId, day, dir, time, source: 'app', locationId: 'hq', distance: 38, inside: true, accuracy: 8, device: '', photo: true, reason: '', invalid: false, invalidReason: '' })
const step = (over: object = {}) => ({ id: 's', seq: 1, role: 'upline', approverId: 'dl', approver: 'Daniel Lee', state: 'waiting', decidedBy: null, onBehalf: false, note: '', arrivedAt: '2026-10-12T02:14:00Z', decidedAt: null, ...over })
const asked = (over: object) => ({ id: 'r', ref: 'LV-2610-004', staffId: 'ann', who: 'Wei Ling Ong', kind: 'leave', leaveCode: 'AL', from: '2026-10-22', to: '2026-10-23', days: 2, hours: null, detail: {}, reason: 'Family trip', attachment: null, hasAttachment: false, route: 'upline_only', status: 'pending', onBehalf: false, by: 'Wei Ling Ong', sentAt: '2026-10-12T02:14:00Z', decidedAt: null, steps: [step()], events: [], ...over })
const ME = { id: 'ann', name: 'Wei Ling Ong', code: 'HV-0142', titleId: 't', title: 'Marketing Executive', level: 3, levelName: 'Executive', departmentId: 'mkt', department: 'Marketing', hireDate: '2023-03-03', hasLogin: true, uplineId: 'dl', upline: 'Daniel Lee', uplineHasLogin: true, templateId: null }
const ASSIGNED = [{ id: 'a', level: 'company', titleId: null, staffId: null, label: 'Everyone', mode: 'clock', scheduleId: 's1', locationId: 'hq', anywhere: false, ot: 'by_wage', from: '2026-01-01' }]
const profile = asked({ id: 'pf', ref: 'PF-2610-009', kind: 'profile', leaveCode: null, from: null, to: null, days: null, detail: { changes: [{ key: 'contact_number', field: 'Phone', from: '012', to: '013' }, { key: 'bank_account_no', field: 'Bank account', from: '•••• 3376', to: '•••• 9041' }] } })
const overtime = asked({ id: 'ot', ref: 'OT-2610-011', kind: 'ot', leaveCode: null, from: '2026-10-08', to: '2026-10-08', days: null, hours: 2, status: 'approved', reason: 'Booth set-up', sentAt: '2026-10-08T02:00:00Z' })
const NO_LEDGER = { year: 2026, entries: [], leave: [], marks: [] }

const ANSWERS: Record<string, unknown> = {
  att_me: {
    today: '2026-10-14', workDay: '2026-10-14', now: '10:09:00', me: ME, reports: 2,
    schedules: [{ id: 's1', name: 'Office 9–6', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => ({ day: d, ...work })).concat([{ day: 'Sat', type: 'off' }, { day: 'Sun', type: 'rest' }] as never) }],
    locations: [{ id: 'hq', name: 'HQ', address: 'Puchong', state: 'Selangor', radius: 150, lat: 3.05, lng: 101.62 }], holidays: [], assignments: ASSIGNED,
    leaveTypes: [
      { id: 'al', code: 'AL', name: 'Annual leave', groups: [{ titles: ['all'], levels: ['all'], base: 12, steps: [] }], rules: '', route: 'upline_only', counts: 'working', accrues: true, unpaid: false, drawsFrom: null },
      { id: 'ul', code: 'UL', name: 'Unpaid leave', groups: [], rules: '', route: 'upline_then_hr', counts: 'working', accrues: false, unpaid: true, drawsFrom: null },
    ],
    otRates: [{ dayType: 'work', multiplier: 1.5, minimum: 1.5 }], routes: [],
    policies: [{ id: 'p', from: '2026-01-01', fenceMode: 'flag', photoRequired: true, earliestInMin: 120, cutover: '04:00', graceMin: 5, correctionsPerMonth: 3, otWarnH: 80, otFlagH: 104, otBase: 'basic', photoKeepDays: 90, otWageCap: 4000 }],
    month: {
      month: '2026-10-01', marks: [], overrides: [], decisions: [], close: null, leave: [],
      punches: [punch('2026-10-12', 'in', '08:55'), punch('2026-10-13', 'in', '09:20'), punch('2026-10-13', 'out', '18:04'), punch('2026-10-14', 'in', '08:57')],
    },
    requests: [asked({}), profile, overtime], correctionsUsed: 0, noticeRead: true, fairs: [],
    ledger: { ...NO_LEDGER, leave: [{ id: 'x', ref: 'LV-2610-004', staffId: 'ann', code: 'AL', from: '2026-10-22', to: '2026-10-23', days: 2, status: 'pending', onBehalf: false, by: '', reason: '', sentAt: '', decidedAt: null, steps: [] }] },
  },
  att_me_today: { me: true, name: ME.name, workDay: '2026-10-14', now: '10:09:00', mode: 'clock', day: { day: 'Wed', ...work }, dayType: 'work', holiday: null, grace: 5, onLeave: null, onLeaveName: null, punches: [{ dir: 'in', time: '08:57', inside: true, source: 'app' }], noticeRead: true },
  att_my_team: {
    today: '2026-10-14', assignments: ASSIGNED, marks: [], leave: [], otHours: { pn: 9.5 }, ledger: NO_LEDGER, punches: [punch('2026-10-14', 'in', '09:12', 'pn')],
    reports: [{ ...ME, id: 'pn', name: 'Priya Nair', reportsToMe: true }, { ...ME, id: 'jt', name: 'Jason Tan', reportsToMe: true }],
    waiting: [{ ...asked({ staffId: 'pn', who: 'Priya Nair', ref: 'OT-2610-020', kind: 'ot', leaveCode: null, from: '2026-10-15', to: '2026-10-15', days: null, hours: 3, reason: 'Fair', detail: { from: '18:00', to: '21:00' } }), nth: null }],
  },
  att_my_org: {
    me: 'ann', departmentId: 'mkt',
    people: [['lck', 'Lim Chee Keong', 'Principal', 'dir', null, true], ['dl', 'Daniel Lee', 'Marketing Manager', 'mkt', 'lck', true], ['ann', ME.name, ME.title, 'mkt', 'dl', true], ['pn', 'Priya Nair', 'Designer', 'mkt', 'ann', false], ['ct', 'Chloe Tan', 'Designer', 'mkt', 'dl', false]]
      .map(([id, name, title, departmentId, reportsTo, inLine]) => ({ id, name, title, departmentId, reportsTo, inLine, rank: 3, level: 'Executive', department: 'Marketing', status: id === 'ct' ? 'leave' : 'present', phone: '012-999 0000' })),
  },
  my_record: { id: 'ann', name: ME.name, code: ME.code, title: ME.title, department: ME.department, hireDate: ME.hireDate, upline: ME.upline, phone: '012-345 6789', email: 'wl@x.my', address: '1 Jalan Mawar', ecName: 'Ong Ah Kow', ecPhone: '016-111 2222', ecRel: 'Father', bank: 'Maybank', accountLast4: '3376', nric: '9•••••-••-5555', photo: null },
  my_payslips: [{ month: '2026-09-01', status: 'paid', paidOn: '2026-09-30', bank: 'Maybank', accountLast4: '3376', basic: 4200, statutoryAllowance: 200, nonStatutoryAllowance: 0, otHours: 2, otAmount: 60.58, commission: 0, unpaidLeaveDays: 0, deduction: 0, epf: 491, socso: 19.75, eis: 7.9, pcb: 128.4, withholding: 0, skbbk: 0, payLineEarnings: 0, payLineDeductions: 0, gross: 4460.58, net: 3813.53, attendance: null }],
  my_payment_requests: [
    { id: '1', requestNo: 'PRQ-2609-0001', status: 'paid', kind: 'claim', mine: true, requesterName: ME.name, departmentName: 'Marketing', payToSalary: false, payeeName: ME.name, payeeBank: 'Maybank', payeeAccount: '514012345678', description: 'Parking', total: 12, submittedAt: '2026-09-02T02:00:00Z', createdAt: '2026-09-02T02:00:00Z', items: [], shares: [], files: [] },
    { id: '2', requestNo: 'PRQ-2610-0007', status: 'rejected', kind: 'direct_pay', mine: true, requesterName: ME.name, departmentName: 'Marketing', payToSalary: false, payeeName: 'Print Shop', payeeBank: 'CIMB', payeeAccount: '8001234567', description: 'Flyers', attached: { kind: 'campaign', id: 'c', code: 'CMP-HC-2612-001', name: 'Mid Valley fair', co: { code: 'HC', name: 'Houzs Century' } }, total: 900, rejectedStage: 'finance', rejectReason: 'No invoice', submittedAt: '2026-10-01T02:00:00Z', createdAt: '2026-10-01T02:00:00Z', items: [], shares: [], files: [{ id: 'f', kind: 'receipt', name: 'flyer.pdf' }] },
  ],
  my_it_requests: [{ id: 'i', ref: 'IT-0020', category: 'bug', title: 'Button', details: 'It does nothing', status: 'fixed', app: 'hr', device: null, createdAt: '2026-10-10T02:00:00Z', updatedAt: '', statusAt: null, statusByName: null, senderName: ME.name, senderTitle: null, mine: true, files: [], notes: [{ id: 'n', side: 'it', authorName: 'WEI', body: 'Done', statusFrom: 'new', statusTo: 'fixed', at: '2026-10-11T02:00:00Z' }] }],
  my_memos: { staffId: 'ann', memos: [
    { id: 'm2', title: 'House rules', body: 'x'.repeat(900), sender: 'HR', kind: 'Memo', publishedAt: '2026-10-12T02:00:00Z', version: 1, requiresAck: false, readAt: '2026-10-12T03:00:00Z' },
    { id: 'm1', title: 'Confirmation', body: 'You are confirmed.', sender: 'HR', kind: 'Letter', publishedAt: '2026-10-01T02:00:00Z', version: 1, requiresAck: true, attachmentName: 'letter.pdf' }] },
  my_documents: { staffId: 'ann', company: [{ id: 'c', name: 'Leave policy', fileName: 'leave.pdf', uploadedAt: '2026-09-01T02:00:00Z', seen: true }], personal: {
    folders: [{ id: 'f', name: 'Contracts', parent: null, at: '' }], files: [{ id: 'd', ref: 'D1', name: 'contract.pdf', at: '2026-10-02T02:00:00Z', parent: 'f', seen: false }],
    letters: [{ id: 'l', ref: 'L1', typeName: 'Offer letter', name: 'offer.pdf', at: '2023-02-01T02:00:00Z', readAt: '2023-02-02T02:00:00Z' }] } },
  notifications_mine: { unread: 1, items: [{ id: 'n', kind: 'claims', title: 'Rejected', body: 'PRQ-2610-0007', refKind: 'payment_request', refId: '2', at: '2026-10-02T02:00:00Z', read: false }] },
  meeting_rooms_range: { from: '2026-10-15', to: '2026-10-15', today: '2026-10-14', rooms: [{ id: 'r1', name: 'Meeting Room 1', seats: 15, location: 'HQ', facilities: '' }], bookings: [
    { id: 'b', ref: 'BK-1', room: 'r1', roomName: 'Meeting Room 1', day: '2026-10-15', from: 600, to: 690, title: 'Site visit', source: 'portal', department: 'HR', bookedBy: 'LI SEAN', internal: [{ id: 'x', name: 'WEI' }], guests: [{ name: 'Prof Lim', company: 'UTM' }], pax: 6 }] },
}
/** principal@: a login on no People record, as the same functions answer it. */
const SHARED: Record<string, unknown> = {
  ...Object.fromEntries(Object.keys(ANSWERS).map(k => [k, []])), att_me: { today: '2026-10-14', workDay: '2026-10-14', now: '10:09:00', me: null }, att_me_today: { me: false, workDay: '2026-10-14' },
  att_my_team: { today: '2026-10-14', reports: [], waiting: [] }, att_my_org: { me: null, people: [] }, my_record: null, my_memos: { staffId: null, memos: [] }, my_documents: { staffId: null, company: [], personal: {} }, notifications_mine: { unread: 0, items: [] },
}

function ask(name: string, args: Record<string, unknown> = {}, answers = ANSWERS, refused: string[] = []) {
  const db = { rpc: async (fn: string) => (refused.includes(fn) ? { data: null, error: { code: '42501', message: 'Claim is not open to your account.' } } : { data: answers[fn] ?? null, error: null }), from: () => ({ select: () => ({ order: async () => ({ data: [] }) }) }) }
  const user = { id: 'u', name: 'WEI LING', role: 'staff', permissions: ['meeting_rooms'] } as unknown as User
  return runNamed({ db, user, origin: 'https://portal.test' } as unknown as AgentCaller, EVERYONE.find(t => t.name === name)!, args) as Promise<Record<string, never>>
}

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-14T02:09:00Z') }) })
afterAll(() => { vi.useRealTimers() })

describe('one’s own things', () => {
  it('attendance: now, each day as it counts, what still needs doing', async () => {
    const a = await ask('my_attendance') as unknown as { now: string; totals: object; to_do: string[]; days: Array<{ day: string }> }
    expect(a).toMatchObject({ month: '2026-10', schedule: 'Office 9–6 · Mon–Fri', now: 'Clocked in · IN 08:57 · worked 1 h 12 m', hr_closes_it_on: '2026-11-03' })
    expect(a.totals).toMatchObject({ punches: '4 · 15 missing', late: '20 min · 1 day' })
    expect(a.days).toHaveLength(14)
    expect(a.days.slice(-3)).toEqual([
      { day: '2026-10-12', counts_as: 'Incomplete', in: '08:55', note: 'No OUT punch' },
      { day: '2026-10-13', counts_as: 'Late', in: '09:20', out: '18:04', note: 'Late 20 min' },
      { day: '2026-10-14', counts_as: 'Present', in: '08:57', note: 'Today' }])
    expect(a.to_do).toContain('12 Oct has no OUT punch. File a correction before HR closes October on 3 Nov.')
  })

  it('leave: what is left of each type, and with whom a request is', async () => {
    expect(await ask('my_leave')).toMatchObject({
      year: 2026, waiting_for_a_decision: 1,
      balances: [{ type: 'Annual leave', days_left: 7, days_in_all: 9, used: 0, waiting: 2 }, { type: 'Unpaid leave', used: 0 }],
      requests: [{ number: 'LV-2610-004', what: 'Annual leave', from: '2026-10-22', to: '2026-10-23', amount: '2 days', status: 'Waiting', steps: ['Daniel Lee (Upline): waiting · Arrived 12 Oct, 10:14'] }],
    })
  })

  it('pay: every month, or one slip whose lines come to the net', async () => {
    expect(await ask('my_pay')).toMatchObject({ found: 1, payslips: [{ month: '2026-09', paid_on: '2026-09-30', gross: 4460.58, net: 3813.53, download: { pdf: 'https://portal.test/my-payslip/2026-09-01' } }], this_month: 'October: Open · made after 3 Nov' })
    const slip = await ask('my_pay', { month: '2026-09' }) as unknown as { net: number; lines: Array<{ item: string; amount: number }> }
    expect(slip.lines).toContainEqual({ item: 'EPF · 11%', amount: -491 })
    expect(slip.lines.reduce((s, l) => s + l.amount, 0)).toBeCloseTo(slip.net, 2)
    await expect(ask('my_pay', { month: '2026-10' })).rejects.toThrow('No payslip of 2026-10 has been paid. There are 2026-09.')
  })

  it('requests to Finance, IT and HR, the open ones first; none to Finance for an account without Claim', async () => {
    const all = await ask('my_requests') as unknown as { open: number; rows: Array<Record<string, unknown>> }
    expect(all.rows.map(r => [r.number, r.status])).toEqual([['PF-2610-009', 'Waiting'], ['IT-0020', 'Fixed'], ['PRQ-2610-0007', 'Rejected — fix and send again'], ['OT-2610-011', 'Approved'], ['PRQ-2609-0001', 'Paid']])
    expect(all.open).toBe(3)
    expect(all.rows[2]).toMatchObject({ kind: 'Direct payment', pays: 'Print Shop', amount: 900, note: 'Rejected by Finance: No invoice', files: ['flyer.pdf'] })
    expect(all.rows[2]).toMatchObject({ attached_to: 'campaign CMP-HC-2612-001 Mid Valley fair (Houzs Century)' })
    expect((await ask('my_requests', { kind: 'payment' }, ANSWERS, ['my_payment_requests'])).rows).toEqual([])
  })

  // 2026-12-27: one that was sent may be edited, and says so for good.
  it('a request edited after it was sent tells what it was → what it is — of an account only that it is another one', async () => {
    const [, was] = ANSWERS.my_payment_requests as Array<Record<string, unknown>>
    const snap = { kind: 'direct_pay', departmentName: 'Marketing', total: 800, payToSalary: false, payeeName: 'Print Shop', payeeBank: 'CIMB', payeeAccount: '8001234567', items: [{ description: 'Flyers', amount: 800 }], files: [{ name: 'flyer.pdf', path: 'x/f.pdf' }], byHeadcount: false, shares: [], attached: null, unattached: true }
    const edit = { id: 'e1', at: '2026-10-12T02:05:00Z', byName: ME.name, approvedAt: '2026-10-12T01:00:00Z', approvedByName: 'DANIEL LEE', accountChanged: true, was: snap, now: { ...snap, total: 900, payeeAccount: '556677889900', items: [{ description: 'Flyers', amount: 900 }] } }
    const { rows } = await ask('my_requests', { kind: 'payment' }, { ...ANSWERS, my_payment_requests: [{ ...was, status: 'with_finance', payeeAccount: '556677889900', edits: [edit] }] }) as unknown as { rows: object[] }
    expect(rows).toMatchObject([{ status: 'With Finance', note: 'Edited', edited: ['12 Oct 2026, 10:05, Wei Ling Ong: amount RM 800.00 → RM 900.00; another account (DANIEL LEE had approved it)'] }])
    expect(JSON.stringify(rows)).not.toMatch(/4567|9900/)
    // Never edited: nothing is said of it.
    expect((await ask('my_requests', { kind: 'payment' })).rows[0]).not.toHaveProperty('edited')
  })

  it('memos, documents and notices, with what was not opened yet', async () => {
    const memos = await ask('my_memos_and_letters') as unknown as { rows: Array<{ title: string; acknowledgement?: string; text: string }> }
    expect(memos).toMatchObject({ not_read: 1, to_acknowledge: 1 })
    expect(memos.rows.map(m => [m.title, m.acknowledgement, m.text.length])).toEqual([['Confirmation', 'still to be given', 18], ['House rules', undefined, 900]])
    expect((await ask('my_files')).rows).toEqual([
      { whose: 'personal', kind: 'PDF', name: 'contract.pdf', folder: 'Contracts', date: '2026-10-02', state: 'new' },
      { whose: 'company', kind: 'PDF', name: 'Leave policy', date: '2026-09-01', state: 'opened' },
      { whose: 'personal', kind: 'Offer letter', name: 'offer.pdf', date: '2023-02-01', state: 'read' }])
    expect(await ask('my_notifications')).toMatchObject({ unread: 1, rows: [{ at: '2026-10-02 10:00', about: 'claims', title: 'Rejected', read: false }] })
  })

  it('the team: their line, who is in, what waits for them', async () => {
    expect(await ask('my_team')).toEqual({
      day: '2026-10-14',
      reports_to: [{ name: 'Daniel Lee', title: 'Marketing Manager' }, { name: 'Lim Chee Keong', title: 'Principal' }],
      who_report_to_them: [{ name: 'Priya Nair', today: 'Late', detail: 'IN 09:12 · HQ · 38 m · 12 min past 09:00' }, { name: 'Jason Tan', today: 'Not in', detail: 'No punch yet · starts 09:00' }],
      waiting_for_their_decision: [{ number: 'OT-2610-020', from: 'Priya Nair', what: 'Overtime · asked first', when: 'Thu 15 Oct · 18:00–21:00', amount: '3 h', reason: 'Fair', balance: '9.5 h this month', decided_by: 'You decide' }],
      others_in_the_department: [{ name: 'Daniel Lee', title: 'Marketing Manager', today: 'Present' }, { name: 'Chloe Tan', title: 'Designer', today: 'On leave' }],
    })
  })

  it('never says an NRIC, a bank account or somebody else’s phone', async () => {
    expect(await ask('my_profile')).toMatchObject({ name: ME.name, staff_number: 'HV-0142', reports_to: 'Daniel Lee', people_who_report_to_them: 2, emergency_contact: 'Ong Ah Kow · Father', change_waiting_for_hr: 'PF-2610-009: Mobile, Account number' })
    const said = JSON.stringify(await Promise.all(EVERYONE.map(t => ask(t.name))))
    expect(['5555', '3376', '9041', '514012345678', '8001234567', '016-111', '012-999'].filter(x => said.includes(x))).toEqual([])
  })

  it('a shared login is told it is nobody’s, not that there is nothing', async () => {
    for (const name of ['my_profile', 'my_attendance', 'my_leave', 'my_pay', 'my_team']) expect(await ask(name, {}, SHARED)).toMatchObject({ found: 0, note: expect.stringContaining('on no People record') })
    for (const name of ['my_memos_and_letters', 'my_files']) expect(await ask(name, {}, SHARED)).toMatchObject({ rows: [], note: expect.stringContaining('on no People record') })
    expect((await ask('my_requests', {}, SHARED)).rows).toEqual([])
  })
})

describe('the meeting rooms', () => {
  it('who has which, and the hours between', async () => {
    expect(await ask('meeting_rooms', { day: '2026-10-15' })).toMatchObject({
      bookings: 1, rooms: [{ room: 'Meeting Room 1', seats: 15 }],
      days: [{ day: '2026-10-15', free: { 'Meeting Room 1': ['08:00–10:00', '11:30–20:00'] }, booked: [{ room: 'Meeting Room 1', from: '10:00', to: '11:30', for: 'Site visit', booked_by: 'LI SEAN', department: 'HR', people: 6, attending: ['WEI'], guests: ['Prof Lim · UTM'], reference: 'BK-1' }] }],
    })
  })
})
