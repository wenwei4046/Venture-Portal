import 'server-only'
import { EVERY } from './connection-list'
import { door } from './door'
import { JOBS, type JobKey, type JobStep, type StepKey } from './job-list'

/**
 * A job says to the watch outside Venture that it ran, and how each of its steps went (`.claude/rules/portal-wide/system-health.md` ›
 * THE JOBS SAY THAT THEY RAN): the crons of vercel.json, and the two hourly looks (connections.ts, pages.ts). The same way goes what the
 * server could not finish (faults.ts). Nothing else.
 *
 * The job comes first: it does what it did, in its order, and answers what it answered. Said at its end, two seconds at the most and a
 * second try within them, and whatever becomes of that is nobody's trouble: nothing thrown, nothing asked of the database.
 */
const TIMEOUT_MS = 2_000
const AGAIN_MS = 250
const CODE = /^[\w-]{1,40}$/

/** What an error is called: the database's or PostgREST's code, or a word of ours. Never what it says: that carries customers' and the database's words. */
export function codeOf(error: unknown): string {
  const { code, name, message, cause } = Object(error) as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown }
  for (const one of [error, code, (Object(cause) as { code?: unknown }).code]) if (typeof one === 'string' && CODE.test(one)) return one
  if (name === 'TimeoutError' || name === 'AbortError') return 'timeout'
  return typeof message === 'string' && /\bfetch failed\b/.test(message) ? 'unreachable' : 'failed'
}

export interface Run<J extends JobKey> {
  /**
   * Waits for a step and hands on whatever it answers or throws. Wrong is what throws, what answers with an `error` as the database
   * does, or what `bad` calls so.
   */
  step<T>(key: StepKey<J>, work: PromiseLike<T>, bad?: (got: T) => unknown): Promise<T>
  /** For a step that gives up without a word: what it calls as it does. */
  wrong(key: StepKey<J>): (error: unknown) => void
  /** For what only the job can tell: `ok`, a code, or `skipped` — there was nothing for it to do, which says nothing of it. */
  say(key: StepKey<J>, how: string): void
  /** Says it. The last thing a job does. A step it never came to was not done: nobody may take it for well. */
  done(): Promise<void>
}

/** What the watch takes (watch/src/jobs.ts › Report). What is optional the hourly looks have alone (connections.ts, pages.ts). */
export interface Report {
  job: string
  began: number
  ms: number
  steps: Record<string, string>
  once: string[]
  names?: Record<string, string>
  notes?: Record<string, string>
  ring?: Record<string, string>
  quiet?: Record<string, number>
  /** What it leaves out is not gone: it is as it was. */
  same?: true
}

export const hand = (said: Report): Promise<void> => send('jobs', { ...said, every: EVERY })

/** Said, or not: two seconds, and nothing of it is thrown. */
export async function send(what: 'jobs' | 'faults', said: object): Promise<void> {
  const open = door()
  if (!open) return
  const until = Date.now() + TIMEOUT_MS
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const report = JSON.stringify(said)
  // Once more where the way there broke: an hourly job is late once one report of its is lost. The watch knows a run by when it began.
  for (const last of [false, true]) {
    try {
      const res = await fetch(`${open.feed}/${what}`, {
        method: 'POST',
        headers: { ...open.key, 'Content-Type': 'application/json' },
        body: report,
        // Sent on to a sign-in page, the key was not taken: it is not carried there.
        redirect: 'manual',
        cache: 'no-store',
        signal,
      })
      await res.body?.cancel()
      if (res.ok) return
      console.warn(`[system-health] the watch did not take a report: ${res.status}`)
      if (res.status < 500) return
    } catch (error) {
      console.warn(`[system-health] the watch did not answer a report: ${error instanceof Error ? error.name : 'unknown'}`)
    }
    if (last || Date.now() + AGAIN_MS >= until) return
    await new Promise(go => setTimeout(go, AGAIN_MS))
  }
}

export function begin<J extends JobKey>(job: J): Run<J> {
  const began = Date.now()
  const all = Object.entries(JOBS[job].steps as Readonly<Record<string, JobStep>>)
  // What is tried once was not tried where the job never came to it: nothing of it is lost, and the step before it says what was wrong.
  const steps: Record<string, string> = Object.fromEntries(all.map(([key, step]) => [key, step.once ? 'skipped' : 'not-reached']))
  // The first thing that goes wrong with a step is what it is told by.
  const note = (key: string, how: string) => {
    if (steps[key] === 'not-reached' || steps[key] === 'skipped' || (steps[key] === 'ok' && how !== 'skipped')) steps[key] = how
  }
  return {
    async step(key, work, bad = got => (got as { error?: unknown } | null)?.error) {
      try {
        const got = await work
        const error = bad(got)
        note(key, error ? codeOf(error) : 'ok')
        return got
      } catch (error) {
        note(key, codeOf(error))
        throw error
      }
    },
    wrong: key => error => note(key, codeOf(error)),
    say: note,
    done: () => hand({ job, began, ms: Date.now() - began, steps, once: all.filter(([, step]) => step.once).map(([key]) => key) }),
  }
}
