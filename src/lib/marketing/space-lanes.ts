// My Space (Marketing View v2, 2026-12-27 — note 02; the prototype's `lanes()`, `next()`, `sent()`, `monthOf()`, `turns()`,
// `weekBoard()`, `movesOf()`): every task one person has a part in, by whose turn it is — each task in one lane, and what they
// are in charge of in one of its own besides (Loo, 31 Dec 2026) — or by the week it was accepted for. A month at a time, so that what is done does not pile up. What each task is comes
// from the server (space-tasks.ts); the page reckons its lanes, its words and its next step here, and again every minute. Pure.

import { addDays, addMonths, mondayOf, MONTH_NAMES, shortDay, WEEKDAYS, weekdayOf, type StageAt } from './board'
import { PIC_ID } from './flow'
import { heldNext, planWords, standOf, type Lane, type Stand } from './stand'
import { whyNot } from './why'
import { stampWords, type WorkRow } from './work-list'
import { officeDay } from '../office-time'

/** new: given to me, not accepted · todo: accepted, not begun · way: begun, or sent back · ok: waits for my yes · soon: mine as soon as
 * whoever has it hands it on · wait: with somebody else, and mine again later than that · charge: I am in charge of it, whoever has it ·
 * done: finished, with a part of mine. My part over and nothing of mine to come: in none (Loo, 31 Dec 2026). */
export type SpaceLane = 'new' | 'todo' | 'way' | 'ok' | 'soon' | 'wait' | 'charge' | 'done'
export const SPACE_LANES: readonly { key: SpaceLane; name: string }[] = [
  { key: 'new', name: 'Assigned' }, { key: 'todo', name: 'Pending' }, { key: 'way', name: 'Ongoing' }, { key: 'ok', name: 'Approval' },
  { key: 'soon', name: 'Coming soon' }, { key: 'wait', name: 'Waiting' }, { key: 'charge', name: 'In charge' }, { key: 'done', name: 'Done' },
]
/** The lanes of what somebody else has: who that is stands on the card. */
const THEIRS: readonly SpaceLane[] = ['soon', 'wait', 'charge']
export const isTheirs = (lane: SpaceLane) => THEIRS.includes(lane)
export const laneName = (k: SpaceLane) => SPACE_LANES.find(l => l.key === k)?.name ?? ''

/** Somebody by their staff id — or by their name alone, off the team's list. */
export interface SpaceWho {
  id: string | null
  name: string
}

export interface SpaceStage {
  name: string
  who: string | null
  /** The day whoever has it is held to; before anybody has it, the plan's. */
  due: string | null
  /** The plan: its day, the day it begins, how many working days it takes. */
  plan: string | null
  starts: string | null
  days: number
  /** When it was finished. */
  doneAt: string | null
  /** Who says yes to it, level by level: staff ids, 'pic'. */
  yes: string[][]
  /** The yes of whoever gave a sub-task: a stage of its own. */
  review?: true
}

export interface SpaceTask {
  /** As the Work List has it: its name, company, state, audit trail, what a right click may change. */
  row: WorkRow
  /** The task a sub-task is of. */
  over: string | null
  stages: SpaceStage[]
  /** The stage it is at — the last one once it is done. */
  at: number
  /** When it was finished; null: it runs. */
  done: string | null
  /** Its stage's own lane, for whoever has it. */
  lane: Lane
  /** Who has to say yes now (staff ids, 'pic'), and at which level; none while somebody works on it. */
  waits: string[]
  /** All of them have to, not one of them. */
  every?: true
  level: number
  /** Which version of the stage it is: one more each time it is handed in. */
  ver: number
  /** Since when it is with whoever has it, and since when what was handed in waits. */
  came: string | null
  sent: string | null
  /** Who passed it on, when it did not come from the stage before. */
  from: SpaceWho | null
  opener: SpaceWho
  /** The PIC's name, for a yes of theirs. */
  pic: string | null
  /** Who is in charge of it, whether a stage is theirs or not; a sub-task's: its task's. */
  charge: string[]
  /** Its stages' days are every day there is, not working days alone. */
  everyDay?: true
  /** This person did something for it. */
  had: boolean
  /** What still has to be filled in on the stage in hand, and how many sub-tasks are still out. */
  missing: string[]
  open: number
  /** What handing it on is called; `pick`: the next person is this one's to choose, from these. */
  go: { says: string; pick: string[] | null }
  /** The last nudge since it came. */
  nudge: { at: string; by: string; to: string } | null
  /** How many go with it when it is deleted: what it was split into, whoever has that. */
  more: number
}

