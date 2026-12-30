// Where a piece of work stands, said one way on every page of the new look (Marketing View v2, 2026-12-26 — notes 05 and
// 06; the prototype's `read()`): a task, a sub-task and one stage of a task. Accept, then Start: Assigned → Pending →
// Ongoing → Approval (or Changes) → Done. Days late come before anything else, then a stage nobody accepted within
// four working hours — the two reds; every state has its own sign and colour.
// Late is one's own (Loo, 27 Dec 2026): whoever has it is held to a day of their own, the plan's stays beside it. Pure.

import { ACCEPT_HOURS, isSeries, shortDay, workingHours, type MktProject, type MktStage, type MktSubtask } from './board'
import { daysOn, dueAt, lateDays } from './flow'
import { officeDay } from '../office-time'

/** new: not accepted · todo: accepted, not begun · way: begun · back: sent back · ok: waits for a yes · off: neither open nor done. */
export type Lane = 'new' | 'todo' | 'way' | 'back' | 'ok' | 'done' | 'off'
export type StandSign = 'late' | 'inbox' | 'empty' | 'ring' | 'back' | 'stamp' | 'tick' | 'date' | 'live'
/** `camp`: a campaign's own colour, while it runs. */
export type StandTone = 'late' | 'ink' | 'grey' | 'run' | 'redo' | 'wait' | 'done' | 'camp'

export interface StandLook {
  says: string
  sign: StandSign
  tone: StandTone
}

export interface Stand extends StandLook {
  lane: Lane
  /** What its lane alone says, late or not. */
  own: StandLook
  /** How far it is, for the ring: 12–100. */
  part: number
  /** Whole days late, by whoever has it now. */
  late: number
  /** The plan's day, where whoever has it is held to a later one of their own: it came to them late. */
  plan: string | null
  /** Whole days since that day was over; 0 while it can still be made. */
  behind: number
  /** What the status column sorts by: the reds first, the finished last. */
  rank: number
}

// ── Whose day ───────────────────────────────────────────────────────────────

/** How a stage, or a sub-task, stands between two people: nobody's yet (`plan`), with somebody to do, waiting for a yes, done. */
export type Hands = 'plan' | 'do' | 'yes' | 'done'
/** What the tables remember of it (`mkt_stages.held`). */
export interface Held {
  /** The day whoever has it now is held to: `own`, or a yes's. */
  day?: string | null
  /** The day whoever does it is held to, and who that is. */
  own?: string | null
  who?: string
  /** The office's day somebody last set its day by hand: what comes to somebody that very day, it was set for them. */
  set?: string
  /** The day of everybody it was taken from with that day over. */
  late?: Readonly<Record<string, string>>
  /** …and of everybody it was taken from that very day, over or not. */
  left?: { on: string; day: Readonly<Record<string, string | null>> }
}
export interface HeldStep {
  /** `new`: there with its task — the first stage, a sub-task given. */
  was: Hands | 'new'
  is: Hands
  from?: string
  to: string
  /** The plan: its day, the day it begins, its days — working days, or `every` day there is, as its task counts them. */
  due: string | null
  starts?: string | null
  days: number
  every?: boolean
  /** Somebody sets its day by hand. */
  hand?: boolean
  /** Somebody is asked for a yes who was not. */
  asked?: boolean
}

/** The day whoever something comes to is held to (`mkt_own_day`): the plan's when it comes in time, before the day it is planned to begin; else
 * the later of the plan's and so many of its task's days from the day it comes, which is none of them. */
export function ownDay(due: string | null, starts: string | null | undefined, came: string, days: number, every = false): string | null {
  if (!due || (starts && came < starts)) return due
  const own = daysOn(came, Math.max(1, days), every)
  return own > due ? own : due
}

/** One step from hand to hand — `mkt_held_next`, step for step; both are held to tests/member-sql/own-days.json. The database decides; the pages
 * draw a step before its answer is here. */
