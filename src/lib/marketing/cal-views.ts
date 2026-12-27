// How the Calendar lays its days out (Marketing View v2, 2026-12-27 — note 11; the prototype's `agenda`, `wall` and `coBoard`):
// Day by day, Full month and By company, of one person or everybody, one company or all — the same day holds the same work in
// each —, and which days each of them stands on. Pure.

import { addDays, addMonths, daysBetween, mondayOf, MONTH_NAMES, shortDay } from './board'
import { cardKey, type CalAt, type CalCamp, type CalJob, type CalNamed, type CalWork } from './cal-days'
import type { Movable } from './move'
import type { StandSign } from './stand'
import type { WorkRow } from './work-list'

/** What a line's row is asked for. */
export type CalRow = Pick<WorkRow, 'name' | 'co'>
type Rows = ReadonlyMap<string, CalRow>
/** Whose days: one person's, by their People id, or everybody's (null); one company's, by its code, or every one's (''). */
export interface CalWhose { who: string | null; co: string }

/** glass: somebody else has it first. */
export type CalSign = StandSign | 'glass' | 'note' | 'repeat'
/** One line on a day: a task by itself, once. */
export interface CalEntry {
  /** Its row: what it opens, is pointed at and right clicked by. */
  key: string
  /** Its stage's place among its task's, which a right click passes on; null for a date that is none. */
  step: number | null
  /** What falls on the day: a stage by its name, a date by its own. */
  says: string
  sign: CalSign
  at: CalAt
  /** Days past due. */
  late: number
  who: string | null
  /** The card one may take to another day: its stage, the day it is due and how early it may land. */
  card: CalCard | null
}
/** `due`: the day whoever has it is held to; `on`: the day it stands on, today for what is late. */
export interface CalCard { id: string; job: string; idx: number; due: string; on: string; move: Movable }
export type CalPlan = ReadonlyMap<string, readonly CalEntry[]>

const URGENT: Record<CalAt, number> = { late: 0, turn: 1, soon: 2, was: 3 }
/** Where a task's day stands: one that has passed, on today. */
const standsOn = (j: CalJob, due: string, today: string) => (j.runs && due < today ? today : due)

/** What falls on each day: a stage that is due, a yes that is waited for, what is still to come, a meeting. Late work stands on
 * today. `order`: the companies as they are listed. */
export function agenda(work: CalWork, rows: Rows, { who, co }: CalWhose, today: string, order: readonly string[]): CalPlan {
  const days = new Map<string, Map<string, CalEntry>>()
  const put = (day: string | null, e: CalEntry, beside = false) => {
    if (!day) return
    const on = days.get(day) ?? new Map<string, CalEntry>()
    days.set(day, on)
    const was = on.get(e.key)
    const first = was && URGENT[was.at] <= URGENT[e.at] ? was : e
    // Two stages of one task on one day: the one that presses. A date beside a stage: both by name.
    on.set(e.key, was && beside ? { ...first, says: `${was.says}, ${e.says}`, card: was.card, step: was.step } : first)
  }
  const shows = (key: string) => { const r = rows.get(key); return !!r && (!co || r.co?.code === co) }
  for (const j of work.jobs) {
    if (!shows(j.key)) continue
    for (const s of j.steps) {
      const own = who === null || s.who === who
      const day = s.due && standsOn(j, s.due, today)
      const line = { key: j.key, step: s.idx, says: s.name, who: s.who, late: 0, card: s.move && s.due && day ? { id: cardKey(j.key, s.idx), job: j.key, idx: s.idx, due: s.due, on: day, move: s.move } : null }
      if (s.at === 'done') {
        if (own) put(s.done, { ...line, sign: 'tick', at: 'was', card: null })
        continue
      }
      const now = s.at === 'now'
      const mine = now && (s.yes.length ? who === null || s.yes.includes(who) : own)
      if (!mine && !own && !(who !== null && s.asks.includes(who))) continue
      const late = mine ? j.late : 0
      put(day, {
        ...line, late, at: late ? 'late' : mine ? 'turn' : 'soon', sign: mine ? (s.yes.length ? 'stamp' : s.sign) : who === null ? 'empty' : 'glass',
      })
    }
  }
  for (const m of work.marks) {
    if (!shows(m.key) || (who !== null && !m.people.includes(who))) continue
    const late = m.at === 'late' ? daysBetween(m.day, today) : 0
    put(late ? today : m.day, { key: m.key, step: null, says: m.name, sign: m.sign, at: m.at, late, who: m.who, card: null }, true)
  }
  const place = (e: CalEntry) => { const c = rows.get(e.key)?.co; const i = c ? order.indexOf(c.code) : -1; return i < 0 ? order.length : i }
  const name = (e: CalEntry) => rows.get(e.key)?.name ?? ''
  const by = (a: CalEntry, b: CalEntry) =>
    Number(b.at === 'late') - Number(a.at === 'late') || Number(a.at === 'was') - Number(b.at === 'was') || place(a) - place(b) || name(a).localeCompare(name(b))
  return new Map([...days].map(([day, on]) => [day, [...on.values()].sort(by)]))
}
export const lateWords = (n: number) => `${n} day${n === 1 ? '' : 's'} late`