/** One's name and tint, by staff id. */
export interface SpaceMate {
  id: string
  name: string
  hue: number
  /** Without a login nobody can be nudged. */
  login: boolean
  /** They work here no more. */
  left?: true
}
export interface SpaceFace {
  name: string
  hue: number | null
  left?: true
}
export type Faces = (who: SpaceWho | string | null | undefined, t?: Pick<SpaceTask, 'pic'>) => SpaceFace

/** Faces by the team's list; the PIC by their first name, on no tint; whoever is on neither by the name given. */
export const facesOf = (mates: readonly SpaceMate[]): Faces => {
  const by = new Map(mates.map(m => [m.id, m]))
  return (who, t) => {
    const id = typeof who === 'string' ? who : who?.id
    if (id === PIC_ID) return { name: t?.pic ? t.pic.split(/\s+/)[0] : 'PIC', hue: null }
    const m = id ? by.get(id) : undefined
    return m ? { name: m.name, hue: m.hue, ...(m.left ? { left: m.left } : {}) } : { name: (typeof who === 'object' && who?.name) || '–', hue: null }
  }
}

/** The face of whoever has it now: "Jonas (left)", once they work here no more. */
export const hasIt = (t: SpaceTask, faces: Faces): SpaceFace => {
  const { name, hue, left } = faces(holderOf(t), t)
  return { name: left ? `${name} (left)` : name, hue }
}

// ── Whose turn ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Where it is this person's turn again: a stage, or a yes for one. `soon`: as soon as whoever has it now hands it on, or says yes. */
export function nextOf(t: SpaceTask, me: string): { i: number; yes: boolean; soon: boolean } | null {
  if (t.done || !me) return null
  for (let i = t.at; i < t.stages.length; i += 1) {
    const s = t.stages[i]
    if (i > t.at && s.who === me) return { i, yes: false, soon: i === t.at + 1 }
    const open = (k: number) => !(i === t.at && t.waits.length && k <= t.level)
    const k = s.yes.findIndex((level, k) => level.includes(me) && open(k))
    if (k >= 0) return { i, yes: true, soon: i === t.at && k === s.yes.findIndex((level, k) => level.length > 0 && open(k)) }
  }
  return null
}

/** What this person handed in waits for a yes. */
export function sentBy(t: SpaceTask, me: string): boolean {
  if (!t.waits.length || !me || t.waits.includes(me)) return false
  return (t.stages[t.at].review ? t.stages[t.at - 1]?.who : t.stages[t.at].who) === me
}

/** Are they in charge of it: of the task, not of what it was split into. */
export const inChargeOf = (t: SpaceTask, me: string) => !!me && !t.row.part && t.charge.includes(me)

/** Which lane a task is in for one person, by whose turn it is; null: no part of it is theirs now, nor to come. What they are in
 * charge of stands under In charge besides (`lanesOf`). */
export function laneOf(t: SpaceTask, me: string): SpaceLane | null {
  if (t.done) return t.had || inChargeOf(t, me) ? 'done' : null
  if (me && t.waits.includes(me)) return 'ok'
  if (me && !t.waits.length && t.stages[t.at]?.who === me) return t.lane === 'new' || t.lane === 'todo' ? t.lane : 'way'
  // What they handed in themselves comes back to them, or goes on: they wait for a yes.
  if (sentBy(t, me)) return 'wait'
  const next = nextOf(t, me)
  return next && (next.soon ? 'soon' : 'wait')
}
/** Does a task stand anywhere in this person's space. */
export const isIn = (t: SpaceTask, me: string) => laneOf(t, me) !== null || inChargeOf(t, me)

