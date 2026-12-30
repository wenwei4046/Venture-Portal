// What falls on a day of the Calendar (Marketing View v2, 2026-12-27 — note 11; the prototype's `agenda`): a task's stages and
// a sub-task's two, each with whose it is, its day and who says yes to it; the other dates — what minutes set, what a task's
// field puts on the calendar, an Ads report's days, a recurring task's next runs —; the campaigns; the holidays and the
// companies' key dates. The same tasks, minutes and campaigns as everywhere: nothing is entered here twice. Made on the server
// from the Work List's rows — mkt_board(), mkt_minutes_list(), mkt_campaign_list() — and mkt_calendar(); cal-views.ts lays it
// out. Pure.

import { officeTime } from '../office-time'
import { reportDays } from './ads'
import { holidaysFromRow, indexBoard, isSeries, runsStages, shortDay, waitsNow, type MktBoard, type MktHoliday, type MktProject, type MktSub } from './board'
import { postState } from './calendar'
import type { CampRow } from './campaigns'
import { levelIds, type ApprLevel } from './flow'
import { keyDateDays, keyDatesFromRow, type MktKeyDate } from './key-dates'
import type { MinutesRow } from './minutes-list'
import { movableOf, type Movable } from './move'
import { runsOf } from './recur'
import { heldTo, type StandSign } from './stand'
import { workRows, type WorkRow, type WorkViewer } from './work-list'

/** One stage, or one of a sub-task's two parts, as the days need it. */
export interface CalStep {
  /** Its place among its task's, which moving it asks for. */
  idx: number
  name: string
  who: string | null
  /** The day whoever has it is held to; before anybody has it, the plan's. */
  due: string | null
  plan: string | null
  /** The day it was finished; null while it is not, and where nobody can know. */
  done: string | null
  at: 'done' | 'now' | 'next'
  /** Whoever may say yes to it now. */
  yes: string[]
  /** Whoever is asked for one later. */
  asks: string[]
  /** Its sign while somebody has it in hand. */
  sign: StandSign
  /** Its card may be taken to another day, no earlier than this. */
  move: Movable | null
  /** It may be passed on: the stage in hand, or a later one. */
  pass: boolean
}
export interface CalJob {
  /** Its row in the list of everything (WorkRow.key). */
  key: string
  /** Its stages go now: a paused or a planned one waits on its own days. */
  runs: boolean
  /** Days late by whoever has it, as its row says it: the stage now's. */
  late: number
  /** Whoever has a part in it, by their People id. */
  hands: string[]
  steps: CalStep[]
}
/** late: red, on today · turn: to be done · soon: still to come, or waited for · was: done, or gone by. */
export type CalAt = 'late' | 'turn' | 'soon' | 'was'
/** A date that is no stage: on its own day, or — late — on today. */
export interface CalMark {
  key: string
  day: string
  name: string
  sign: 'note' | 'date' | 'repeat'
  at: CalAt
  who: string | null
  people: string[]
}
/** What a day is called: a public holiday, or a company's own key date (`co`: whose). */
export interface CalNamed {
  day: string
  name: string
  short: string
  co: { code: string; name: string } | null
}
export interface CalCamp {
  key: string
  co: { code: string; name: string }
  name: string
  from: string
  until: string
}
export interface CalWork {
  jobs: CalJob[]
  marks: CalMark[]
  camps: CalCamp[]
  named: CalNamed[]
}

/** `mkt_calendar(from, to)`: what the board and the lists do not say. */
export interface CalendarRead {
  /** The dates the minutes set in these days, each by its field, and whose they are. */
  dates: { id: string; name: string; day: string; people: string[] }[]
  keyDates: (MktKeyDate & { sub: string })[]
  holidays: MktHoliday[]
}
export const NO_CALENDAR: CalendarRead = { dates: [], keyDates: [], holidays: [] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function calendarFromRow(v: unknown): CalendarRead {
  if (!isObj(v)) return NO_CALENDAR
  return {
    dates: objs(v.minutes).filter(m => str(m.id)).flatMap(m => objs(m.dates).filter(d => isDay(d.day)).map(d => ({
      id: str(m.id), name: str(d.name), day: str(d.day), people: (Array.isArray(m.people) ? m.people : []).filter((x): x is string => typeof x === 'string'),
    }))),
    keyDates: objs(v.keyDates).flatMap(k => keyDatesFromRow([k]).map(d => ({ ...d, sub: str(k.sub) }))),
    holidays: holidaysFromRow(v.holidays),
  }
}

const dayAt = (at: string) => officeTime(at).format('YYYY-MM-DD')
const people = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((x): x is string => !!x))]
const onLevels = (levels: readonly ApprLevel[]) => people(levels.flatMap(levelIds))
/** Chinese New Year as everybody writes it, where a day has little room. */
const shortName = (name: string) => name.replace(/Chinese New Year/i, 'CNY')

