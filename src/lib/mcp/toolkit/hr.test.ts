import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HIRING_BOARD } from '@/test/hiring-board'
import { inTimeZoneAsync } from '@/test/time-zone'
import { actionsFromKeys } from '@/lib/permission-actions'
import type { User } from '@/types'
import type { AgentCaller } from '../caller'
import { runNamed } from '../named'
import { opensFor } from '../tool'
import { HR } from './hr'

vi.mock('server-only', () => ({}))

/**
 * HR's tools over a made-up office of four, Wednesday 14 October 2026, 09:41 (2026-12-26): Attendance is not set up in
 * production, so nothing there says whether its figures are right; and what must never leave the portal is held here.
 */
const TODAY = '2026-10-14'
const work = { type: 'work', start: '09:00', end: '18:00', break: 60 }
const person = (id: string, name: string, department: string, over: object = {}) => ({
  id, name, code: `HV-${id}`, titleId: 't', title: 'Executive', level: 3, levelName: 'Executive', departmentId: department, department,
  hireDate: '2020-03-15', hasLogin: true, uplineId: 'dana', upline: 'Dana Lim', uplineHasLogin: true, templateId: 'tpl', ...over,
})
const punch = (staffId: string, date: string, dir: string, time: string) => ({
  id: `${staffId}${date}${dir}`, staffId, day: `2026-10-${date}`, dir, time, source: 'app', locationId: 'hq', distance: 20, inside: true, accuracy: 5, device: '', photo: false, reason: '', invalid: false, invalidReason: '',
})
const step = (over: object = {}) => ({ id: 's', seq: 1, role: 'upline', approverId: 'dana', approver: 'Dana Lim', state: 'waiting', decidedBy: null, onBehalf: false, note: '', arrivedAt: '2026-10-12T02:14:00Z', decidedAt: null, ...over })
const asked = (over: object) => ({
  id: 'r', ref: 'LV-2610-004', staffId: 'ann', who: 'Ann Lee', kind: 'leave', leaveCode: 'AL', from: '2026-10-22', to: '2026-10-23', days: 2, hours: null, detail: {}, reason: 'Family trip', attachment: null, hasAttachment: false,
  route: 'upline_only', status: 'pending', onBehalf: false, by: 'Ann Lee', sentAt: '2026-10-12T02:14:00Z', decidedAt: null, steps: [step()], events: [], ...over,
})
const ATTENDANCE = {
  att_config: {
    today: TODAY, now: '09:41', canCreate: true, canEdit: true, canApprove: true, me: 'HR',
    people: [person('ann', 'Ann Lee', 'Marketing'), person('ben', 'Ben Tan', 'Finance'), person('cat', 'Cat Wong', 'Finance', { hireDate: '2026-07-01' }), person('dan', 'Dan Ng', 'Marketing')],
    titles: [{ id: 't', name: 'Executive', level: 3, departmentId: null, hasTemplate: true }], levels: [{ rank: 3, name: 'Executive' }], departments: ['Finance', 'Marketing'].map(name => ({ id: name, name })),
    schedules: [{ id: 's1', name: 'Office 9–6', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day): object => ({ day, ...work })).concat({ day: 'Sat', type: 'off' }, { day: 'Sun', type: 'rest' }) }],
    locations: [{ id: 'hq', name: 'HQ', address: 'Puchong', state: 'Selangor', radius: 150, lat: 3, lng: 101 }], holidays: [{ id: 'h', day: '2026-11-08', name: 'Deepavali', kind: 'compulsory', states: 'All' }],
    // They start to clock in on Monday the 12th.
    assignments: [{ id: 'a', level: 'company', titleId: null, staffId: null, label: 'Everybody', mode: 'clock', scheduleId: 's1', locationId: 'hq', anywhere: false, ot: 'by_wage', from: '2026-10-12' }],
    leaveTypes: [
      { id: 'al', code: 'AL', name: 'Annual leave', groups: [{ titles: ['all'], levels: ['all'], base: 12, steps: [] }], rules: '', route: 'upline_only', counts: 'working', accrues: false, unpaid: false, drawsFrom: null },
      { id: 'sl', code: 'SL', name: 'Sick leave', groups: [{ titles: ['all'], levels: ['all'], base: 14, steps: [] }], rules: '', route: 'hr_only', counts: 'working', accrues: false, unpaid: false, drawsFrom: null },
    ],
    otRates: [{ dayType: 'work', multiplier: '1.5', minimum: '1.5' }], routes: [],
    policies: [{ id: 'p', from: '2026-01-01', fenceMode: 'flag', photoRequired: true, earliestInMin: 120, cutover: '04:00', graceMin: 5, correctionsPerMonth: 3, otWarnH: 80, otFlagH: 104, otBase: 'basic', photoKeepDays: 90, otWageCap: '4000' }],
  },
  att_month: {
    month: '2026-10-01', marks: [], overrides: [], decisions: [], close: null, leave: [{ id: 'l', ref: 'LV-1', staffId: 'dan', code: 'AL', from: '2026-10-13', to: '2026-10-15', status: 'approved' }],
    punches: [
      punch('ann', '12', 'in', '08:55'), punch('ann', '12', 'out', '18:00'), punch('ann', '13', 'in', '09:20'), punch('ann', '13', 'out', '18:00'), punch('ann', '14', 'in', '08:57'),
      punch('ben', '12', 'in', '08:50'), punch('ben', '13', 'in', '09:00'), punch('ben', '13', 'out', '18:00'), punch('ben', '14', 'in', '09:15'), punch('dan', '12', 'in', '09:00'), punch('dan', '12', 'out', '18:00'),
    ],
  },
  att_requests_list: [
    asked({}),
    asked({ id: 'p', ref: 'PF-2610-009', staffId: 'ben', who: 'Ben Tan', by: 'Ben Tan', kind: 'profile', leaveCode: null, from: null, to: null, days: null, reason: '', sentAt: '2026-10-13T16:30:00Z', steps: [step({ role: 'hr', approver: 'HR', arrivedAt: '2026-10-13T16:30:00Z' })],
      detail: { changes: [{ key: 'contact_number', field: 'Phone', from: '012-1', to: '013-2' }, { key: 'bank_account_no', field: 'Bank account', from: '514012345678', to: '8001234567' }, { key: 'nric', field: 'NRIC', from: null, to: '900101145555' }] } }),
    asked({ id: 'o', ref: 'OT-2609-011', staffId: 'cat', who: 'Cat Wong', by: 'Cat Wong', kind: 'ot', leaveCode: null, from: '2026-09-08', to: '2026-09-08', days: null, hours: 2, status: 'approved', sentAt: '2026-09-08T02:00:00Z', decidedAt: '2026-09-09T02:00:00Z', steps: [step({ state: 'approved', decidedBy: 'Dana Lim', note: 'Booth' })] }),
  ],
  att_ledger: {
    year: 2026, marks: [], entries: [{ id: 'e', ref: 'OP-1', staffId: 'dan', code: 'AL', kind: 'opening', days: -7, date: '2026-10-12', note: 'Used before the portal', detail: {}, by: 'HR', at: '2026-10-12T01:00:00Z', events: [] }],
    leave: [{ id: 'l', ref: 'LV-1', staffId: 'dan', code: 'AL', from: '2026-10-13', to: '2026-10-15', days: 3, status: 'approved', onBehalf: false, by: 'Dan Ng', reason: '', sentAt: '2026-10-10T02:00:00Z', decidedAt: '2026-10-11T02:00:00Z', steps: [] }],
  },
}
const CODE = 'g3stC0deNobodyMaySee'
const SIGNATURE = 'data:image/png;base64,SIGNEDBYHAND'
const letter = (id: string, staffName: string, over: object = {}) => ({ id, ref: `D-${id}`, staffId: staffName, staffName, typeId: 'o', typeName: 'Offer letter', fileName: `${id}.pdf`, size: 10, filedAt: '2026-10-01T02:00:00Z', filedBy: 'HR', source: 'upload', readAt: null, acknowledgedAt: null, withdrawnAt: null, hiddenAt: null, events: [], ...over })
const memo = (id: string, title: string, publishedAt: string) => ({ id, kind: 'Memo', title, publishedAt, audience: 'Marketing', subDepartments: [], recipients: 2, acknowledged: 1 })
const DOCUMENTATION = {
  departments: [{ id: 'd', name: 'Marketing Department', people: 2 }], people: ['Ann Lee', 'Ben Tan'].map(name => ({ id: name, name, code: null, title: 'Executive', departmentId: 'd' })), documents: [], publishTypes: [],
  letterTypes: [{ id: 'o', name: 'Offer letter', compulsory: true, count: 1 }, { id: 'w', name: 'Warning letter', compulsory: false, count: 0 }], letters: [letter('1', 'Ann Lee', { readAt: '2026-10-01T03:00:00Z' })],
  published: [memo('m1', 'House rules 2', '2026-10-12T02:00:00Z'), memo('m2', 'House rules', '2026-10-02T02:00:00Z')],
}
const RECORD = {
  id: 'ann', employee_name: 'LEE AH ANN', first_name: 'Ann', last_name: 'Lee', employee_code: 'HV-0142', designation: 'Executive', user_id: null, status: 'active', resignation_date: null, hire_date: '2024-10-14', employment_status: 'probation',
  probation_months: 3, probation_end: '2026-10-30', title_id: 't', reports_to: null, titles: { id: 't', name: 'Executive', level_id: 'l3', template_id: null }, departments: { name: 'Marketing', payroll_source: 'imported', segment_key: 'MKT' }, users: null,
  department_id: 'd', basic_salary: 4200, allowances: 300, non_statutory_allowance: 0, epf_category: 'A', socso_category: '1', is_epf_exempt: false, pcb_category: '1', children_count: 0, employment_type: 'permanent', bank_name: 'Maybank', contact_number: '012-345 6789',
}
const TABLES: Record<string, object[]> = { hr_staff_costs: [RECORD], title_levels: [{ id: 'l3', rank: 3, name: 'Executive' }], titles: [{ id: 't', name: 'Executive', department_id: 'd', level_id: 'l3', is_active: true }] }
const ANSWERS: Record<string, unknown> = {
  ...ATTENDANCE,
  staff_private_fields: [{ id: 'ann', nric: '900101145555', bank_account_no: '514012345678', bank_account_no_2: null }],
  guest_link_admin: { on: true, code: CODE, booking: true, hiring: false, days: 21, today: TODAY, canEdit: true, rooms: [], subs: [], bookings: [], hires: 2 },
  hiring_board: {
    ...HIRING_BOARD, candidateFields: [...HIRING_BOARD.candidateFields, { id: 'ic', label: 'IC number', type: 'text', options: '' }],
    requests: HIRING_BOARD.requests.map(r => ({ ...r, candidates: r.candidates.map(c => ({ ...c, answers: { ...c.answers, ic: '900101145555' } })) })),
  },
  hiring_bank: null, hr_documentation: DOCUMENTATION,
  hr_memo_preview: { ...DOCUMENTATION.published[0], body: 'Lock the door.', sender: 'HR', requiresAck: true, people: [
    { staffId: 'ann', name: 'Ann Lee', department: 'Marketing', hasLogin: true, readAt: '2026-10-12T03:00:00Z', acknowledgedAt: '2026-10-12T03:05:00Z', signature: SIGNATURE },
    { staffId: 'ben', name: 'Ben Tan', department: 'Marketing', hasLogin: true, readAt: null, acknowledgedAt: null, signature: null },
  ] },
}