/** Somebody waits for a task when they opened it, when they are in charge of it, when what they handed in waits for a yes, or when a stage or a yes of theirs
 * is still to come — as `mkt_waits_on` has it; for a sub-task, whoever gave it, and its person once it is sent. */
export const waitsFor = (t: SpaceTask, who: string) => !!who && !t.done && ((!t.row.part && t.opener.id === who) || t.charge.includes(who) || sentBy(t, who) || !!nextOf(t, who))

/** Who has it now: whoever does it, or the first who has to say yes — the PIC when nobody here does. */
export const holderOf = (t: SpaceTask): string | null => (t.waits.length ? t.waits.find(x => x !== PIC_ID) ?? PIC_ID : t.stages[t.at]?.who ?? null)

/** Days late, or not accepted within four working hours: the two reds, as everywhere. */
export const standNow = (t: SpaceTask, now: Date): Stand =>
  standOf({ lane: t.lane, part: t.row.stand.part / 100, due: t.stages[t.at]?.due, plan: t.stages[t.at]?.plan, came: t.came }, now)
/** When all of it is due, by the plan. */
const allDue = (t: SpaceTask) => t.stages.at(-1)?.plan
const slow = (s: Stand) => s.sign === 'late' && !s.late
const ms = (at: string | null | undefined) => (at ? Date.parse(at) || 0 : 0)

export type Lanes = Record<SpaceLane, SpaceTask[]>

/** Everybody's lanes hold a task once — and again under In charge, whoever has it, when they are —: what was just handed on first, then what is late, then what is not accepted, then what
 * was sent back, then the soonest day — Assigned: the latest to come; Done: the last finished. */
export function lanesOf(tasks: readonly SpaceTask[], me: string, now: Date, last = ''): Lanes {
  const of: Lanes = { new: [], todo: [], way: [], ok: [], soon: [], wait: [], charge: [], done: [] }
  const stand = new Map<SpaceTask, Stand>()
  for (const t of tasks) {
    const lane = laneOf(t, me)
    const runs = !t.done && inChargeOf(t, me)
    if (!lane && !runs) continue
    if (lane) of[lane].push(t)
    if (runs) of.charge.push(t)
    stand.set(t, standNow(t, now))
  }
  const st = (t: SpaceTask) => stand.get(t) as Stand
  const text = (a: string | null | undefined, b: string | null | undefined) => (a || '9999').localeCompare(b || '9999')
  const bad = (a: SpaceTask, b: SpaceTask) => st(b).late - st(a).late || Number(slow(st(b))) - Number(slow(st(a)))
  const by: Partial<Record<SpaceLane, (a: SpaceTask, b: SpaceTask) => number>> = {
    new: (a, b) => Number(slow(st(b))) - Number(slow(st(a))) || ms(b.came) - ms(a.came),
    charge: (a, b) => bad(a, b) || text(allDue(a), allDue(b)),
    done: (a, b) => ms(b.done) - ms(a.done),
  }
  const soon = (a: SpaceTask, b: SpaceTask) => bad(a, b) || Number(b.lane === 'back') - Number(a.lane === 'back') || text(a.stages[a.at]?.due, b.stages[b.at]?.due)
  for (const { key } of SPACE_LANES) {
    const own = by[key] ?? soon
    of[key].sort((a, b) => Number(b.row.key === last) - Number(a.row.key === last) || own(a, b) || a.row.name.localeCompare(b.row.name))
  }
  return of
}

// ── Months and weeks ────────────────────────────────────────────────────────────────────────────────────────────────

export interface SpaceWeek {
  /** 1–5: which of its month's Mondays. */
  n: number
  from: string
  to: string
}
export interface SpaceMonth {
  /** Months from this one. */
  k: number
  /** 'YYYY-MM'. */
  month: string
  name: string
  from: string
  to: string
  weeks: SpaceWeek[]
}

/** The k-th month from this one: its weeks, Monday to Sunday, a week the month's its Monday is in. This month is the one this
 * week belongs to. */
