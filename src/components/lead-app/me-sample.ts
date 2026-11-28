import type { AttLeaveType, AttPunch, AttRequest, AttStep } from '@/lib/attendance/types'
import type { MeData, MePayslip, MeToday } from '@/lib/me/types'

/**
 * Me as LeadPhone.dc.html's sample has it (meVals, lines 483–536): Kai Yee in Customer Service, office 9–6 Monday to
 * Friday at HQ (Jalan Puchong, a 150 m fence); November 2026 — late on the 5th and 19th, annual leave on the 13th, no OUT
 * on Thursday 26th; today Friday 27 November, not in yet at 08:58. Annual 16 a year, 4.5 taken, 2 waiting (3–4 Dec);
 * payslips June to October. For the tests and the local preview — never production data.
 */

const KAI = {
  id: 'kai', name: 'Kai Yee', code: 'HV-0218', titleId: 't-cs', title: 'Customer Service', level: 3, levelName: 'Executive', departmentId: 'cs',
  department: 'Customer Service', hireDate: '2024-02-05', hasLogin: true, uplineId: 'dl', upline: 'Daniel Lee', uplineHasLogin: true, templateId: null,
}
const work = { type: 'work' as const, start: '09:00', end: '18:00', break: 60 }
const pad = (n: number) => String(n).padStart(2, '0')
const nov = (d: number) => `2026-11-${pad(d)}`

function punch(day: string, dir: 'in' | 'out', time: string, source: AttPunch['source'] = 'app'): AttPunch {
  return { id: `${day}-${dir}`, staffId: 'kai', day, dir, time, source, locationId: 'hq', distance: 38, inside: true, accuracy: 8, device: '', photo: source === 'app', reason: '', invalid: false, invalidReason: '' }
}

/** The month's punches, day by day as the prototype's calendar draws them. */
function punches(): AttPunch[] {
  const out: AttPunch[] = []
  for (let d = 2; d <= 26; d++) {
    const dow = new Date(Date.UTC(2026, 10, d)).getUTCDay()
    if (dow === 0 || dow === 6 || d === 13) continue
    if (d === 5 || d === 19) { out.push(punch(nov(d), 'in', '09:12'), punch(nov(d), 'out', '18:04')); continue }
    if (d === 26) { out.push(punch(nov(d), 'in', '08:58')); continue }
    out.push(punch(nov(d), 'in', `08:5${d % 9}`))
    // 10 Nov: the overtime approved — two hours past the end; 18 Nov: the OUT a correction put in.
    out.push(d === 10 ? punch(nov(d), 'out', '20:05') : d === 18 ? punch(nov(d), 'out', '18:05', 'hr') : punch(nov(d), 'out', `18:0${d % 7}`))
  }
  return out
}

const step = (over: Partial<AttStep>): AttStep => ({
  id: 's', seq: 1, role: 'upline', approverId: 'dl', approver: 'Daniel Lee', state: 'approved', decidedBy: 'Daniel Lee', onBehalf: false, note: '',
  arrivedAt: '2026-11-02T02:00:00Z', decidedAt: '2026-11-02T04:00:00Z', ...over,
})
const req = (over: Partial<AttRequest>): AttRequest => ({
  id: 'r', ref: 'LV-2611-001', staffId: 'kai', who: 'Kai Yee', kind: 'leave', leaveCode: null, from: null, to: null, days: null, hours: null, detail: {}, reason: '',
  attachment: null, hasAttachment: false, route: 'upline_only', status: 'approved', onBehalf: false, by: 'Kai Yee', sentAt: '2026-11-02T02:00:00Z', decidedAt: '2026-11-02T04:00:00Z',
  steps: [step({})], events: [], ...over,
})

const LEAVE: AttLeaveType[] = [
  { id: 'al', code: 'AL', name: 'Annual leave', groups: [{ titles: ['all'], levels: ['all'], base: 16, steps: [] }], rules: '', route: 'upline_only', counts: 'working', accrues: false, unpaid: false, drawsFrom: null },
  { id: 'mc', code: 'MC', name: 'Medical leave', groups: [{ titles: ['all'], levels: ['all'], base: 14, steps: [] }], rules: 'A medical certificate for each day', route: 'hr_only', counts: 'working', accrues: false, unpaid: false, drawsFrom: null },
  { id: 'el', code: 'EL', name: 'Emergency leave', groups: [], rules: '', route: 'upline_only', counts: 'working', accrues: false, unpaid: false, drawsFrom: 'AL' },
  { id: 'ul', code: 'UL', name: 'Unpaid leave', groups: [], rules: '', route: 'upline_then_hr', counts: 'working', accrues: false, unpaid: true, drawsFrom: null },
]

const leaveSpan = (id: string, code: string, from: string, to: string, days: number, status: 'pending' | 'approved') => ({
  id, ref: `LV-${id}`, staffId: 'kai', code, from, to, days, status, onBehalf: false, by: 'Kai Yee', reason: '', sentAt: '2026-11-02T02:00:00Z',
  decidedAt: status === 'approved' ? '2026-11-02T04:00:00Z' : null,
  steps: [{ role: 'upline' as const, approver: 'Daniel Lee', state: status === 'approved' ? 'approved' as const : 'waiting' as const, decidedBy: status === 'approved' ? 'Daniel Lee' : null, onBehalf: false, decidedAt: null, arrivedAt: '2026-11-02T02:00:00Z' }],
})