/** What a query answers, whatever is chained to it: `eq` and `maybeSingle` as the database would. */
const query = (rows: unknown): unknown => new Proxy({}, {
  get: (_, asks) => {
    if (asks === 'then') return (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok, no)
    if (asks === 'single' || asks === 'maybeSingle') return async () => ({ data: Array.isArray(rows) ? rows[0] ?? null : rows, error: null })
    if (asks === 'eq' && Array.isArray(rows)) return (column: string, value: unknown) => query(rows.filter(r => !(column in r) || r[column] === value))
    return () => query(rows)
  },
})
const PERMISSIONS = ['attendance', 'team', 'hiring', 'guest_link', 'hr_costing', 'director_salary', 'director_pool', 'documentation']
const reader = (over: { permissions?: string[]; sensitive?: string[] } = {}) => ({ id: 'u', name: 'HR', role: 'hr', permissions: PERMISSIONS, sensitive: ['salary', 'nric', 'bank'], actions: actionsFromKeys(over.permissions ?? PERMISSIONS), tabs: null, ...over }) as unknown as User
const db = { from: (table: string) => query(TABLES[table] ?? []), rpc: (fn: string) => query(ANSWERS[fn] ?? null) }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ask = (name: string, args: Record<string, unknown> = {}, user = reader()) => runNamed({ db, user, origin: 'https://portal.test' } as unknown as AgentCaller, HR.find(t => t.name === name)!, args) as Promise<any>

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-10-14T01:41:00Z'), toFake: ['Date'] }) })
afterEach(() => { vi.useRealTimers() })