export function monthAt(today: string, k: number): SpaceMonth {
  const first = addMonths(mondayOf(today), k)
  const next = addMonths(first, 1)
  const weeks: SpaceWeek[] = []
  let from = mondayOf(first)
  if (from < first) from = addDays(from, 7)
  for (; from < next; from = addDays(from, 7)) weeks.push({ n: weeks.length + 1, from, to: addDays(from, 6) })
  const year = first.slice(0, 4)
  return {
    k, month: first.slice(0, 7), weeks, from: weeks[0].from, to: weeks[weeks.length - 1].to,
    name: MONTH_NAMES[+first.slice(5, 7) - 1] + (year === today.slice(0, 4) ? '' : ` ${year}`),
  }
}

/** How many months from this one a month ('YYYY-MM') is. */
export function monthsTo(month: string, today: string): number {
  const now = mondayOf(today)
  return (+month.slice(0, 4) - +now.slice(0, 4)) * 12 + +month.slice(5, 7) - +now.slice(5, 7)
}

/** "7–13 Dec", "28 Dec – 3 Jan". */
export const spanWords = (a: string, b: string) => (a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8, 10)}–${shortDay(b)}` : `${shortDay(a)} – ${shortDay(b)}`)
/** "Mon, 28 Dec". */
const namedDay = (d: string) => `${WEEKDAYS[weekdayOf(d)]}, ${shortDay(d)}`

/** The day a task stands on: its stage's; the plan's last one for whoever is in charge of all of it; done, the day it was finished. */
export function dayOf(t: SpaceTask, lane: SpaceLane): string {
  if (lane === 'done') return t.done ? officeDay(t.done).format('YYYY-MM-DD') : ''
  return (lane === 'charge' ? allDue(t) : t.stages[t.at]?.due) ?? ''
}

/** A month holds what is due in it. This one also holds what is late from before and all that is going on now: only what is
 * accepted and not begun waits in its own month. */
export function inMonth(of: Lanes, m: SpaceMonth): Lanes {
  const out = {} as Lanes
  for (const { key } of SPACE_LANES) {
    out[key] = of[key].filter(t => {
      const d = dayOf(t, key)
      return (d >= m.from && d <= m.to) || (!m.k && key !== 'done' && (d < m.from || key !== 'todo'))
    })
  }
  return out
}

/** How many are accepted for the months to come. */
export const aheadOf = (of: Lanes, m: SpaceMonth) => (m.k ? 0 : of.todo.filter(t => dayOf(t, 'todo') > m.to).length)

/** Which month a task stands in, from two years before this one to two years after; null: in none of them, or in the one shown. */
export function monthOfTask(t: SpaceTask, lane: SpaceLane, today: string, shown: number): SpaceMonth | null {
  const d = dayOf(t, lane)
  for (let k = -24; d && k <= 24; k += 1) {
    const m = monthAt(today, k)
    if (d >= m.from && d <= m.to) return k === shown ? null : m
  }
  return null
}

/** todo · way · back: in hand · sent: waits for somebody's yes · ok: waits for mine · later: mine again · done. */
export type TurnKind = 'todo' | 'way' | 'back' | 'sent' | 'ok' | 'later' | 'done'
export interface Turn {
  t: SpaceTask
  i: number
  kind: TurnKind
}

/** Every stage this person took, and the yes that is waited for. */
export function turnsOf(tasks: readonly SpaceTask[], me: string): Turn[] {
  if (!me) return []
  return tasks.flatMap(t => {
    const ok = !t.done && t.waits.includes(me)
    let took = false
    return t.stages.flatMap((s, i): Turn[] => {
      const here = !t.done && i === t.at
      if (here && ok) return [{ t, i, kind: 'ok' }]
      if (s.who !== me) return []
      if (t.done || i < t.at) {
        took = true
        return [{ t, i, kind: 'done' }]
      }
      if (here && !t.waits.length && t.lane === 'new') return []
      if (here) {
        took = true
        return [{ t, i, kind: t.waits.length ? 'sent' : t.lane === 'back' ? 'back' : t.lane === 'todo' ? 'todo' : 'way' }]
      }
      return took ? [{ t, i, kind: 'later' }] : []
    })
  })
}

export interface WeekRow {
  turn: Turn
  key: string
  stage: string
  day: string
  late: boolean
  /** What its day says when pointed at, and its sign. */
  says: string
  sign: string
}
export interface WeekColumn extends SpaceWeek {
  name: string
  range: string
  /** This week. */
  here: boolean
  todo: WeekRow[]
  done: WeekRow[]
  late: number
}

const dueOf = (v: Turn) => v.t.stages[v.i].due ?? ''

/** The month's weeks side by side: what is still to do in each, and what this person finished. What is late from before this
 * month stands in this week. */
export function weekBoard(tasks: readonly SpaceTask[], me: string, m: SpaceMonth, today: string, now: Date, faces: Faces): { weeks: WeekColumn[]; ahead: number } {
  const monday = mondayOf(today)
  const mine = turnsOf(tasks, me)
  const at = (v: Turn) => {
    const over = v.kind === 'done' ? v.t.stages[v.i].doneAt ?? v.t.done : null
    const due = dueOf(v) || (over ? officeDay(over).format('YYYY-MM-DD') : '')
    return !m.k && v.kind !== 'done' && due < m.from ? monday : due
  }
  const row = (v: Turn): WeekRow => {
    const { t, i, kind } = v
    const stand = standNow(t, now)
    const s = t.stages[i]
    const was = kind === 'done'
    const late = !was && i === t.at && stand.late > 0
    return {
      turn: v, key: `${t.row.key}:${i}`, stage: s.name, late,
      day: late ? stand.says : !s.due ? '–' : was ? shortDay(s.due) : s.due === today ? 'Today' : namedDay(s.due),
      says: was ? (s.doneAt ? `Done ${shortDay(officeDay(s.doneAt).format('YYYY-MM-DD'))}` : 'Done') : s.due ? `Due ${shortDay(s.due)}${i === t.at && stand.plan ? `, plan ${shortDay(stand.plan)}` : ''}` : '',
      sign: kind === 'sent' ? `Sent to ${hasIt(t, faces).name}` : kind === 'later' ? `Comes back after ${t.stages[i - 1]?.name ?? ''}`
        : { todo: 'Pending', way: 'Ongoing', back: 'Changes', ok: 'Needs your approval', done: 'Done' }[kind],
    }
  }
  return {
    ahead: m.k ? 0 : new Set(mine.filter(v => v.kind !== 'done' && dueOf(v) > m.to).map(v => v.t.row.key)).size,
    weeks: m.weeks.map(w => {
      const here = mine.filter(v => at(v) >= w.from && at(v) <= w.to)
        .sort((a, b) => dueOf(a).localeCompare(dueOf(b)) || a.t.row.name.localeCompare(b.t.row.name) || a.i - b.i)
      const rows = here.map(row)
      const todo = rows.filter(r => r.turn.kind !== 'done')
      return {
        ...w, name: `Week ${w.n}`, range: spanWords(w.from, w.to), here: w.from === monday,
        todo, done: rows.filter(r => r.turn.kind === 'done'), late: todo.filter(r => r.late).length,
      }
    }),
  }
}

// ── A card ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** accept, start, send: the step itself · open: something is still to be filled in or looked at, on its page. */
export type SpaceStep = 'accept' | 'start' | 'send'
export type SpaceAct = SpaceStep | 'open' | 'review'

/** One piece of the way a card draws: a bar for a stage, or somebody's face beside theirs. */
export type WayPiece = { bar: 'yes' | 'now' | 'ask' | 'back' | 'next' } | { face: SpaceFace }

export interface SpaceCard {
  /** The stage it is at, or the task a sub-task is of. */
  stage: string
  day: string
  late: boolean
  /** The plan's day beside one's own, and what that means now. */
  plan: Pick<Stand, 'plan' | 'behind'>
  since: { text: string; tone: 'late' | 'back' | null; icon: 'bell' | 'late' | 'back' | 'inbox' | 'stamp' | null; says: string } | null
  /** Who it came from, when that is somebody else. */
  from: SpaceFace | null
  way: WayPiece[]
  waySays: string
  act: { kind: SpaceAct; says: string; more?: string } | null
}

/** How long ago, in one word: "Now", "45m", "2h", "1d". */
export function agoWords(at: string, now: Date): string {
  const m = Math.max(0, (now.getTime() - Date.parse(at)) / 6e4)
  return m < 6 ? 'Now' : m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`
}

