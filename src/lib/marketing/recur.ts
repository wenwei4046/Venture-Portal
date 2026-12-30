// A recurring task's rule (mig 20261023234000 keeps it on the series as recur.rule): every day; every 1, 2 or 4 weeks on the
// weekdays picked; every month on a day of it — from a start, until a day, for so many runs, or with no end. Since New Task
// is one window (2026-12-27, mig 20261227030000) one repeats on the day it is first due: the rule then keeps `first` and
// `lead`, the working days its stages take — every day there is, where it says `anyDay` (2026-12-31) —, and each run opens that much before it is due. The days it opens a run on are
// the database's to reckon (mkt_recur_days). Pure.

import { addDays, addMonths, daysBetween, MONTH_SHORT, mondayOf, WEEKDAYS, weekdayOf, type MktRecur } from './board'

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

const lastOf = (d: string) => +addDays(addMonths(d, 1), -1).slice(8, 10)
/** The first day from `from` on that a rule falls on, as mkt_recur_days reckons them; '' once it has ended. */
export function nextOf(r: RecurRule, from: string): string {
  const week = mondayOf(r.start)
  for (let d = r.start > from ? r.start : from, n = 0; n < 400 && (r.endMode !== 'date' || d <= r.end); d = addDays(d, 1), n++) {
    const on = r.freq === 'daily' ? true
      : r.freq === 'weekly' ? r.days.includes(weekdayOf(d) + 1) && Math.floor(daysBetween(week, d) / 7) % r.every === 0
      : +d.slice(8, 10) === (r.mday === 'last' ? lastOf(d) : Math.min(+r.mday, lastOf(d)))
    if (on) return d
  }
  return ''
}
/** The days a rule's runs are due, the first `n` of them (mkt_run_due); none where it keeps only the days they open on. */
function runsDue(r: RecurRule, n: number): string[] {
  if (!r.first) return []
  const from = { ...r, start: r.first }
  const out: string[] = []
  for (let d = nextOf(from, r.first); d && out.length < n; d = nextOf(from, addDays(d, 1))) out.push(d)
  return out
}
/** The runs of a series: the day each opens and the day it is due — '' where its rule, one kept from before, does not say. */
export function runsOf({ runs, rule }: MktRecur): { opens: string; due: string }[] {
  const r = ruleFromRow(rule)
  const due = r ? runsDue(r, runs.length) : []
  return runs.map((opens, i) => ({ opens, due: due[i] ?? '' }))
}
/** The day each run of a series is due; where its rule does not say so, the day it opens. */
export const runDays = (r: MktRecur): string[] => runsOf(r).map(x => x.due || x.opens)
/** The next run to open, as a list by the due day takes it: the day it is due. `made`: those by number that opened already — one finished on
 * the day it opened is over. */
export function nextDue(r: MktRecur, today: string, made: ReadonlySet<number> = new Set()): string | null {
  const next = runsOf(r).find((x, i) => x.opens >= today && !made.has(i + 1))
  return next ? next.due || next.opens : null
}
/** A rule kept from before, and how it ends: "Every week on Monday until 31 Jan 2027" · "Every month on the 15th · 12 times". */
export const ruleName = (r: RecurRule) => `${ruleText(r)}${r.endMode === 'date' ? ` until ${fullDay(r.end)}` : r.endMode === 'count' ? ` · ${r.count} times` : ''}`

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`
/** "Every week on Monday, Wednesday" · "Every 2 weeks on Friday" · "Every day" · "Every working day" · "Every month on the 15th". */
export function ruleText(rule: RecurRule): string {
  if (rule.freq === 'daily') return 'Every day'
  if (WORKDAYS(rule)) return 'Every working day'
  if (rule.freq === 'monthly') return `Every month on the ${rule.mday === 'last' ? 'last day' : nth(+rule.mday)}`
  const names = [...rule.days].sort((a, b) => a - b).map(d => DAY_NAMES[d - 1]).filter(Boolean).join(', ')
  return `Every ${rule.every > 1 ? `${rule.every} weeks` : 'week'} on ${names || '—'}`
}

/** The rule, and what its days are (the user, 27 Dec 2026, of a series that said Monday over a list of Fridays: "Opens 和 due 都写"): those a
 * run is due — it opens the working days its stages take before —, or, in one kept from before, those a run opens on. */
export const ruleSays = (r: RecurRule) => `${r.first ? 'Due' : 'Opens'} ${ruleText(r).replace(/^E/, 'e')}`

/** "2 Nov 2026" */
export const fullDay = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${+d.slice(8, 10)} ${MONTH_SHORT[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '—')

/** "2 Nov 2026 → 31 Jan 2027" · "from 2 Nov 2026 · 12 runs" · "from 2 Nov 2026 · no end date": from the first of the days its rule names. */
export function periodText(rule: RecurRule): string {
  const from = fullDay(rule.first ?? rule.start)
  if (rule.endMode === 'date') return `${from} → ${fullDay(rule.end)}`
  if (rule.endMode === 'count') return `from ${from} · ${rule.count} runs`
  return `from ${from} · no end date`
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
