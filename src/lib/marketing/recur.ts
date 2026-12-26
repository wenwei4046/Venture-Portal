// A recurring task's rule (mig 20261023234000 keeps it on the series as recur.rule): every day; every 1, 2 or 4 weeks on the
// weekdays picked; every month on a day of it — from a start, until a day, for so many runs, or with no end. Since New Task
// is one window (2026-12-27, mig 20261227030000) one repeats on the day it is first due: the rule then keeps `first` and
// `lead`, the working days its stages take, and each run opens that much before it is due. The days it opens a run on are
// reckoned here exactly as the database's mkt_recur_days reckons them for the runs it makes. Pure.

import { addDays, daysBetween, longDay, MONTH_SHORT, mondayOf, WEEKDAYS, weekdayOf } from './board'
import { backWorkDays } from './flow'

export type RecurFreq = 'daily' | 'weekly' | 'monthly'
export type RecurEnd = 'date' | 'count' | 'never'
/** A day of the month — in a shorter one its last — or always the last. */
export type MonthDay = `${number}` | 'last'

export interface RecurRule {
  freq: RecurFreq
  /** Weekly: 1 = Monday … 7 = Sunday. */
  days: number[]
  /** Weekly: every 1, 2 or 4 weeks, counted from the start's week. */
  every: 1 | 2 | 4
  mday: MonthDay
  start: string
  endMode: RecurEnd
  end: string
  count: number
  /** The day it is first due, the one it repeats on; and how long its stages take. */
  first?: string
  lead?: number
}

/** How often New Task repeats a task (note 08). */
export type Every = 'day' | 'week' | 'two' | 'month'
export const EVERY: readonly { v: Every; name: string }[] = [
  { v: 'day', name: 'Every working day' }, { v: 'week', name: 'Every week' }, { v: 'two', name: 'Every 2 weeks' }, { v: 'month', name: 'Every month' },
]
/** What the day it is first due makes of each: "Fri" · "Day 25". */
export const everyNote = (v: Every, first: string) => (v === 'week' || v === 'two' ? WEEKDAYS[weekdayOf(first)] : v === 'month' ? `Day ${+first.slice(8, 10)}` : undefined)
/** The rule of a task that repeats on the day it is first due, with no end. */
export function everyRule(v: Every, first: string, today: string): RecurRule {
  const weekday = weekdayOf(first) + 1
  return {
    freq: v === 'month' ? 'monthly' : 'weekly', days: v === 'day' ? [1, 2, 3, 4, 5] : [weekday], every: v === 'two' ? 2 : 1, mday: v === 'month' ? `${+first.slice(8, 10)}` : '1',
    start: today, endMode: 'never', end: '', count: 0, first,
  }
}
/** …read back from a rule kept before; null for one New Task does not make. */
export function everyOf(r: RecurRule): Every | null {
  if (r.freq === 'monthly') return 'month'
  if (r.freq === 'daily' || WORKDAYS(r)) return 'day'
  return r.days.length === 1 && r.every !== 4 ? (r.every === 2 ? 'two' : 'week') : null
}
const WORKDAYS = (r: Pick<RecurRule, 'freq' | 'days' | 'every'>) => r.freq === 'weekly' && r.every === 1 && [...r.days].sort().join() === '1,2,3,4,5'

export const FREQS: readonly { key: RecurFreq; label: string }[] = [
  { key: 'daily', label: 'Day' },
  { key: 'weekly', label: 'Week' },
  { key: 'monthly', label: 'Month' },
]
export const INTERVALS: readonly { key: 1 | 2 | 4; label: string }[] = [
  { key: 1, label: 'Every week' },
  { key: 2, label: 'Every 2 weeks' },
  { key: 4, label: 'Every 4 weeks' },
]
export const MONTH_DAYS: readonly { key: MonthDay; label: string }[] = [
  { key: '1', label: '1st' },
  { key: '15', label: '15th' },
  { key: 'last', label: 'Last day' },
]
export const ENDS: readonly { key: RecurEnd; label: string }[] = [
  { key: 'date', label: 'On a date' },
  { key: 'count', label: 'After' },
  { key: 'never', label: 'No end date' },
]
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The day after a month ends, less one: the last day of `d`'s month. */
const lastOfMonth = (d: string) => {
  const y = +d.slice(0, 4)
  const m = +d.slice(5, 7)
  return new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10)
}

/** A new rule: every Monday, from today to the end of the third month on. */
export function defaultRule(today: string): RecurRule {
  const y = +today.slice(0, 4)
  const m = +today.slice(5, 7)
  const end = new Date(Date.UTC(y, m + 2, 0, 12)).toISOString().slice(0, 10)
  return { freq: 'weekly', days: [1], every: 1, mday: '1', start: today, endMode: 'date', end, count: 12 }
}