/** One company's campaigns, or all of them, by the day they start; of two that start together, the longer. */
export const campsOf = (work: CalWork, co: string) => work.camps.filter(c => !co || c.co.code === co).sort((a, b) => a.from.localeCompare(b.from) || b.until.localeCompare(a.until))
/** A day's names: the public holidays, and the key dates of the company in view — of every one's, when all are. */
export const namedOn = (work: CalWork, co: string): ReadonlyMap<string, readonly CalNamed[]> => {
  const out = new Map<string, CalNamed[]>()
  for (const n of work.named) if (!n.co || !co || n.co.code === co) out.set(n.day, [...(out.get(n.day) ?? []), n])
  return out
}

// ── Where in time ───────────────────────────────────────────────────────────

/** Day by day, Full month, By company. */
export type CalView = 'days' | 'full' | 'co'
export interface CalPlace {
  view: CalView
  /** The Monday the first week in view begins on: Day by day and By company. */
  from: string
  /** The 1st of the month in view: Full month. */
  month: string
  /** The day chosen in Day by day; '' for none. */
  day: string
}
const WEEKS = 6
const STEP = 4
const monthOf = (d: string) => `${d.slice(0, 7)}-01`

export const homePlace = (view: CalView, today: string): CalPlace => ({ view, from: mondayOf(today), month: monthOf(today), day: '' })

/** The days in view, both ends counted: six weeks, the whole weeks of a month, or as many weeks as By company has columns. */
export function daysIn(p: CalPlace, weeks = STEP): { from: string; to: string } {
  if (p.view === 'full') return { from: mondayOf(p.month), to: addDays(mondayOf(addDays(addMonths(p.month, 1), -1)), 6) }
  return { from: p.from, to: addDays(p.from, (p.view === 'co' ? weeks : WEEKS) * 7 - 1) }
}
const holds = (p: CalPlace, day: string, weeks = STEP) => { const d = daysIn(p, weeks); return d.from <= day && day <= d.to }
export const offToday = (p: CalPlace, today: string, weeks = STEP) => !holds(p, today, weeks)