describe('Attendance, as the pages reckon it', () => {
  it('says who is in, late, missing and away today', async () => {
    const a = await ask('attendance_today')
    expect(a.people_who_clock_today).toBe(4)
    expect(a.clocked_in.who).toEqual([{ name: 'Ann Lee', department: 'Marketing', came_in: '08:57', detail: 'HQ · 20 m' }])
    expect(a.late.who).toEqual([{ name: 'Ben Tan', department: 'Finance', came_in: '09:15', detail: '15 min after 09:00 · Executive' }])
    expect(a.not_in_yet.who.map((p: { name: string }) => p.name)).toEqual(['Cat Wong'])
    expect(a.on_leave.who).toEqual([{ name: 'Dan Ng', department: 'Marketing', detail: 'Annual leave · 13–15 Oct' }])
    expect((await ask('attendance_today', { department: 'finance' })).people_who_clock_today).toBe(2)
  })

  it('adds a month up, and gives one person’s days with what was wrong', async () => {
    const { totals, rows } = await ask('attendance_records', { month: '2026-10' })
    // A day with an IN is a day in, clocked out or not (Ben's Monday); Dan's leave runs to the 15th.
    expect(rows.map((r: { name: string; days_in: number; late: number; absent: number; on_leave: number }) => [r.name, r.days_in, r.late, r.absent, r.on_leave])).toEqual([
      ['Ann Lee', 3, 1, 0, 0], ['Ben Tan', 3, 1, 0, 0], ['Cat Wong', 0, 0, 2, 0], ['Dan Ng', 1, 0, 0, 3],
    ])
    expect(totals).toEqual({ days_in: 7, late: 2, on_leave: 3, absent: 2 })
    const ann = await ask('attendance_records', { month: '2026-10', person: 'ann' })
    expect(ann.rows.find((d: { day: string }) => d.day === '2026-10-13')).toMatchObject({ weekday: 'Tue', what: 'Late', in: '09:20', out: '18:00', late_minutes: 20 })
  })

  it('lists what waits and for whom, and keeps back a bank account or an NRIC somebody asked to change', async () => {
    const a = await ask('leave_and_requests')
    expect([a.waiting_for_hr, a.waiting_at_an_upline, a.decided]).toEqual([1, 1, 1])
    expect(a.rows.map((r: { ref: string; waits_for: string }) => [r.ref, r.waits_for])).toEqual([['PF-2610-009', 'HR'], ['LV-2610-004', 'Dana Lim']])
    // Sent at 00:30 on the 14th in the office.
    expect(a.rows[0].sent_at).toBe('2026-10-14 00:30')
    expect(a.rows[0].changes).toEqual(['Phone: 012-1 → 013-2', 'Bank account (not shown)', 'NRIC (not shown)'])
    expect(JSON.stringify(a)).not.toMatch(/514012345678|8001234567|900101145555/)
    expect((await ask('leave_and_requests', { show: 'all', month: '2026-09' })).rows.map((r: { ref: string }) => r.ref)).toEqual(['OT-2609-011'])
  })

  it('counts the leave left, and finds who is nearly out of it', async () => {
    const { rows, two_days_or_less } = await ask('leave_balances')
    const left = Object.fromEntries(rows.map((r: { name: string; left: number }) => [r.name, r.left]))
    expect(left['Ann Lee']).toBe(12)
    // 12 a year, 7 used before the portal, 3 since.
    expect(left['Dan Ng']).toBe(2)
    expect(two_days_or_less).toBe(1)
    expect((await ask('leave_balances', { show: 'low' })).rows.map((r: { name: string }) => r.name)).toEqual(['Dan Ng'])
    const dan = await ask('leave_balances', { person: 'Dan', leave_type: 'annual' })
    expect(dan.balances.map((b: { leave_type: string; left: number }) => [b.leave_type, b.left])).toEqual([['Annual leave', 2], ['Sick leave', 14]])
  })

  it('says what stops a month from closing, over the register it would freeze', async () => {
    const a = await ask('attendance_month_close', { month: '2026-10' })
    expect(a.state).toBe('Open')
    expect(a.days_to_decide.map((d: { name: string; day: string }) => `${d.name} ${d.day}`).sort()).toEqual(['Ben Tan 2026-10-12', 'Cat Wong 2026-10-12', 'Cat Wong 2026-10-13'])
    expect(a.rows).toHaveLength(4)
    expect(a.rows.find((r: { name: string }) => r.name === 'Cat Wong')).toMatchObject({ days_in: 0, absent: 2 })
  })

  it('reads the rules in words', async () => {
    const a = await ask('attendance_settings')
    expect(a.who_clocks).toEqual([{ applies_to: 'Everybody, unless a title or a person says otherwise', mode: 'Clocks in', from: '2026-10-12', schedule: 'Office 9–6', where: 'HQ', overtime: 'by wage' }])
    expect(a.holidays).toEqual([{ day: '2026-11-08', name: 'Deepavali', kind: 'compulsory', states: 'All' }])
    expect(a.policy).toMatchObject({ grace_minutes: 5, work_day_turns_at: '04:00' })
    expect(Object.keys(await ask('attendance_settings', { part: 'overtime' }))).toEqual(['overtime', 'open_in_portal'])
  })
})