export function heldNext(held: Held, { was, is, from = '', to, due, starts, days, every, hand, asked }: HeldStep, at: Date): Held {
  const today = officeDay(at.toISOString()).format('YYYY-MM-DD')
  if (is === 'plan') return hand ? { set: today } : held.set ? { set: held.set } : {}
  if (hand) return { set: today, own: due, day: due, who: is === 'do' ? to : held.who ?? to }
  if (is !== 'do') {
    const on = held.who === undefined ? { ...held, own: due, who: to } : held
    if (is === 'yes' && !asked) return on
    return { ...on, day: is === 'yes' ? ownDay(on.own ?? null, null, today, 1, every) : on.own }
  }
  let { late, left } = held
  let back = false
  if (was === 'do') {
    if (from === to) return held
    // Taken from whoever had it: the wrong person picked and put right that day takes and gives none; past their day it is theirs again later too.
    left = { on: today, day: { ...(left?.on === today ? left.day : {}), [from]: held.own ?? null } }
    if (held.own && at > dueAt(held.own)) late = { ...late, [from]: held.own }
    back = to in left.day || !!late?.[to]
  }
  // The day set by hand: theirs it was set for, else — before anybody had it — the plan's.
  const byHand = held.own ?? due
  const own = was === 'new' ? due
    : back ? left?.day[to] ?? late?.[to] ?? null
    // Sent back to whoever did it: a day still to come stays; on that day or after it, its days again from now.
    : (was === 'yes' || was === 'done') && held.who === to ? (held.own && held.own > today ? held.own : ownDay(held.own ?? null, null, today, days, every))
    // It comes to them: opened, passed on, or passed on while it waited for its yes and sent back now.
    : byHand && held.set === today && at <= dueAt(byHand) ? byHand : ownDay(due, starts, today, days, every)
  return { ...held, ...(late ? { late } : {}), ...(left ? { left } : {}), own, day: own, who: to }
}

/** The day whoever has a stage, or a sub-task, now is held to; the plan's before anybody has it. */
export const heldTo = (s: Pick<MktStage, 'dueOn' | 'dayOn'>): string | null => s.dayOn ?? s.dueOn

/** Beside one's own day: "Plan 24 Dec"; '' where it is the plan's. */
export const planWords = (s: Pick<Stand, 'plan'>) => (s.plan ? `Plan ${shortDay(s.plan)}` : '')
/** …and what that means now: "3 days behind", the plan. */
export const behindDays = (n: number) => `${n} day${n === 1 ? '' : 's'} behind`
export const behindWords = (n: number) => (n ? `${behindDays(n)} the plan` : 'Still in time for the plan')

// ── How it stands ───────────────────────────────────────────────────────────

const LANES: Record<Lane, StandLook> = {
  new: { says: 'Assigned', sign: 'inbox', tone: 'ink' },
  todo: { says: 'Pending', sign: 'empty', tone: 'grey' },
  way: { says: 'Ongoing', sign: 'ring', tone: 'run' },
  back: { says: 'Changes', sign: 'back', tone: 'redo' },
  ok: { says: 'Approval', sign: 'stamp', tone: 'wait' },
  done: { says: 'Done', sign: 'tick', tone: 'done' },
  off: { says: 'Paused', sign: 'date', tone: 'grey' },
}
const RANK: Record<Lane, number> = { ok: 2, back: 3, new: 4, todo: 5, way: 6, off: 7, done: 8 }
const NONE: ReadonlySet<string> = new Set()

