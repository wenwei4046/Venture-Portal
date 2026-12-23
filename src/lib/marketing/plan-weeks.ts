// The Calendar's To-do, Board and Workload (2026-12-24 — InHub's three other views, "一模一样", on the portal's dates):
// a month as InHub's weeks (W1 … W5, each Monday to Sunday, a week the month's its Monday is in), the dates of a week
// under the kind of work they are — InHub's five stages, read from the names the portal's stages have — and the working
// days each week takes, by kind and by person. A stage's days are its SLA's, counted back from its due day, each on the
// week it falls in: a ten-day stage is two weeks' work, never one week's ten. Pure.

import { addDays, mondayOf, MONTH_SHORT, type MktBoard } from './board'
import { monthOf, addMonths, type CalEvent, type CalView } from './calendar'
import { hueOf, projectOf, signOfStage, stageName, stageOf, type CardSign } from './calendar-cards'
import { isWorkDay } from './flow'

export type PlanView = 'todo' | 'board' | 'workload'
export const isPlanView = (v: unknown): v is PlanView => v === 'todo' || v === 'board' || v === 'workload'
export type AnyView = CalView | PlanView

export type WorkKind = 'pre' | 'shoot' | 'edit' | 'design' | 'approve' | 'post' | 'other' | 'meet'
export interface Kind { key: WorkKind; name: string; sign: CardSign; always: boolean }
/** InHub's five always have their column; the rest have one when something is in it. */
export const KINDS: readonly Kind[] = [
  { key: 'pre', name: 'Pre-production', sign: 'note', always: true },
  { key: 'shoot', name: 'Shooting', sign: 'camera', always: true },
  { key: 'edit', name: 'Editing', sign: 'scissors', always: true },
  { key: 'design', name: 'Designing', sign: 'picture', always: true },
  { key: 'approve', name: 'Approval', sign: 'flag', always: false },
  { key: 'post', name: 'Posting', sign: 'upload', always: true },
  { key: 'other', name: 'Other', sign: 'list', always: false },
  { key: 'meet', name: 'Meetings & ads', sign: 'calendar', always: false },
]
const BY_SIGN: Partial<Record<CardSign, WorkKind>> = { note: 'pre', camera: 'shoot', scissors: 'edit', video: 'edit', picture: 'design', flag: 'approve', upload: 'post' }

/** What kind of work a date is. */
export function kindOf(e: Pick<CalEvent, 'kind' | 'icon' | 'line2'>): WorkKind {
  const hue = hueOf(e)
  if (hue === 'post') return 'post'
  if (hue === 'shoot') return 'shoot'
  if (hue !== 'stage') return 'meet'
  return BY_SIGN[signOfStage(stageName(e).replace(/^Run \d+ opens · /, ''))] ?? 'other'
}

export interface PlanWeek {
  monday: string
  sunday: string
  /** 1–5: which of its month's Mondays. */
  n: number
  /** The month it is in: its first day. */
  month: string
}

/** A month's weeks: those whose Monday is in it. */
export function weeksOf(month: string): PlanWeek[] {
  const first = monthOf(month)
  const next = addMonths(first, 1)
  let mon = mondayOf(first)
  if (mon < first) mon = addDays(mon, 7)
  const out: PlanWeek[] = []
  for (; mon < next; mon = addDays(mon, 7)) out.push({ monday: mon, sunday: addDays(mon, 6), n: out.length + 1, month: first })
  return out
}

/** The month a day opens the weeks on: today's is its week's (1 Dec 2026, a Tuesday, is still November's W5). */
export const planMonth = (day: string, today: string) => monthOf(day === today ? mondayOf(day) : day)

/** The Board's rows: the last two weeks of the month before, the month, the first two of the one after. */
export function boardWeeks(month: string): { group: 'last' | 'this' | 'next'; week: PlanWeek }[] {
  return [
    ...weeksOf(addMonths(month, -1)).slice(-2).map(week => ({ group: 'last' as const, week })),
    ...weeksOf(month).map(week => ({ group: 'this' as const, week })),
    ...weeksOf(addMonths(month, 1)).slice(0, 2).map(week => ({ group: 'next' as const, week })),
  ]
}

const short = (d: string) => `${+d.slice(8, 10)} ${MONTH_SHORT[+d.slice(5, 7) - 1]}`
/** "7 to 13 Dec", "28 Dec to 3 Jan". */
export const weekRange = (w: PlanWeek) => (w.monday.slice(0, 7) === w.sunday.slice(0, 7) ? `${+w.monday.slice(8, 10)} to ${short(w.sunday)}` : `${short(w.monday)} to ${short(w.sunday)}`)