/** Everything its page asks for is there: it may be handed on from the card. */
export const readyOf = (t: SpaceTask) => t.lane === 'way' && !t.waits.length && !t.missing.length && !t.open

/** The step a card's button is: the next one itself — or its page, where something is still to be filled in or looked at. */
export function actOf(t: SpaceTask, lane: SpaceLane): SpaceCard['act'] {
  if (lane === 'new') return { kind: 'accept', says: 'Accept' }
  if (lane === 'todo') return { kind: 'start', says: 'Start' }
  if (lane === 'ok') return { kind: 'review', says: 'Review' }
  if (lane !== 'way') return null
  if (readyOf(t)) return { kind: 'send', says: t.go.says }
  const out = t.open ? `${t.open} sub-task${t.open === 1 ? '' : 's'} not approved yet` : ''
  return { kind: 'open', says: 'Continue', more: t.lane === 'back' ? undefined : [t.missing.length ? `Fill in ${t.missing.join(', ')}` : '', out].filter(Boolean).join(' · ') || undefined }
}

/** Whose hands it is in now, by their staff ids: whoever does it, or whoever's yes it waits for — the PIC's is on their link. */
export const inHandsOf = (t: SpaceTask): string[] => (t.done ? [] : t.waits.length ? t.waits.filter(x => x !== PIC_ID) : [t.stages[t.at]?.who].filter((x): x is string => !!x))