/** `due`: the day whoever has it is held to; `plan`: the plan's. */
export function standOf(
  { lane, says, part = 0, due = null, plan = null, came = null }: { lane: Lane; says?: string; part?: number; due?: string | null; plan?: string | null; came?: string | null },
  now: Date,
): Stand {
  const own = says ? { ...LANES[lane], says } : LANES[lane]
  const over = lane === 'done' || lane === 'off'
  const behind = !over && !!plan && !!due && plan < due
  const rest = { lane, own, part: Math.max(12, Math.min(100, Math.round(part * 100))), plan: behind ? plan : null, behind: behind ? lateDays(plan, now) : 0 }
  const late = over ? 0 : lateDays(due, now)
  if (late) return { ...rest, late, rank: 0, says: `${late} day${late === 1 ? '' : 's'} late`, sign: 'late', tone: 'late' }
  if (lane === 'new' && came && workingHours(came, now, NONE) >= ACCEPT_HOURS) return { ...rest, late, rank: 1, says: 'Not accepted', sign: 'late', tone: 'late' }
  return { ...rest, ...own, late, rank: RANK[lane] }
}

/** The lane of a stage somebody has now. */
export function stageLane(s: Pick<MktStage, 'status' | 'startedAt'>): Lane {
  if (s.status === 'done') return 'done'
  if (s.status === 'review') return 'ok'
  if (s.status === 'changes') return 'back'
  if (s.status === 'accepted') return s.startedAt ? 'way' : 'todo'
  return 'new'
}

export function subtaskLane(t: Pick<MktSubtask, 'status' | 'startedAt'>): Lane {
  if (t.status === 'approved') return 'done'
  if (t.status === 'ready') return 'ok'
  if (t.status === 'revising') return 'back'
  return t.status === 'todo' ? 'new' : t.startedAt ? 'way' : 'todo'
}

/** What a project is before its stages run, or once they do not. */
const BEFORE: Partial<Record<MktProject['status'], [Lane, string?]>> = {
  minutes: ['todo', 'Draft'], waiting_pic: ['ok'], changes: ['back'], approved: ['todo'], planning: ['todo'],
  paused: ['off'], cancelled: ['off', 'Cancelled'], done: ['done'],
}

/** A task's state — its stage now's — or a product project's, which has deliverables instead. */
export function taskStand(p: MktProject, stages: readonly MktStage[], now: Date): Stand {
  if (isSeries(p) && p.status === 'active') return standOf({ lane: 'off', says: p.recur?.status === 'paused' ? 'Paused' : p.recur?.status === 'ended' ? 'Ended' : 'Repeats' }, now)
  const before = BEFORE[p.status]
  if (before) return standOf({ lane: before[0], says: before[1] }, now)
  const s = stages.find(x => x.idx === p.cur)
  if (!s) return standOf({ lane: 'way', due: p.dueOn }, now)
  return standOf({ lane: stageLane(s), part: s.idx / stages.length, due: heldTo(s), plan: s.dueOn, came: s.enteredAt }, now)
}

/** One of a recurring task's runs, as its own page says it; one whose day has not come is Scheduled. */
export function runStand(r: { status: MktProject['status']; startsOn: string | null; cur: number; now: Pick<MktStage, 'status' | 'startedAt' | 'enteredAt' | 'dueOn' | 'dayOn'> | null }, stages: number, today: string, now: Date): Stand {
  if (r.status === 'cancelled') return standOf({ lane: 'off', says: 'Skipped' }, now)
  const before = BEFORE[r.status]
  if (before) return standOf({ lane: before[0], says: before[1] }, now)
  if (!r.now || (r.startsOn && today && r.startsOn > today)) return standOf({ lane: 'off', says: 'Scheduled' }, now)
  return standOf({ lane: stageLane(r.now), part: r.cur / Math.max(1, stages), due: heldTo(r.now), plan: r.now.dueOn, came: r.now.enteredAt }, now)
}

/** A sub-task's way is Accepted, Delivered, Review: begun, it has passed the first of them. Passed on, it is new to whoever
 * has it now. */
export const subtaskStand = (t: MktSubtask, now: Date): Stand =>
  standOf({ lane: subtaskLane(t), part: 1 / 3, due: heldTo(t), plan: t.dueOn, came: t.givenAt ?? t.createdAt }, now)