describe('what never leaves the portal', () => {
  it('a person’s NRIC and account numbers — and their pay, to somebody who may not see salaries', async () => {
    const a = await ask('staff_member', { person: 'ann lee' })
    expect(a).toMatchObject({ name: 'Lee Ann', name_on_ic: 'LEE AH ANN', term_ends: '2026-10-30', days_left: 16, paid_into: ['Maybank'], login: 'No login' })
    expect(a.pay).toEqual({ basic: 4200, allowances: 300, non_statutory_allowance: 0 })
    expect(JSON.stringify(a)).not.toMatch(/514012345678|900101145555/)
    const without = await ask('staff_member', { person: 'HV-0142' }, reader({ sensitive: [] }))
    expect(without.pay).toMatch(/may not see salary/)
    expect(JSON.stringify(without)).not.toMatch(/4200|514012345678|900101145555/)
  })

  it('the guest link’s code', async () => {
    const a = await ask('guest_link')
    expect(a).toMatchObject({ on: true, request_manpower_open: false, hiring_requests_through_it: 2 })
    expect(JSON.stringify(a)).not.toContain(CODE)
  })

  it('the signature a memo was acknowledged with', async () => {
    // Two memos share the words: the whole title is the one meant, and a number in it is no day.
    const a = await ask('memos', { memo: 'house rules 2' })
    expect(a).toMatchObject({ how_it_stands: '1 of 2 acknowledged', acknowledged: [{ name: 'Ann Lee', department: 'Marketing', at: '2026-10-12 11:05' }], not_opened: [{ name: 'Ben Tan', department: 'Marketing' }] })
    expect(JSON.stringify(a)).not.toContain('SIGNEDBYHAND')
    await expect(ask('memos', { memo: 'rules' })).rejects.toThrow('more than one published memo: is it House rules 2 (Memo, 2026-10-12 10:00), House rules (Memo, 2026-10-02 10:00)?')
  })

  it('a candidate’s IC, whatever HR called the question', async () => {
    const a = await ask('hiring_request', { request: 'HR-203' })
    expect(a.candidates[0]).toMatchObject({ name: 'Daniel Lee', stage: 'Done appointment', files: ['Résumé: Daniel_Lee_CV.pdf'] })
    expect(a.candidates[0].answers.join()).toContain('Own transport: Yes')
    expect(JSON.stringify(a)).not.toMatch(/IC number|900101145555/)
  })
})