/** Why a card has no button for whoever looks: what it waits for (why.ts). `as`: seen as somebody, where they would have one. */
export function whyOf(t: SpaceTask, faces: Faces, login: (id: string) => boolean, as: string | null = null): string {
  if (t.done) return ''
  const has = t.waits.length ? t.waits : [t.stages[t.at]?.who ?? '']
  return whyNot({
    as, next: t.waits.length ? 'yes' : t.lane === 'new' ? 'accept' : t.lane === 'todo' ? 'start' : 'work', every: t.every,
    who: has.filter(Boolean).map(id => (id === PIC_ID ? { name: `${faces(id, t).name} (PIC)`, login: true } : { name: faces(id, t).name, login: login(id) })),
  })
}

/** The last nudge, when it is about whoever has it now. */
const rung = (t: SpaceTask) => (t.nudge && ms(t.nudge.at) >= ms(t.waits.length ? t.sent : t.came) ? t.nudge : null)
const HOUR = 36e5
/** Nudged within the hour: the bell rests. */
export const rungLately = (t: SpaceTask, now: Date) => { const n = rung(t); return !!n && now.getTime() - ms(n.at) < HOUR }

export function cardOf(t: SpaceTask, lane: SpaceLane, me: string, faces: Faces, now: Date): SpaceCard {
  const stand = standNow(t, now)
  const wait = isTheirs(lane)
  const back = t.lane === 'back'
  const asked = t.waits.length > 0
  const has = holderOf(t)
  const doer = t.stages[t.at]?.review ? t.stages[t.at - 1]?.who : t.stages[t.at]?.who
  const bell = !wait && !asked ? rung(t) : null
  const at = bell ? bell.at : asked ? t.sent : t.lane === 'new' ? t.came : null
  const since = back ? { text: 'Changes', tone: 'back' as const, icon: 'back' as const, says: 'Changes asked for' }
    : !at ? null
    : {
        text: agoWords(at, now), tone: slow(stand) ? 'late' as const : null,
        icon: bell ? 'bell' as const : slow(stand) ? 'late' as const : !wait ? null : asked ? 'stamp' as const : 'inbox' as const,
        says: bell ? `${bell.by} nudged ${faces(me).name}, ${stampWords(at)}`
          : `${slow(stand) ? 'Not accepted since ' : asked ? `Sent to ${hasIt(t, faces).name}, ` : wait ? 'Not accepted yet, since ' : 'Came '}${stampWords(at)}`,
      }
  const giver: SpaceWho | string | null | undefined = asked ? doer : t.from ?? (t.at ? t.stages[t.at - 1]?.who : t.opener)
  const mine = !giver || (typeof giver === 'string' ? giver : giver.id) === me
  // Whoever is in charge looks at all of it, not at their own turn.
  const next = wait && lane !== 'charge' ? nextOf(t, me) : null
  // A sub-task's begins with its person's yes: accepted, delivered, looked at.
  const unsaid = !!t.row.part && t.lane === 'new'
  const way = t.stages.flatMap((s, i): WayPiece[] => {
    const on = i === t.at && !unsaid
    const out: WayPiece[] = [{ bar: i < t.at ? 'yes' : !on ? 'next' : asked ? 'ask' : back ? 'back' : 'now' }]
    // Who has it stands at its stage — after it when they are asked for a yes — and this person where it is theirs again.
    if (wait && on) out[asked && s.who !== has ? 'push' : 'unshift']({ face: hasIt(t, faces) })
    if (next?.i === i) out[next.yes ? 'push' : 'unshift']({ face: faces(me) })
    return out
  })
  if (t.row.part) way.unshift(...(unsaid && wait ? [{ face: hasIt(t, faces) }] : []), { bar: unsaid ? 'now' : 'yes' })
  return {
    stage: t.over ?? t.stages[t.at]?.name ?? '', late: stand.late > 0, day: stand.late ? stand.says : t.stages[t.at]?.due ? shortDay(t.stages[t.at].due as string) : '–',
    plan: { plan: stand.plan, behind: stand.behind }, since, from: wait || mine ? null : faces(giver, t), way,
    waySays: `Stage ${t.at + 1} of ${t.stages.length}${wait ? `, ${hasIt(t, faces).name} has it${next ? `, then ${faces(me).name}` : ''}` : ''}`,
    act: actOf(t, lane),
  }
}