/** The days the rule opens a run on, from its start up to `until` (and its end), at most `cap`. */
export function recurDays(rule: RecurRule, until: string, cap = 999): string[] {
  const out: string[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rule.start)) return out
  if (rule.first) {
    const lead = rule.lead ?? 0
    return recurDays({ ...rule, start: rule.first, first: undefined }, addDays(until, 7 + 2 * lead), cap)
      .map(d => backWorkDays(d, lead)).map(d => (d < rule.start ? rule.start : d)).filter(d => d <= until)
  }
  const end = rule.endMode === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(rule.end) ? rule.end : null
  const most = Math.max(0, Math.min(cap, rule.endMode === 'count' ? Math.trunc(rule.count) || 0 : 999))
  const week0 = mondayOf(rule.start)
  for (let d = rule.start; out.length < most && d <= until && (!end || d <= end); d = addDays(d, 1)) {
    let hit = false
    if (rule.freq === 'daily') hit = true
    else if (rule.freq === 'weekly') hit = rule.days.includes(weekdayOf(d) + 1) && Math.floor(daysBetween(week0, d) / 7) % Math.max(1, rule.every) === 0
    else if (rule.freq === 'monthly') hit = rule.mday === 'last' ? d === lastOfMonth(d) : +d.slice(8, 10) === Math.min(+rule.mday, +lastOfMonth(d).slice(8, 10))
    if (hit) out.push(d)
  }
  return out
}

const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`
/** "Every week on Monday, Wednesday" · "Every 2 weeks on Friday" · "Every day" · "Every working day" · "Every month on the 15th". */
export function ruleText(rule: RecurRule): string {
  if (rule.freq === 'daily') return 'Every day'
  if (WORKDAYS(rule)) return 'Every working day'
  if (rule.freq === 'monthly') return `Every month on the ${rule.mday === 'last' ? 'last day' : nth(+rule.mday)}`
  const names = [...rule.days].sort((a, b) => a - b).map(d => DAY_NAMES[d - 1]).filter(Boolean).join(', ')
  return `Every ${rule.every > 1 ? `${rule.every} weeks` : 'week'} on ${names || '—'}`
}

/** "2 Nov 2026" */
export const fullDay = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${+d.slice(8, 10)} ${MONTH_SHORT[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '—')

/** "2 Nov 2026 → 31 Jan 2027" · "from 2 Nov 2026 · 12 runs" · "from 2 Nov 2026 · no end date". */
export function periodText(rule: RecurRule): string {
  if (rule.endMode === 'date') return `${fullDay(rule.start)} → ${fullDay(rule.end)}`
  if (rule.endMode === 'count') return `from ${fullDay(rule.start)} · ${rule.count} runs`
  return `from ${fullDay(rule.start)} · no end date`
}

/** What the Repeat block shows under the rule: how many runs, the first six, what comes after. */
export function recurPreview(rule: RecurRule): { ok: boolean; count: string; first: string[]; more: string | null } {
  const until = rule.endMode === 'never' ? addDays(rule.start, 400) : addDays(rule.start, 3650)
  const runs = recurDays(rule, until, rule.endMode === 'never' ? 8 : 999)
  if (runs.length === 0) return { ok: false, count: 'No runs in this period', first: [], more: null }
  const count = rule.endMode === 'never' ? 'Runs until you end it' : `${runs.length} run${runs.length > 1 ? 's' : ''}`
  const more = rule.endMode === 'never' ? '…' : runs.length > 6 ? `+${runs.length - 6} more · last ${longDay(runs[runs.length - 1])}` : null
  return { ok: true, count, first: runs.slice(0, 6).map(longDay), more }
}

/** The rule as mkt_task_create takes it. */
export function rulePayload(rule: RecurRule): Record<string, unknown> {
  const base: Record<string, unknown> = { freq: rule.freq, start: rule.start, endMode: rule.endMode }
  if (rule.freq === 'weekly') Object.assign(base, { days: [...rule.days].sort((a, b) => a - b), every: rule.every })
  if (rule.freq === 'monthly') base.mday = rule.mday
  if (rule.endMode === 'date') base.end = rule.end
  if (rule.endMode === 'count') base.count = Math.trunc(rule.count)
  if (rule.first) base.first = rule.first
  return base
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** A rule as the database keeps it (recur.rule) — null when it is not one. */
export function ruleFromRow(v: unknown): RecurRule | null {
  if (!isObj(v) || !['daily', 'weekly', 'monthly'].includes(String(v.freq)) || typeof v.start !== 'string') return null
  const every = Number(v.every)
  return {
    freq: v.freq as RecurFreq,
    days: Array.isArray(v.days) ? v.days.map(Number).filter(n => n >= 1 && n <= 7) : [],
    every: every === 2 || every === 4 ? every : 1,
    mday: v.mday === 'last' ? 'last' : /^([1-9]|[12]\d|3[01])$/.test(String(v.mday)) ? `${Number(v.mday)}` : '1',
    start: v.start.slice(0, 10),
    endMode: v.endMode === 'date' || v.endMode === 'count' ? v.endMode : 'never',
    end: typeof v.end === 'string' ? v.end.slice(0, 10) : '',
    count: Number.isFinite(Number(v.count)) ? Math.trunc(Number(v.count)) : 0,
    ...(typeof v.first === 'string' && v.first ? { first: v.first.slice(0, 10), lead: Number.isInteger(v.lead) ? (v.lead as number) : 0 } : {}),
  }
}
