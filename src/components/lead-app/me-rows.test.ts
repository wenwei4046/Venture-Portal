import { describe, expect, it } from 'vitest'
import { secOf } from '@/lib/me/format'
import { todayCard } from '@/lib/me/today'
import { meRows, shortRange, todayWords } from './me-rows'
import { meSample } from './me-sample'

describe("Profile's Me rows (LeadPhone.dc.html › profGroups › Me)", () => {
  const { today, data, payslips } = meSample()
  const card = todayCard(today, secOf('09:05'), '2026-11-27')!

  it("the handoff's four with their live lines — then More, Me's own hub", () => {
    const rows = meRows({ card, data, prev: null, payslips, waiting: 0, upline: false })
    expect(rows.map(r => [r.key, r.label, r.sub, r.n ?? ''])).toEqual([
      ['att', 'Attendance', 'Not in yet today · 1 day to fix', '1'],
      ['leave', 'Leave', 'Annual 9.5 days left · next 3–4 Dec', ''],
      ['pay', 'Payslip', 'October 2026 is ready', ''],
      ['req', 'Submit request', 'Overtime, correction, manpower', '1'],
      ['hub', 'More', 'Profile, hierarchy, documents', ''],
    ])
  })

  it("today's words follow the card: in, done, or the card's own line on a day with nothing to punch", () => {
    const at = (t: typeof today, s: string) => todayWords(todayCard(t, secOf(s), '2026-11-27')!)
    expect(at({ ...today, punches: [{ dir: 'in', time: '08:57', inside: true, source: 'app' }] }, '10:00')).toBe('In since 08:57')
    expect(at({ ...today, punches: [{ dir: 'in', time: '08:57', inside: true, source: 'app' }, { dir: 'out', time: '18:03', inside: true, source: 'app' }] }, '18:10')).toBe('Today 08:57 – 18:03')
    expect(at(today, '09:20')).toBe('Not in yet today')
    expect(at({ ...today, onLeave: 'AL', onLeaveName: 'Annual leave' }, '10:00')).toBe('Annual leave · today')
    expect(at({ ...today, mode: 'no_clock' }, '10:00')).toBe('09:00–18:00 · no punch needed')
  })

  it('before Me is read the rows stand with what is known', () => {
    const rows = meRows({ card, data: null, prev: null, payslips: null, waiting: 0, upline: false })
    expect(rows.map(r => r.sub)).toEqual(['Not in yet today', '', '', 'Overtime, correction, manpower', 'Profile, hierarchy, documents'])
    expect(meRows({ card, data, prev: null, payslips: [], waiting: 0, upline: false })[2].sub).toBe('No payslip yet')
  })

  it("an upline's More counts what waits on them", () => {
    expect(meRows({ card, data, prev: null, payslips, waiting: 3, upline: true })[4]).toEqual({ key: 'hub', label: 'More', sub: 'Profile, hierarchy, documents, my team', n: '3' })
  })

  it('a leave in short: one day, days in a month, across two months', () => {
    expect([shortRange('2026-12-03', '2026-12-03'), shortRange('2026-12-03', '2026-12-04'), shortRange('2026-11-30', '2026-12-02'), shortRange('2026-12-03', null)])
      .toEqual(['3 Dec', '3–4 Dec', '30 Nov – 2 Dec', '3 Dec'])
  })
})