/** What the days from one to another are called: a day's public holidays, then the companies' key dates. */
export const namedDays = (read: Pick<CalendarRead, 'holidays' | 'keyDates'>, subs: readonly Pick<MktSub, 'id' | 'code' | 'name'>[], from: string, to: string): CalNamed[] => [
  ...read.holidays.filter(h => h.day >= from && h.day <= to).map(h => ({ day: h.day, name: h.name, short: shortName(h.name), co: null })),
  ...read.keyDates.flatMap(k => {
    const sub = subs.find(s => s.id === k.sub)
    return sub ? keyDateDays(k, from, to).map(day => ({ day, name: k.name, short: k.short ?? shortName(k.name), co: { code: sub.code, name: sub.name } })) : []
  }),
].sort((a, b) => a.day.localeCompare(b.day) || Number(!!a.co) - Number(!!b.co) || a.name.localeCompare(b.name))

export interface CalInput {
  board: MktBoard
  read: CalendarRead
  /** Every minutes, as the Work List has them: those that set a date in these days stand here. */
  minutes: readonly MinutesRow[]
  camps: readonly CampRow[]
  viewer: WorkViewer
  /** Marketing · Manage and Edit: whose card may be taken to another day. */
  may: { manage: boolean; edit: boolean }
  now: Date
  /** The days read. */
  from: string
  to: string
}

/** Everything there is to put on a day between two of them, and the row each opens, is pointed at and right clicked by. */
export function calendarWork({ board, read, minutes, camps, viewer, may, now, from, to }: CalInput): { rows: WorkRow[]; work: CalWork } {
  const ix = indexBoard(board)
  const dated = new Set(read.dates.map(d => d.id))
  const listed = workRows(board, [...minutes], viewer, now, camps).filter(r => r.kind !== 'min' || dated.has(r.key))
  const has = new Set(listed.map(r => r.key))
  // A recurring task is its runs in every list; here the ones to come stand on their days, and lead to it.
  const series = board.projects.filter(p => isSeries(p) && !has.has(p.id) && p.status !== 'cancelled' && p.status !== 'done')
  const pattern = new Set(board.projects.filter(isSeries).map(p => p.id))
  const rows = [...listed, ...(series.length ? workRows({ ...board, projects: series, subtasks: [] }, [], viewer, now) : [])]
    // Here it stands by a run to come: the whole of it is passed on and deleted on its own page.
    .map(r => (pattern.has(r.key) ? { ...r, may: { pass: false, remove: false } } : r))
  const at = new Map(rows.map(r => [r.key, r]))
  const moves = movableOf(board, may)
  const inSpan = (d: string) => d >= from && d <= to

  const jobs: CalJob[] = []
  for (const p of board.projects) {
    const row = at.get(p.id)
    const stages = ix.stagesOf(p.id)
    if (!row || isSeries(p) || !stages.length) continue
    const runs = runsStages(p)
    const steps = stages.map((s): CalStep => {
      const past = p.status === 'done' || s.status === 'done' || s.idx < p.cur
      const mine = runs && !past && s.idx === p.cur
      return {
        idx: s.idx, name: s.name, who: s.owner, due: heldTo(s), plan: s.dueOn, done: past ? (s.doneAt ? dayAt(s.doneAt) : s.dueOn) : null, at: past ? 'done' : mine ? 'now' : 'next',
        yes: mine ? waitsNow(s) : [], asks: past ? [] : onLevels(mine && s.status === 'review' ? s.levels.slice(s.apprIdx + 1) : s.levels),
        sign: mine ? row.stand.own.sign : 'empty', move: moves[`s:${p.id}:${s.idx}`] ?? null,
        pass: s.idx === p.cur ? row.may.pass : (viewer.manage || (viewer.own && !!viewer.me && s.owner === viewer.me)) && runs && !past,
      }
    })
    jobs.push({
      key: p.id, runs, late: row.stand.late, steps,
      hands: people([p.owner, ...stages.flatMap(s => [s.owner, ...Object.keys(s.apprOk)]), ...steps.flatMap(s => [...s.yes, ...s.asks])]),
    })
  }
  for (const t of board.subtasks) {
    const row = at.get(t.id)
    if (!row) continue
    const sent = t.status === 'ready' || t.status === 'approved'
    const { giver } = row
    const rest = { due: t.status === 'approved' ? t.dueOn : heldTo(t), plan: t.dueOn, asks: [], move: null }
    jobs.push({
      key: t.id, runs: true, late: row.stand.late, hands: people([t.assignee, giver]),
      steps: [
        { ...rest, idx: 0, name: 'Delivery', who: t.assignee, done: sent && t.sentAt ? dayAt(t.sentAt) : null, at: sent ? 'done' : 'now', yes: [], sign: row.stand.own.sign, pass: row.may.pass },
        // Nothing keeps the day it was approved.
        { ...rest, idx: 1, name: 'Review', who: giver, done: null, at: t.status === 'approved' ? 'done' : sent ? 'now' : 'next', yes: t.status === 'ready' && giver ? [giver] : [], sign: 'stamp', pass: false },
      ],
    })
  }

  return {
    rows,
    work: {
      jobs,
      marks: [
        ...read.dates.map((d): CalMark => ({ key: d.id, day: d.day, name: d.name, sign: 'note', at: d.day < board.today ? 'was' : 'turn', who: null, people: d.people })),
        ...taskMarks(board, ix),
      ].filter(m => at.has(m.key) && (inSpan(m.day) || m.at === 'late')),
      camps: camps.map(c => ({ key: c.id, co: c.co, name: c.name, from: c.from, until: c.until })),
      named: namedDays(read, board.subs, from, to),
    },
  }
}