export function meSample(): { today: MeToday; data: MeData; payslips: MePayslip[] } {
  const data: MeData = {
    today: '2026-11-27', workDay: '2026-11-27', now: '08:58:00', me: KAI, reports: 0,
    schedules: [{ id: 's1', name: 'Office 9–6', days: [
      { day: 'Mon', ...work }, { day: 'Tue', ...work }, { day: 'Wed', ...work }, { day: 'Thu', ...work }, { day: 'Fri', ...work },
      { day: 'Sat', type: 'off' }, { day: 'Sun', type: 'rest' }] }],
    locations: [{ id: 'hq', name: 'HQ', address: '12, Jalan Puchong, 47100 Puchong', state: 'Selangor', radius: 150, lat: 3.05, lng: 101.62 }],
    holidays: [],
    assignments: [{ id: 'a', level: 'company', titleId: null, staffId: null, label: 'Everyone', mode: 'clock', scheduleId: 's1', locationId: 'hq', anywhere: false, ot: 'by_wage', from: '2026-01-01' }],
    leaveTypes: LEAVE,
    otRates: [{ dayType: 'work', multiplier: 1.5, minimum: 1.5 }, { dayType: 'off', multiplier: 1.5, minimum: 1.5 }, { dayType: 'rest', multiplier: 2, minimum: 2 }, { dayType: 'ph', multiplier: 3, minimum: 3 }],
    policies: [{ id: 'p', from: '2026-01-01', fenceMode: 'flag', photoRequired: true, earliestInMin: 120, cutover: '04:00', graceMin: 5, correctionsPerMonth: 3, otWarnH: 80, otFlagH: 104, otBase: 'basic', photoKeepDays: 90, otWageCap: 4000 }],
    routes: [],
    month: { month: '2026-11-01', punches: punches(), marks: [], overrides: [], leave: [leaveSpan('2611-007', 'AL', nov(13), nov(13), 1, 'approved')], decisions: [], close: null },
    requests: [
      req({ id: 'lv-dec', ref: 'LV-2611-014', kind: 'leave', leaveCode: 'AL', from: '2026-12-03', to: '2026-12-04', days: 2, status: 'pending', decidedAt: null, sentAt: '2026-11-24T02:00:00Z', steps: [step({ state: 'waiting', decidedBy: null, decidedAt: null })] }),
      req({ id: 'cr-18', ref: 'CR-2611-022', kind: 'correction', from: nov(18), to: nov(18), detail: { punch: 'out', at: '18:05' }, reason: 'Phone battery died' }),
      req({ id: 'ot-10', ref: 'OT-2611-009', kind: 'ot', from: nov(10), to: nov(10), hours: 2, reason: 'Raya sofa promo replies' }),
      req({ id: 'mp-07', ref: 'MP-2611-003', kind: 'manpower', from: nov(7), to: nov(8), detail: { for: 'Mid Valley Home Fair', role: 'Promoter', count: 2 }, status: 'rejected' }),
      req({ id: 'lv-13', ref: 'LV-2611-007', kind: 'leave', leaveCode: 'AL', from: nov(13), to: nov(13), days: 1 }),
    ],
    ledger: {
      year: 2026, entries: [], marks: [],
      leave: [
        leaveSpan('2603-002', 'AL', '2026-03-23', '2026-03-25', 2.5, 'approved'),
        leaveSpan('2607-011', 'AL', '2026-07-17', '2026-07-17', 1, 'approved'),
        leaveSpan('2611-007', 'AL', nov(13), nov(13), 1, 'approved'),
        leaveSpan('2611-014', 'AL', '2026-12-03', '2026-12-04', 2, 'pending'),
        leaveSpan('2606-004', 'MC', '2026-06-08', '2026-06-09', 2, 'approved'),
      ],
    },
    correctionsUsed: 1, noticeRead: true, fairs: [],
  }
  const today: MeToday = {
    me: true, name: 'Kai Yee', workDay: '2026-11-27', now: '08:58:00', mode: 'clock', day: { day: 'Fri', ...work }, dayType: 'work', holiday: null,
    grace: 5, onLeave: null, onLeaveName: null, punches: [], noticeRead: true,
  }
  const slip = (month: string, paidOn: string, net: number): MePayslip => ({
    month, status: 'paid', paidOn, bank: 'Maybank', accountLast4: '3376', basic: 3200, statutoryAllowance: 300, nonStatutoryAllowance: 200, otHours: 0, otAmount: 0,
    commission: 0, unpaidLeaveDays: 0, deduction: 0, epf: 385, socso: 17.25, eis: 6.9, pcb: 0, withholding: 0, skbbk: 0, payLineEarnings: 0, payLineDeductions: 0,
    gross: 3700, net, attendance: null,
  })
  const payslips = [
    slip('2026-10-01', '2026-10-30', 3412.6), slip('2026-09-01', '2026-09-30', 3385.1), slip('2026-08-01', '2026-08-31', 3412.6),
    slip('2026-07-01', '2026-07-31', 3560.25), slip('2026-06-01', '2026-06-30', 3412.6),
  ]
  return { today, data, payslips }
}
