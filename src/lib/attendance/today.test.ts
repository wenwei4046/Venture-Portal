import { describe, expect, it } from 'vitest'
import type { Ctx } from './engine'
import { todayLanes } from './today'
import type { AttAssignment, AttConfig, AttMonth, AttPerson } from './types'

const TODAY = '2026-10-14'
const person = (id: string, over: Partial<AttPerson> = {}): AttPerson => ({
  id, name: id, code: null, titleId: 't-exec', title: 'Executive', level: 3, levelName: null, departmentId: 'd1', department: 'Marketing',
  hireDate: '2020-03-15', hasLogin: true, uplineId: null, upline: null, uplineHasLogin: null, templateId: null, ...over,
})
const asg = (over: Partial<AttAssignment>): AttAssignment => ({
  id: `${over.level ?? 'company'}-${over.staffId ?? ''}`, level: 'company', titleId: null, staffId: null, label: 'Co', mode: 'clock', scheduleId: 's1', locationId: null,
  anywhere: false, ot: null, from: '2026-01-01', ...over,
})
const work = { type: 'work' as const, start: '09:00', end: '18:00', break: 60 }
const config: AttConfig = {
  today: TODAY, now: '09:41', canCreate: true, canEdit: true, canApprove: true, me: 'HR',
  people: [person('Ann'), person('Ben', { departmentId: 'd2', department: 'Finance' }), person('Cat'), person('Dan'), person('Eve'), person('Fay')],
  titles: [], levels: [], departments: [],
  schedules: [{ id: 's1', name: 'Office 9–6', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => ({ day, ...work })) }],
  locations: [], holidays: [],
  // Eve and Fay keep fixed hours: no clock-in.
  assignments: [asg({}), asg({ level: 'person', staffId: 'Eve', mode: 'no_clock' }), asg({ level: 'person', staffId: 'Fay', mode: 'no_clock' })],
  leaveTypes: [{ id: 'al', code: 'AL', name: 'Annual leave', groups: [], rules: '', route: 'upline_only', counts: 'working', accrues: true, unpaid: false, drawsFrom: null }],
  otRates: [], routes: [],
  policies: [{ id: 'p', from: '2026-01-01', fenceMode: 'flag', photoRequired: true, earliestInMin: 120, cutover: '04:00', graceMin: 5, correctionsPerMonth: 3, otWarnH: 80, otFlagH: 104, otBase: 'basic', photoKeepDays: 90, otWageCap: 4000 }],
}
const punch = (staffId: string, time: string) => ({
  id: `${staffId}-${time}`, staffId, day: TODAY, dir: 'in' as const, time, source: 'app' as const, locationId: null, distance: null, inside: null, accuracy: null, device: '', photo: false, reason: '', invalid: false, invalidReason: '',
})
const leave = (staffId: string, from: string, to: string) => ({ id: staffId, ref: staffId, staffId, code: 'AL', from, to, status: 'approved' as const })
const month: AttMonth = {
  month: '2026-10-01', punches: [punch('Ann', '08:55'), punch('Ben', '09:20')], marks: [], overrides: [],
  leave: [leave('Dan', '2026-10-13', '2026-10-15'), leave('Fay', TODAY, TODAY)], decisions: [], close: null,
}
const ctx: Ctx = { config, month, today: TODAY, now: '09:41' }
const namesIn = (lanes: ReturnType<typeof todayLanes>['lanes']) => Object.fromEntries(lanes.map(l => [l.key, l.rows.map(r => r.p.name)]))

describe('Attendance › Today: the four lanes', () => {
  it('puts everybody who clocks in one lane, and a fixed-hours person only on the day they are on leave', () => {
    const { total, lanes, status } = todayLanes(ctx)
    expect(namesIn(lanes)).toEqual({ in: ['Ann'], late: ['Ben'], not_in: ['Cat'], leave: ['Dan', 'Fay'] })
    expect(total).toBe(5)
    expect(status).toBe('Wed 14 Oct · as of 09:41 · Office 9–6, 5 min grace')
  })

  it('says when each came in, how late, when they start, and how long they are away', () => {
    const { lanes } = todayLanes(ctx)
    const row = (key: string, i = 0) => { const r = lanes.find(l => l.key === key)!.rows[i]; return [r.right, r.sub] }
    expect(row('in')).toEqual(['08:55', '—'])
    expect(row('late')).toEqual(['09:20', '20 min after 09:00 · Executive'])
    expect(row('not_in')).toEqual(['—', 'Executive · starts 09:00'])
    expect(row('leave')).toEqual(['AL', 'Annual leave · 13–15 Oct'])
    expect(row('leave', 1)).toEqual(['AL', 'Annual leave · 14 Oct'])
    expect(lanes.map(l => l.note)).toEqual(['On time, by 09:05', 'In after 09:05', 'No punch, no leave', 'Approved'])
  })

  it('counts only the people the page leaves on the screen', () => {
    const { total, lanes } = todayLanes(ctx, p => p.department === 'Finance')
    expect(total).toBe(1)
    expect(namesIn(lanes)).toEqual({ in: [], late: ['Ben'], not_in: [], leave: [] })
  })
})
