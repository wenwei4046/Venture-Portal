import type { Why } from './check'
import type { Place } from './places'

/** What a place answered instead of the right thing, and the minute it first did. */
export interface Saw {
  at: number
  why: Why
  status?: number
  code?: string
}

export interface Part {
  place: Place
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
  seenAt: number | null
  build: string | null
  buildAt: number | null
  parts: Part[]
}

export const placesOf = (problem: Problem): Place[] => problem.parts.map((p) => p.place)
