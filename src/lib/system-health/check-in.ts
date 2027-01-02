import 'server-only'
import { door } from './door'
import { JOBS, PACES, type JobKey, type StepKey } from './job-list'

/**
 * A job says to the watch outside Venture that it ran, and how each of its steps went (`.claude/rules/portal-wide/system-health.md` ›
 * THE JOBS SAY THAT THEY RAN). The six crons and nothing else.
 *
 * The job comes first: it does what it did, in its order, and answers what it answered. Said once, at its end, two seconds at the most,
 * and whatever becomes of that is nobody's trouble: no second try, nothing thrown, nothing asked of the database.
 */
const TIMEOUT_MS = 2_000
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
  /** Says it. The last thing a job does. */
  done(): Promise<void>
}

export function begin<J extends JobKey>(job: J): Run<J> {
  const began = Date.now()
  const steps: Record<string, string> = Object.fromEntries(Object.keys(JOBS[job].steps).map(key => [key, 'skipped']))
  // The first thing that goes wrong with a step is what it is told by.
  const note = (key: string, how: string) => {
    if (steps[key] === 'skipped' || steps[key] === 'ok') steps[key] = how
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
    async done() {
      const open = door()
      if (!open) return
      try {
        const res = await fetch(`${open.feed}/jobs`, {
          method: 'POST',
          headers: { ...open.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ job, began, ms: Date.now() - began, steps, every: PACES }),
          // Sent on to a sign-in page, the key was not taken: it is not carried there.
          redirect: 'manual',
          cache: 'no-store',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        await res.body?.cancel()
        if (!res.ok) console.warn(`[system-health] the watch did not take a report: ${res.status}`)
      } catch (error) {
        console.warn(`[system-health] the watch did not answer a report: ${error instanceof Error ? error.name : 'unknown'}`)
      }
    },
  }
}
