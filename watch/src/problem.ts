import type { Why } from './check'
import type { Place } from './places'
import type { NoticeRow } from './store'

/** What a place answered instead of the right thing, and the minute it first did. */
export interface Saw {
  at: number
  why: Why
  status?: number
  code?: string
}

export interface Part {
  place: Place
  /** This time: a place that came back and fell again within its problem starts afresh, and `saw` keeps what was before. */
  startedAt: number
  endedAt: number | null
  saw: Saw[]
  lastOk: number | null
  lastOkMs: number | null
}

/** One outage, as the page, the phone and the prompt all read it. */
export interface Problem {
  id: number
  startedAt: number
  openedAt: number
  endedAt: number | null
  closedAt: number | null
  build: string | null
  buildAt: number | null
  parts: Part[]
  /** What the phones were told of it, oldest first. */
  notices: NoticeRow[]
}

export const placesOf = (problem: Problem): Place[] => problem.parts.map((p) => p.place)
export const partsDown = (problem: Problem): Part[] => problem.parts.filter((p) => p.endedAt === null)
export const stillDown = (problem: Problem): Place[] => partsDown(problem).map((p) => p.place)

/** The last time the phone rang because something had stopped. */
export const lastRing = (problem: Problem): NoticeRow | undefined => problem.notices.filter((n) => n.kind === 'down').at(-1)

/** 收到 answers for what had stopped by then. What stops afterwards rings again, and waits for a 收到 of its own. */
export function isSeen(problem: Problem): boolean {
  const ring = lastRing(problem)
  return ring !== undefined && problem.notices.some((n) => n.id >= ring.id && n.seen_at !== null)
}

/** What else was down while this problem went on, in problems of their own. */
export function beside(problem: Problem, all: readonly Problem[]): Part[] {
  const mine = placesOf(problem)
  return all.filter((o) => o.id !== problem.id).flatMap((o) => o.parts)
    .filter((p) => !mine.includes(p.place) && p.startedAt < (problem.endedAt ?? Infinity) && (p.endedAt ?? Infinity) > problem.startedAt)
    .sort((a, b) => a.startedAt - b.startedAt)
}
