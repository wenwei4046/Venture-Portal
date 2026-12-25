import { assignmentFor, dayInfo, fromMin, indexMonth, policyOn, scheduleDay, shortDay, toMin, type Ctx, type DayInfo, type MonthIndex } from './engine'
import type { AttPerson } from './types'

/**
 * Attendance › Today's four lanes — Clocked in, Late, Not in yet, On leave — of the people who clock today
 * (2026-12-25 — moved out of TodayView word for word, so the AI connector's tool says who is in exactly as the page
 * does). Pure.
 */

export type LaneKey = 'in' | 'late' | 'not_in' | 'leave'

export interface LaneRow {
  p: AttPerson
  /** The time they came in, their leave's code, or a dash. */
  right: string
  sub: string
}

export interface Lane {
  key: LaneKey
  label: string
  note: string
  rows: LaneRow[]
}

/** `keeps`: whom the page's search and department leave on the screen. */
export function todayLanes(ctx: Ctx, keeps: (p: AttPerson) => boolean = () => true, idx: MonthIndex = indexMonth(ctx.month)): { total: number; status: string; lanes: Lane[] } {
  const { config, month, today } = ctx
  const leaveCodes = new Set(config.leaveTypes.map(t => t.code))
  // The people who clock today — and the fixed-hours people (No clock-in) on the day they are on leave
  // (2026-10-15 — the user: "只在请假时显示").
  const tp = config.people
    .map(p => ({ p, mode: assignmentFor(p, today, config.assignments)?.mode }))
    .filter(x => (x.mode === 'clock' || x.mode === 'no_clock') && keeps(x.p))
    .map(x => ({ p: x.p, d: dayInfo(x.p, today, ctx, idx), fixed: x.mode === 'no_clock' }))
    .filter(x => !x.fixed || leaveCodes.has(x.d.code))

  // The company default's schedule names the day: "Office 9–6, 5 min grace".
  const company = config.assignments.filter(a => a.level === 'company' && a.from <= today).sort((a, b) => (a.from < b.from ? 1 : -1))[0]
  const companySchedule = company?.scheduleId ? config.schedules.find(s => s.id === company.scheduleId) ?? null : null
  const sd = scheduleDay(companySchedule, today)
  const grace = policyOn(today, config.policies)?.graceMin ?? 5
  const by = sd?.start ? fromMin(toMin(sd.start) + grace) : null
  const status = [shortDay(today), `as of ${config.now}`, companySchedule ? `${companySchedule.name}, ${grace} min grace` : null].filter(Boolean).join(' · ')

  const leaveName = (code: string) => config.leaveTypes.find(t => t.code === code)?.name ?? code
  const span = (p: AttPerson) => {
    const l = month.leave.find(x => x.staffId === p.id && x.status === 'approved' && x.from <= today && x.to >= today)
    if (!l) return ''
    const a = l.from.split('-').map(Number)
    const b = l.to.split('-').map(Number)
    const mon = shortDay(l.to).split(' ')[2]
    return l.from === l.to ? `${a[2]} ${mon}` : `${a[2]}–${b[2]} ${mon}`
  }
  const startOf = (d: DayInfo) => d.sday?.start ?? null

  return {
    total: tp.length,
    status,
    lanes: [
      {
        key: 'in',
        label: 'Clocked in',
        note: by ? `On time, by ${by}` : 'On time',
        rows: tp.filter(x => x.d.code === 'P' || x.d.code === 'I').map(x => ({ p: x.p, right: x.d.in ?? '—', sub: x.d.place ?? '—' })),
      },
      {
        key: 'late',
        label: 'Late',
        note: by ? `In after ${by}` : 'In late',
        rows: tp.filter(x => x.d.code === 'L').map(x => ({ p: x.p, right: x.d.in ?? '—', sub: [`${x.d.lateMin} min after ${startOf(x.d) ?? ''}`.trim(), x.p.title].filter(Boolean).join(' · ') })),
      },
      {
        key: 'not_in',
        label: 'Not in yet',
        note: 'No punch, no leave',
        rows: tp.filter(x => x.d.code === '·' || x.d.code === 'A').map(x => ({ p: x.p, right: '—', sub: [x.p.title, startOf(x.d) ? `starts ${startOf(x.d)}` : null].filter(Boolean).join(' · ') })),
      },
      {
        key: 'leave',
        label: 'On leave',
        note: 'Approved',
        rows: tp.filter(x => leaveCodes.has(x.d.code)).map(x => ({ p: x.p, right: x.d.code, sub: [leaveName(x.d.code), span(x.p)].filter(Boolean).join(' · ') })),
      },
    ],
  }
}