/** Finished: whose it is, and when that was. */
export const lineOf = (t: SpaceTask): { sub: string; when: string } => ({ sub: t.row.co?.name ?? 'Marketing', when: shortDay(dayOf(t, 'done')) })

/** Late, or not accepted: what a shut lane says of itself. */
export const badOf = (list: readonly SpaceTask[], now: Date) => list.filter(t => standNow(t, now).sign === 'late').length

/** How a task stands, in one word: every step changes it, and nothing else does. */
export const stateOf = (t: SpaceTask) => [t.at, t.lane, t.ver, t.level, t.waits.join('+'), t.stages[t.at]?.who ?? '', t.done ? 'done' : ''].join('|')
/** Its last nudge, the same way. */
export const nudgeOf = (t: SpaceTask) => t.nudge?.at ?? ''
/** The stage its card shows: what a step on it is meant for. */
export const seenAt = (t: SpaceTask): StageAt => ({ stage: t.row.idx, ver: t.ver, level: t.level })

// ── A step ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Who looks: their staff id, what they may do, and whether the space is their own. */
export interface SpaceViewer {
  id: string
  own: boolean
  /** Marketing · Edit. */
  edit: boolean
  /** Marketing · Manage. */
  manage: boolean
}

/** May this viewer ring for it: whoever waits for it, or a manager — somebody else on the team, with a login. */
export function mayNudge(t: SpaceTask, v: SpaceViewer, login: (id: string) => boolean): boolean {
  if (t.done || !(v.edit || v.manage)) return false
  const has = holderOf(t)
  return !!has && has !== PIC_ID && has !== v.id && !t.waits.includes(v.id) && login(has) && (v.manage || waitsFor(t, v.id))
}

/** The lanes a card may be dragged to, with the step each one takes. null: its page has to be opened first; undefined: it is
 * nobody's to move. */
