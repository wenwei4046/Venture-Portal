import type { Answer } from './check'
import type { Place } from './places'

/** Two missed answers in a row, and it is down. One is a hiccup. */
export const FAILS_TO_DOWN = 2
/** Three good answers in a row, and it is back. */
export const OKS_TO_UP = 3
/** Nobody pressed 收到 this long after the phone rang: it rings once more. Once. */
export const REMIND_AFTER = 15 * 60_000
/** What stops within this long of a problem's start is the same problem: a database's machine takes the sign-in with it. */
export const SAME_PROBLEM = 10 * 60_000

/** Nothing asked for longer than this: the watch itself stood still. */
const STILL = 5 * 60_000

/** No look for this long, and it is the watch that has stopped: how Venture is now it does not know. */
const QUIET = 3 * 60_000
export const isQuiet = (looked: number | null, now: number) => looked === null || now - looked > QUIET

/** How a place stands after its last answer. */
export interface Standing {
  place: Place
  down: boolean
  askedAt: number | null
  fails: number
  oks: number
  firstFail: number | null
  firstOk: number | null
  lastOk: number | null
  lastOkMs: number | null
  answer: Answer | null
  /** The web's: the portal's build that last answered, and when it took over from another (null: it was there from the start). */
  build: string | null
  buildAt: number | null
}

/** A place nobody has asked yet is taken to be up. */
export const unasked = (place: Place): Standing => ({
  place, down: false, askedAt: null, fails: 0, oks: 0, firstFail: null, firstOk: null, lastOk: null, lastOkMs: null, answer: null, build: null, buildAt: null,
})

/**
 * How a place stands after one more answer. A miss before the watch stood still and one after it may be two hiccups hours apart: the
 * second counts half, and the time begins again with it. Not for nothing, though: a watch that only looks seldom must still ring.
 */
export function step(was: Standing, answer: Answer, at: number): Standing {
  if (!answer.ok) {
    const goesOn = was.fails > 0 && at - (was.askedAt ?? at) <= STILL
    const fails = was.fails + (goesOn || !was.fails ? 1 : 0.5)
    return { ...was, answer, askedAt: at, down: was.down || fails >= FAILS_TO_DOWN, fails, firstFail: goesOn ? was.firstFail : at, oks: 0, firstOk: null }
  }
  const oks = was.oks + 1
  const newBuild = answer.build !== undefined && answer.build !== was.build
  return {
    ...was, answer, askedAt: at, down: was.down && oks < OKS_TO_UP, oks, firstOk: was.oks ? was.firstOk : at, fails: 0, firstFail: null, lastOk: at, lastOkMs: answer.ms,
    ...(newBuild ? { build: answer.build!, buildAt: was.build === null ? null : at } : {}),
  }
}