describe('Documentation', () => {
  it('finds a letter nobody acknowledged, and who has none', async () => {
    expect((await ask('letters', { show: 'not_acknowledged' })).rows).toEqual([expect.objectContaining({ ref: 'D-1', name: 'Ann Lee', state: 'Opened', opened_at: '2026-10-01 11:00' })])
    expect((await ask('letters', { show: 'missing' })).rows).toEqual([expect.objectContaining({ name: 'Ben Tan', missing: ['Offer letter'] })])
  })
})

describe('Hiring', () => {
  it('gives money and counts as numbers', async () => {
    const { figures, by_source } = await ask('hiring_insights', { all_time: true })
    expect(figures.map((f: { what: string; value: number }) => [f.what, f.value])).toEqual([['Open roles', 3], ['People hired', 5], ['Avg days to fill', 34], ['Hiring cost', 2050], ['Cost per hire', 410]])
    expect(by_source[0]).toEqual({ source: 'Jobstreet', hired: 2, cost: 830 })
  })
})

describe('on the server’s clock', () => {
  it('gives the office’s days: Vercel is still on the 13th when the office’s 14th begins', async () => {
    vi.setSystemTime(new Date('2026-10-13T16:30:00Z'))
    const asks: Array<[string, Record<string, unknown>?]> = [
      ['attendance_today'], ['attendance_records'], ['attendance_records', { person: 'ann' }], ['leave_and_requests', { show: 'all' }], ['leave_balances', { person: 'dan' }], ['attendance_month_close'], ['attendance_readiness'], ['attendance_settings'],
      ['staff'], ['staff_member', { person: 'ann' }], ['hiring_requests', { status: 'all' }], ['hiring_request', { request: 'HR-203' }], ['hiring_insights'], ['talent_bank'], ['letters'], ['memos'], ['memos', { memo: 'house rules 2' }], ['guest_link'],
    ]
    const all = () => Promise.all(asks.map(([name, args]) => ask(name, args)))
    const machinesDay = async () => new Date().getDate()
    expect([await inTimeZoneAsync('UTC', machinesDay), await inTimeZoneAsync('Asia/Kuala_Lumpur', machinesDay)]).toEqual([13, 14])
    expect(await inTimeZoneAsync('UTC', all)).toEqual(await inTimeZoneAsync('Asia/Kuala_Lumpur', all))
    expect((await inTimeZoneAsync('UTC', () => ask('staff_member', { person: 'ann' }))).days_left).toBe(16)
  })
})

describe('who has them', () => {
  const has = (user: User) => HR.filter(t => opensFor(t, { pages: null, user })).map(t => t.name)
  it('pay only for HR Costing’s readers (who land on HR’s Overview), the directory for Team · View, nothing for nobody', () => {
    expect(has(reader({ permissions: [] }))).toEqual([])
    expect(has(reader({ permissions: ['team_directory'] }))).toEqual(['staff', 'staff_member', 'org_chart'])
    expect(has(reader({ permissions: ['hr_costing'] }))).toEqual(['hr_overview', 'payroll_month', 'payslip', 'payroll_payments', 'hr_costing', 'billing_allocation'])
    expect(has(reader({ permissions: ['member_requests_manage'] }))).toEqual(['member_services', 'brand_weeks', 'claim_rates'])
  })
})