export function movesOf(t: SpaceTask, lane: SpaceLane, me: string): Partial<Record<SpaceLane, SpaceStep>> | null | undefined {
  if (lane === 'new') return { todo: 'accept', way: 'start' }
  if (lane === 'todo') return { way: 'start' }
  if (lane === 'ok') return null
  if (lane !== 'way') return undefined
  if (!readyOf(t) || t.go.pick) return null
  const to = laneOf(stepOn(t, 'send', me, t.came ?? new Date(0).toISOString()), me)
  return !to || to === 'way' ? undefined : { [to]: 'send' }
}

type Counts = Pick<SpaceTask, 'everyDay'>
/** The day a stage is somebody's by once it comes to them: from whoever had it (`from`), or from the stage before. */
const dueFor = ({ everyDay: every }: Counts, s: SpaceStage, to: string | null, at: string, from?: string | null): string | null =>
  heldNext(from === undefined ? {} : { own: s.due, who: from ?? '' }, { was: from === undefined ? 'plan' : 'do', is: 'do', from: from ?? '', to: to ?? '', due: s.plan, starts: s.starts, days: s.days, every }, new Date(at)).own ?? null
/** …and by when a yes to it is asked for. */
const yesBy = ({ everyDay: every }: Counts, s: SpaceStage, at: string): string | null =>
  heldNext({ own: s.due, who: s.who ?? '' }, { was: 'do', is: 'yes', to: s.who ?? '', due: s.plan, days: s.days, every, asked: true }, new Date(at)).day ?? null

/** Passed on: new to whoever has it now — accepted already when they took it for themselves —, with days of their own. A part of it
 * stays with whoever passed it on, and with `me` when they had taken it. */
export const passOn = (t: SpaceTask, staff: string, by: SpaceWho, at: string, me: string): SpaceTask => ({
  ...t, had: t.had || by.id === me || t.lane !== 'new', from: by, came: at, lane: staff === by.id ? 'todo' : 'new', nudge: null,
  stages: t.stages.map((s, i) => (i === t.at ? { ...s, who: staff, due: dueFor(t, s, staff, at, s.who) } : s)),
})

/** Where a task stands once a step is taken: what the page draws while the answer is on its way — the database decides. */
export function stepOn(t: SpaceTask, what: SpaceStep, me: string, at: string, pick: string | null = null): SpaceTask {
  if (what === 'accept') return { ...t, lane: 'todo', had: true }
  if (what === 'start') return { ...t, lane: 'way', had: true }
  const had = { ...t, had: true, nudge: null, from: null, missing: [], open: 0 }
  const s = t.stages[t.at]
  const level = s.yes.findIndex(l => l.length > 0)
  const asked = t.stages.map((x, i) => (i === t.at ? { ...x, due: yesBy(t, x, at) } : x))
  if (level >= 0) return { ...had, stages: asked, lane: 'ok', waits: s.yes[level], level, ver: t.ver + 1, sent: at }
  const stages = t.stages.map((x, i): SpaceStage => {
    if (i === t.at) return { ...x, doneAt: at }
    if (i !== t.at + 1) return x
    const who = pick ?? x.who
    // A sub-task's yes is by the day it was given with.
    return { ...x, who, due: x.review ? yesBy(t, s, at) : dueFor(t, x, who, at) }
  })
  const next = stages[t.at + 1]
  if (!next) return { ...had, stages, done: at, lane: 'done' }
  // A sub-task goes to whoever gave it, for their yes.
  if (next.review) return { ...had, stages, at: t.at + 1, lane: 'ok', waits: next.who ? [next.who] : [], level: 0, sent: at }
  return {
    ...had, every: undefined, row: { ...t.row, idx: t.row.idx + 1, staff: next.who }, stages, at: t.at + 1, ver: 0, level: 0, came: at, sent: null,
    // The same person's next stage begins at once; what it asks for is not known yet.
    ...(next.who === me ? { lane: 'way' as const, missing: ['…'] } : { lane: 'new' as const }),
  }
}