/** ‹ and ›: a month, or four weeks — as many as By company shows, so that no week is passed over. */
export function turned(p: CalPlace, by: 1 | -1, weeks = STEP): CalPlace {
  if (p.view === 'full') return { ...p, month: addMonths(p.month, by), day: '' }
  return { ...p, from: addDays(p.from, by * 7 * (p.view === 'co' ? weeks : STEP)), day: '' }
}
/** Seen another way: the weeks of the month in view, the month of the weeks. */
export function seen(p: CalPlace, view: CalView, today: string): CalPlace {
  if (view === p.view) return p
  if (view === 'full') return { ...p, view, month: monthOf(p.day || (p.from === mondayOf(today) ? today : addDays(p.from, 6))), day: '' }
  if (p.view !== 'full') return { ...p, view }
  return { ...p, view, from: mondayOf(p.month === monthOf(today) ? today : p.month), day: '' }
}
/** A day brought into view, where it is not. */
export function showing(p: CalPlace, day: string, weeks = STEP): CalPlace {
  if (holds(p, day, weeks)) return p
  return p.view === 'full' ? { ...p, month: monthOf(day) } : { ...p, from: mondayOf(day) }
}
/** One day opened in Day by day. */
export function onDay(p: CalPlace, day: string, today: string): CalPlace {
  const home = { ...p, view: 'days' as const, from: mondayOf(today), day }
  return holds(home, day) ? home : { ...home, from: mondayOf(day) }
}
/** "21 Dec – 31 Jan", "December 2026". */
export function spanWords(p: CalPlace, weeks = STEP): string {
  if (p.view === 'full') return `${MONTH_NAMES[+p.month.slice(5, 7) - 1]} ${p.month.slice(0, 4)}`
  const d = daysIn(p, weeks)
  return `${shortDay(d.from)} – ${shortDay(d.to)}`
}
/** "21–27 Dec", "28 Dec – 3 Jan", "24 Dec": some days in as few words as they take. */
export const daySpan = (a: string, z: string) => (a === z ? shortDay(a) : a.slice(0, 7) === z.slice(0, 7) ? `${+a.slice(8)}–${shortDay(z)}` : `${shortDay(a)} – ${shortDay(z)}`)
/** "January", its year too where it is not this one's. */
export const monthWords = (d: string, today: string) => `${MONTH_NAMES[+d.slice(5, 7) - 1]}${d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`
export const daysFrom = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i))

// ── Day by day ──────────────────────────────────────────────────────────────

export type CalLine = { camp: CalCamp; says: 'Starts' | 'Ends' | 'One day' } | { entry: CalEntry }
export interface CalGroup {
  day: string
  /** The month's name, where another one begins. */
  month: string
  named: readonly CalNamed[]
  lines: CalLine[]
}

/** What falls on the days, from today on — or from an earlier day chosen: each with something on it, today and the day chosen. */
export function dayGroups({ place, today, plan, camps, named }: {
  place: CalPlace
  today: string
  plan: CalPlan
  camps: readonly CalCamp[]
  named: ReadonlyMap<string, readonly CalNamed[]>
}): CalGroup[] {
  const { from, to } = daysIn(place)
  const here = from <= today && today <= to
  const day = place.day || (here ? today : from)
  const start = here && day >= today ? today : here ? day : from
  const at = new Set(camps.flatMap(c => [c.from, c.until]))
  let month = ''
  return daysFrom(from, WEEKS * 7).filter(d => d >= start && (d === day || d === today || plan.has(d) || named.has(d) || at.has(d))).map(d => {
    const another = !!month && month !== d.slice(0, 7)
    month = d.slice(0, 7)
    return {
      day: d, month: another ? monthWords(d, today) : '', named: named.get(d) ?? [],
      lines: [
        ...camps.filter(c => c.from === d && c.until > d).map(camp => ({ camp, says: 'Starts' as const })),
        ...(plan.get(d) ?? []).map(entry => ({ entry })),
        ...camps.filter(c => c.until === d).map(camp => ({ camp, says: camp.from === d ? 'One day' as const : 'Ends' as const })),
      ],
    }
  })
}

// ── Full month ──────────────────────────────────────────────────────────────

/** At most this many campaigns have a bar of their own in one week. */
const BARS = 5
export interface WallBar {
  camp: CalCamp
  /** From which day of the week to which, 0–6; on which line. */
  x: number
  y: number
  row: number
  /** Its first, its last day is in this week. */
  starts: boolean
  ends: boolean
}
export interface WallCell {
  /** Which day of the week; the line its work begins on, right under that day's own bars. */
  i: number
  row: number
  show: readonly CalEntry[]
  all: readonly CalEntry[]
}
export interface WallWeek {
  days: string[]
  bars: WallBar[]
  /** How many lines the bars take, and the campaigns with no line left. */
  lines: number
  rest: CalCamp[]
  cells: WallCell[]
}