export const inWeek = (e: Pick<CalEvent, 'day'>, w: PlanWeek) => e.day >= w.monday && e.day <= w.sunday

/** Each stage's working days, by its date's id: what a week's work is reckoned from. */
export function stageDays(board: MktBoard): Record<string, number> {
  return Object.fromEntries(board.stages.filter(s => s.dueOn).map(s => [`s:${s.project}:${s.idx}`, Math.max(1, s.sla)]))
}

/** A kind's dates in a week: what is still to do first, by day. */
export function byKind(events: readonly CalEvent[]): { kind: Kind; events: CalEvent[] }[] {
  const at = new Map<WorkKind, CalEvent[]>()
  for (const e of events) {
    const k = kindOf(e)
    at.set(k, [...(at.get(k) ?? []), e])
  }
  return KINDS.flatMap(kind => {
    const l = at.get(kind.key)
    return l ? [{ kind, events: l.sort((a, b) => Number(a.tone === 'done') - Number(b.tone === 'done') || a.day.localeCompare(b.day) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)) }] : []
  })
}

/** The days its cards are planned to take: a stage's; a post, a shoot day, a meeting has none. */
export const daysOf = (events: readonly CalEvent[], days: Record<string, number>) => events.reduce((n, e) => n + (days[e.id] ?? 0), 0)

/** Working days one person has in a week. */
export const WEEK_DAYS = 5

export interface Work { kind: WorkKind; who: string | null; monday: string; days: number; id: string }

/** Every stage's days on the weeks they fall in: back from its due day, Monday to Friday. */
export function workOf(events: readonly CalEvent[], days: Record<string, number>): Work[] {
  const out: Work[] = []
  for (const e of events) {
    let left = days[e.id] ?? 0
    if (!left || stageOf(e) === null || !projectOf(e)) continue
    const at = new Map<string, number>()
    for (let d = e.day; left > 0; d = addDays(d, -1)) {
      if (!isWorkDay(d)) continue
      const m = mondayOf(d)
      at.set(m, (at.get(m) ?? 0) + 1)
      left--
    }
    for (const [monday, n] of at) out.push({ kind: kindOf(e), who: e.people[0] ?? null, monday, days: n, id: e.id })
  }
  return out
}

export interface Cell { days: number; tasks: number }
export interface LoadRow { key: string; name: string; cells: Cell[]; total: Cell; share: number }
export interface Workload {
  weeks: PlanWeek[]
  /** Who has work in the month. */
  people: number
  /** The days they have between them, a week and the month. */
  cap: number
  room: number
  total: number
  byWeek: Cell[]
  kinds: (LoadRow & { kind: Kind })[]
  persons: LoadRow[]
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

/** A month's work by kind and by person. Work nobody has yet is a row of its own, and adds nobody's days. */
export function workloadOf(month: string, work: readonly Work[], nameOf: (id: string) => string): Workload {
  const weeks = weeksOf(month)
  const mine = work.filter(w => w.monday >= weeks[0].monday && w.monday <= weeks[weeks.length - 1].monday)
  const cell = (l: readonly Work[]): Cell => ({ days: l.reduce((n, w) => n + w.days, 0), tasks: new Set(l.map(w => w.id)).size })
  const total = cell(mine).days
  const row = (key: string, name: string, l: readonly Work[]): LoadRow => ({
    key, name, cells: weeks.map(x => cell(l.filter(w => w.monday === x.monday))), total: cell(l), share: pct(cell(l).days, total),
  })
  const ids = [...new Set(mine.flatMap(w => (w.who ? [w.who] : [])))]
  const persons = ids.map(id => row(id, nameOf(id), mine.filter(w => w.who === id))).sort((a, b) => b.total.days - a.total.days || a.name.localeCompare(b.name))
  const nobody = mine.filter(w => !w.who)
  const cap = Math.max(1, ids.length) * WEEK_DAYS
  return {
    weeks, people: ids.length, cap, room: cap * weeks.length, total,
    byWeek: weeks.map(x => cell(mine.filter(w => w.monday === x.monday))),
    kinds: KINDS.filter(k => k.key !== 'meet').map(kind => ({ kind, ...row(kind.key, kind.name, mine.filter(w => w.kind === kind.key)) }))
      .filter(r => r.kind.always || r.total.days > 0),
    persons: nobody.length ? [...persons, row('', 'Not assigned', nobody)] : persons,
  }
}
