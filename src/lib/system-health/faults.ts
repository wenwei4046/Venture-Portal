import 'server-only'
import type { Instrumentation } from 'next'
import { after } from 'next/server'
import { codeOf, send } from './check-in'
import { pageName } from './pages'

/**
 * What Venture's server could not finish — a page, a route, an action —, told to the watch as it happens (src/instrumentation.ts): which, by
 * its pattern, and the error's own name or code. Never the address, which has names and ids and a customer's link in it, and never a word of
 * the error. Again and again, and it is a problem: that is the watch's to say (watch/src/faults.ts).
 */
interface Fault {
  kind: 'page' | 'route' | 'action'
  name: string
  code: string
  digest: string | null
}
const SECOND = 1_000
/** In ten minutes one server says so much of one of them, and so much of all: what breaks all the time hides no other, and drowns nobody. */
const WHILE = 600 * SECOND
const EACH = 3
const ALL = 40
let told: { what: string; at: number }[] = []

/** The server stays up until it is said, and nobody waits for it: neither the page, nor whoever gets the 500. */
function meanwhile(sent: Promise<void>): Promise<void> {
  try {
    after(sent)
    return Promise.resolve()
  } catch {
    // A route that threw is no request of Next's any more, only of Vercel's (what `after` itself stands on).
    const platform = (globalThis as { [key: symbol]: { get?(): { waitUntil?(work: Promise<void>): void } | undefined } | undefined })[Symbol.for('@next/request-context')]?.get?.()
    if (!platform?.waitUntil) return sent
    platform.waitUntil(sent)
    return Promise.resolve()
  }
}

/** Never throws. */
async function tell({ kind, name, code, digest }: Fault): Promise<void> {
  const now = Date.now()
  const what = `${kind} ${code} ${name}`
  told = told.filter(t => now - t.at < WHILE)
  const same = told.filter(t => t.what === what)
  // Five parts of one page wait for the same broken answer, and it broke once.
  if (told.length >= ALL || same.length >= EACH || same.some(t => now - t.at < SECOND)) return
  told.push({ what, at: now })
  await meanwhile(send('faults', { kind, name, code, digest, build: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 9) ?? null }))
}

/** Much of the portal throws on the database's own words, and the network's, in a plain Error: which of them they are, and not the words. */
const WORDS: readonly (readonly [RegExp, string])[] = [
  [/statement timeout|\btimed out\b/i, 'timeout'],
  [/\bRetrying\b|connection (error|slots|terminated)|terminating connection|database system is/i, 'unreachable'],
  [/schema cache|does not exist|permission denied for|violates .+ (constraint|policy)|invalid input syntax/i, 'database'],
]
/** An action throws to tell whoever pressed that they may not, or what is missing. That is no fault; these nobody means to say. */
const FAULT = /^((Type|Range|Reference|Syntax)Error|timeout|unreachable|database|E[A-Z_]+|UND_ERR_\w+|PGRST\w+|(?!42501)(08|22|23|42|53|54|57|XX)\w{3})$/
/** A form nobody of ours sent: whoever scans the web posts such to any address. */
const NOT_OURS = /parse body as FormData/i

function faultCode(error: unknown): string {
  const code = codeOf(error)
  if (code !== 'failed' || !(error instanceof Error)) return code
  return WORDS.find(([words]) => words.test(error.message))?.[1] ?? (/^\w{1,40}$/.test(error.name) ? error.name : 'Error')
}

/** `/(portal)/fund-in/[id]/page` is the page `/fund-in/[id]`. */
const patternOf = (file: string) => file.replace(/\/(\([^/]*\)|@[^/]*)/g, '').replace(/\/(page|route)$/, '') || '/'

/** What Next hands over: whatever was thrown, and nobody caught. */
export async function tellFault(error: unknown, method: string, { routePath, routeType, renderSource }: Parameters<Instrumentation.onRequestError>[2]): Promise<void> {
  // Only the first picture of it broke: the browser makes that part itself, and says so if it breaks there too (lib/use-page-crash.ts).
  if (renderSource === 'server-rendering') return
  if (error instanceof Error && NOT_OURS.test(error.message)) return
  // Pressed before its page was ready, a button is posted as a form: Next calls that the page's.
  const kind = routeType === 'route' ? 'route' : routeType === 'action' || method === 'POST' ? 'action' : 'page'
  const code = faultCode(error)
  if (kind === 'action' && !FAULT.test(code)) return
  const { digest } = Object(error) as { digest?: unknown }
  await tell({ kind, name: pageName(patternOf(routePath)), code, digest: typeof digest === 'string' && /^\w{1,24}$/.test(digest) ? digest : null })
}

/**
 * For a route that catches what breaks and answers 500 by itself: nobody hears of that either. Meta's two webhooks: what they refuse, no
 * customer's message comes in by.
 */
export const heard = <A extends unknown[]>(name: string, route: (...args: A) => Promise<Response>) => async (...args: A): Promise<Response> => {
  const answer = await route(...args)
  if (answer.status >= 500) void tell({ kind: 'route', name, code: `answered-${answer.status}`, digest: null })
  return answer
}