/** The first free line of a week for what runs from x to y; `ends`: where each line's last bar ends. */
const lineFor = (ends: readonly number[], x: number) => { const r = ends.findIndex(e => e < x); return r < 0 ? ends.length : r }

/** The whole weeks of a month. `fits`: how many lines a week has room for in the window; under its campaigns the busiest day still
 * says two things, so a month with many of them grows past it. */
export function wallOf(month: string, camps: readonly CalCamp[], plan: CalPlan, fits: number): WallWeek[] {
  const { from, to } = daysIn({ view: 'full', month, from: '', day: '' })
  const weeks = daysFrom(from, daysBetween(from, to) + 1).filter((_, i) => i % 7 === 0).map(a => {
    const days = daysFrom(a, 7)
    const z = days[6]
    const ends: number[] = []
    const bars: WallBar[] = []
    const rest: CalCamp[] = []
    for (const camp of camps) {
      if (camp.from > z || camp.until < a) continue
      const x = Math.max(0, daysBetween(a, camp.from))
      const y = Math.min(6, daysBetween(a, camp.until))
      const row = lineFor(ends, x)
      if (row >= BARS) { rest.push(camp); continue }
      ends[row] = y
      bars.push({ camp, x, y, row, starts: camp.from >= a, ends: camp.until <= z })
    }
    return { days, bars, rest, lines: ends.length, deep: days.map((_, i) => bars.reduce((n, b) => (i >= b.x && i <= b.y ? Math.max(n, b.row + 1) : n), 0)) }
  })
  const lines = Math.max(fits, ...weeks.flatMap(w => w.days.map((d, i) => w.deep[i] + Math.min(2, plan.get(d)?.length ?? 0))))
  return weeks.map(({ deep, ...w }) => ({
    ...w,
    cells: w.days.flatMap((d, i): WallCell[] => {
      const all = plan.get(d)
      if (!all?.length) return []
      const most = Math.max(1, lines - deep[i])
      return [{ i, row: deep[i], all, show: all.slice(0, all.length > most ? most - 1 : most) }]
    }),
  }))
}
/** How many lines of 23 px a week holds under its date, in a wall so high: 5 to 12. */
export const linesThatFit = (room: number, weeks: number) => Math.max(5, Math.min(12, Math.floor((room / weeks - 38) / 23)))

// ── By company ──────────────────────────────────────────────────────────────

export interface CoBar {
  camp: CalCamp
  /** From which week to which; on which line. */
  a: number
  z: number
  row: number
  /** It began before, it goes on after the weeks in view. */
  before: boolean
  after: boolean
}
export interface CoItem {
  key: string
  /** The day it has to be finished. */
  day: string
  late: boolean
  /** A run still to come; what a finished task still owes. */
  sign: 'repeat' | 'late' | null
  /** What that is, by its own name. */
  says: string | null
  card: CalCard | null
}
/** `closed`: nothing new is for it. */
export interface CalCo { code: string; name: string; closed?: true }
export interface CoRow {
  co: CalCo
  bars: CoBar[]
  lines: number
  cells: { week: number; row: number; items: CoItem[] }[]
}

/** A row a company, a column a week: a campaign takes the weeks it runs in, a task stands in the week it has to be finished — late,
 * in this one. One person's: the companies they have something for. One nothing new is for has a row while something of it is there. */