/** The dates a task's fields put on the calendar, each Ads report's days, and the runs a recurring task will open. */
function taskMarks(board: MktBoard, ix: ReturnType<typeof indexBoard>): CalMark[] {
  const { today } = board
  const byId = new Map(board.projects.filter(p => p.status !== 'cancelled').map(p => [p.id, p]))
  const mark = (p: MktProject, day: string, name: string, at: CalAt, who: string | null, sign: CalMark['sign'] = 'date'): CalMark => ({ key: p.id, day, name, sign, at, who, people: people([who]) })
  const out: CalMark[] = []
  for (const d of board.dates) {
    const p = byId.get(d.project)
    if (!p) continue
    const who = ix.stagesOf(p.id).find(s => s.idx === d.stage)?.owner ?? p.owner
    // A post is somebody's to put out: its day passed, it is late. Any other date just passes.
    const post = d.kind === 'post'
    const at: CalAt = post && postState(p, d, today).tone === 'red' ? 'late' : d.posted || d.day < today ? 'was' : post && d.day > today ? 'soon' : 'turn'
    out.push(mark(p, d.day, d.field, at, who))
  }
  for (const a of board.ads) {
    const p = byId.get(a.project)
    if (!p || !today) continue
    const stages = ix.stagesOf(p.id)
    const who = p.owner ?? (stages.find(s => s.idx === p.cur) ?? stages[0])?.owner ?? null
    const sent = new Set(a.published)
    for (const r of reportDays(a.every, a.startsOn, a.lastNo, today)) {
      out.push(mark(p, r.day, `Report ${r.no}`, sent.has(r.no) ? 'was' : r.day < today ? 'late' : r.day > today ? 'soon' : 'turn', who))
    }
  }
  for (const p of byId.values()) {
    if (!isSeries(p) || p.recur?.status !== 'active') continue
    const opened = new Set(board.projects.filter(x => x.series === p.id).map(x => x.run))
    const who = ix.stagesOf(p.id)[0]?.owner ?? null
    // On the day it is due: it opens as many days before as its stages take, and says when.
    runsOf(p.recur).forEach(({ opens, due }, i) => {
      if (opened.has(i + 1) || opens < today) return
      out.push(mark(p, due || opens, `Run ${i + 1}${!due ? ' opens' : due === opens ? '' : `, opens ${shortDay(opens)}`}`, 'soon', who, 'repeat'))
    })
  }
  return out
}

/** A stage's card, by its task and its place in it. */
export const cardKey = (job: string, idx: number) => `${job}:${idx}`
/** The cards just taken to another day, on it while the save is on its way: `moved` by `cardKey`. What was late is not any more. */
export function withMoved(work: CalWork, moved: ReadonlyMap<string, string>): CalWork {
  if (!moved.size) return work
  const to = (j: CalJob, s: CalStep) => moved.get(cardKey(j.key, s.idx))
  return {
    ...work,
    jobs: work.jobs.map(j => (j.steps.some(s => to(j, s)) ? { ...j, late: j.steps.some(s => s.at === 'now' && to(j, s)) ? 0 : j.late, steps: j.steps.map(s => ({ ...s, due: to(j, s) ?? s.due, plan: to(j, s) ?? s.plan })) } : j)),
  }
}
