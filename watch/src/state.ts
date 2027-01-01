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

/** How a place stands after its last answer. */
export interface Standing {
  place: Place
  down: boolean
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
  place, down: false, fails: 0, oks: 0, firstFail: null, firstOk: null, lastOk: null, lastOkMs: null, answer: null, build: null, buildAt: null,
})

/** One more answer: how the place stands now, and whether that answer turned it. */
export function step(was: Standing, answer: Answer, at: number): { now: Standing; turned: 'down' | 'up' | null } {
  if (!answer.ok) {
    const fails = was.fails + 1
    const down = was.down || fails >= FAILS_TO_DOWN
    return {
      now: { ...was, answer, down, fails, firstFail: was.fails ? was.firstFail : at, oks: 0, firstOk: null },
      turned: down && !was.down ? 'down' : null,
    }
  }
  const oks = was.oks + 1
  const down = was.down && oks < OKS_TO_UP
  const newBuild = answer.build !== undefined && answer.build !== was.build
  return {
    now: {
      ...was, answer, down, oks, firstOk: was.oks ? was.firstOk : at, fails: 0, firstFail: null, lastOk: at, lastOkMs: answer.ms,
      ...(newBuild ? { build: answer.build!, buildAt: was.build === null ? null : at } : {}),
    },
    turned: was.down && !down ? 'up' : null,
  }
}