export function coRows({ place, weeks, work, rows, camps, who, co, companies, today }: {
  place: CalPlace
  weeks: number
  work: CalWork
  rows: Rows
  camps: readonly CalCamp[]
  who: string | null
  co: string
  companies: readonly CalCo[]
  today: string
}): CoRow[] {
  const { from, to } = daysIn({ ...place, view: 'co' }, weeks)
  const weekOf = (d: string) => Math.floor(daysBetween(from, d) / 7)
  const items = new Map<string, CoItem[]>()
  const add = (item: CoItem) => {
    const code = rows.get(item.key)?.co?.code
    if (code && item.day >= from && item.day <= to) items.set(code, [...(items.get(code) ?? []), item])
  }
  for (const j of work.jobs) {
    const last = j.steps.filter(s => s.due).at(-1)
    if (!last?.due || j.steps.every(s => s.at === 'done') || (who !== null && !j.hands.includes(who))) continue
    // The whole of it, by the plan, whatever day its last person is held to.
    const day = standsOn(j, last.plan ?? last.due, today)
    add({ key: j.key, day, late: j.late > 0, sign: null, says: null, card: last.move ? { id: cardKey(j.key, last.idx), job: j.key, idx: last.idx, due: last.due, on: day, move: last.move } : null })
  }
  // A finished task has no week of its own: a post or a report of it that is late stands in this one, once.
  const over = new Set(work.jobs.filter(j => j.steps.every(s => s.at === 'done')).map(j => j.key))
  for (const m of work.marks) {
    if (who !== null && !m.people.includes(who)) continue
    if (m.sign === 'repeat') add({ key: m.key, day: m.day, late: false, sign: 'repeat', says: m.name, card: null })
    else if (m.at === 'late' && over.delete(m.key)) add({ key: m.key, day: today, late: true, sign: 'late', says: m.name, card: null })
  }
  const name = (i: CoItem) => rows.get(i.key)?.name ?? ''
  const by = (a: CoItem, b: CoItem) => Number(b.late) - Number(a.late) || a.day.localeCompare(b.day) || name(a).localeCompare(name(b))

  const all = companies.filter(c => !co || c.code === co).map((c): CoRow => {
    const ends: number[] = []
    const deep = Array.from({ length: weeks }, () => 0)
    const bars = camps.filter(x => x.co.code === c.code && x.from <= to && x.until >= from).map((camp): CoBar => {
      const a = Math.max(0, weekOf(camp.from))
      const z = Math.min(weeks - 1, weekOf(camp.until))
      const row = lineFor(ends, a)
      ends[row] = z
      for (let i = a; i <= z; i++) deep[i] = Math.max(deep[i], row + 1)
      return { camp, a, z, row, before: camp.from < from, after: camp.until > to }
    })
    const own = (items.get(c.code) ?? []).sort(by)
    return {
      co: c, bars, lines: ends.length,
      cells: deep.flatMap((row, week) => { const here = own.filter(i => weekOf(i.day) === week); return here.length ? [{ week, row, items: here }] : [] }),
    }
  })
  const some = all.filter(r => r.bars.length || r.cells.length)
  return who === null || !some.length ? all.filter(r => !r.co.closed || !!co || some.includes(r)) : some
}

// ── Just made ───────────────────────────────────────────────────────────────

/** Where something just made comes into view: a campaign on its first day, a task on the first something falls on — in By company, the
 * one it has to be finished by. `who`: the one in view, where they have a part in it; else whoever has it first. Null: on no day. */
export function landsOn(work: CalWork, rows: Rows, key: string, view: CalView, who: string | null, today: string): { day: string; who: string | null } | null {
  const camp = work.camps.find(c => c.key === key)
  if (camp) return { day: camp.from, who }
  const jobs = work.jobs.filter(j => j.key === key)
  const marks = work.marks.filter(m => m.key === key)
  const first = (of: string | null) => {
    const plan = agenda({ jobs, marks, camps: [], named: [] }, rows, { who: of, co: '' }, today, [])
    const day = [...plan.keys()].sort()[0]
    return day ? { day, who: of ?? plan.get(day)?.[0].who ?? null } : null
  }
  const all = first(null)
  const own = who === null ? all && { ...all, who } : first(who)
  if (view !== 'co' || !all) return own ?? all
  const [job] = jobs
  const end = job?.steps.filter(s => s.due).at(-1)
  const last = end?.plan ?? end?.due
  return { day: last ? standsOn(job, last, today) : all.day, who: own || job?.hands.includes(who ?? '') ? who : all.who }
}
