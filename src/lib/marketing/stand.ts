// Where a piece of work stands, said one way on every page of the new look (Marketing View v2, 2026-12-26 — notes 05 and
// 06; the prototype's `read()`): a task, a sub-task and one stage of a task. Accept, then Start: Assigned → Pending →
// On the way → Approval (or Changes) → Done. Days late come before anything else, then a stage nobody accepted within
// four working hours — the two reds; every state has its own sign and colour. Pure.

import { ACCEPT_HOURS, isSeries, workingHours, type MktProject, type MktStage, type MktSubtask } from './board'
import { lateDays } from './flow'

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
  /** Whole days past due. */
  late: number
  /** What the status column sorts by: the reds first, the finished last. */
  rank: number
}

const LANES: Record<Lane, StandLook> = {
  new: { says: 'Assigned', sign: 'inbox', tone: 'ink' },
  todo: { says: 'Pending', sign: 'empty', tone: 'grey' },
  way: { says: 'On the way', sign: 'ring', tone: 'run' },
  back: { says: 'Changes', sign: 'back', tone: 'redo' },
  ok: { says: 'Approval', sign: 'stamp', tone: 'wait' },
  done: { says: 'Done', sign: 'tick', tone: 'done' },
  off: { says: 'Paused', sign: 'date', tone: 'grey' },
}
const RANK: Record<Lane, number> = { ok: 2, back: 3, new: 4, todo: 5, way: 6, off: 7, done: 8 }
const NONE: ReadonlySet<string> = new Set()

export function standOf(
  { lane, says, part = 0, due = null, came = null }: { lane: Lane; says?: string; part?: number; due?: string | null; came?: string | null },
  now: Date,
): Stand {
  const own = says ? { ...LANES[lane], says } : LANES[lane]
  const rest = { lane, own, part: Math.max(12, Math.min(100, Math.round(part * 100))) }
  const late = lane === 'done' || lane === 'off' ? 0 : lateDays(due, now)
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
  return standOf({ lane: stageLane(s), part: s.idx / stages.length, due: s.dueOn, came: s.enteredAt }, now)
}

/** One of a recurring task's runs, as its own page says it; one whose day has not come is Scheduled. */
export function runStand(r: { status: MktProject['status']; startsOn: string | null; cur: number; now: Pick<MktStage, 'status' | 'startedAt' | 'enteredAt' | 'dueOn'> | null }, stages: number, today: string, now: Date): Stand {
  if (r.status === 'cancelled') return standOf({ lane: 'off', says: 'Skipped' }, now)
  const before = BEFORE[r.status]
  if (before) return standOf({ lane: before[0], says: before[1] }, now)
  if (!r.now || (r.startsOn && today && r.startsOn > today)) return standOf({ lane: 'off', says: 'Scheduled' }, now)
  return standOf({ lane: stageLane(r.now), part: r.cur / Math.max(1, stages), due: r.now.dueOn, came: r.now.enteredAt }, now)
}

/** A sub-task's way is Accepted, Delivered, Review: begun, it has passed the first of them. Passed on, it is new to whoever
 * has it now. */
export const subtaskStand = (t: MktSubtask, now: Date): Stand =>
  standOf({ lane: subtaskLane(t), part: 1 / 3, due: t.dueOn, came: t.givenAt ?? t.createdAt }, now)
