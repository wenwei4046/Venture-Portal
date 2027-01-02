import 'server-only'
import type { Instrumentation } from 'next'
import { after } from 'next/server'
import { codeOf, send } from './check-in'
import { pageName } from './pages'

/**
 * What Venture's server could not finish — a page, a route, an action —, told to the watch as it happens (src/instrumentation.ts): which, by
 * its pattern, and the error's own name or code. Never the address, which has names and ids and a customer's link in it, and never a word of
 * the error. Many times, and it is a problem: that is the watch's to say (watch/src/faults.ts).
 */
const HOUR = 3_600_000
/** One server says no more than so many an hour: a version that breaks everywhere must not drown the watch. */
const MOST = 30
let told: number[] = []

/** Much of the portal throws on the database's own words, and the network's, in a plain Error: which of them they are, and not the words. */
const WORDS: readonly (readonly [RegExp, string])[] = [
  [/statement timeout|\btimed out\b/i, 'timeout'],
  [/schema cache|does not exist|permission denied for|violates .+ (constraint|policy)|invalid input syntax/i, 'database'],
]
/** An action throws to tell whoever pressed that they may not, or what is missing. That is no fault; these nobody means to say. */
const FAULT = /^((Type|Range|Reference|Syntax)Error|timeout|unreachable|database|E[A-Z_]+|UND_ERR_\w+|PGRST\w+|(?!42501)(08|22|23|42|53|54|57|XX)\w{3})$/

function faultCode(error: unknown): string {
  const code = codeOf(error)
  if (code !== 'failed' || !(error instanceof Error)) return code
  return WORDS.find(([words]) => words.test(error.message))?.[1] ?? (/^\w{1,40}$/.test(error.name) ? error.name : 'Error')
}

/** `/(portal)/fund-in/[id]/page` is the page `/fund-in/[id]`. */
const patternOf = (file: string) => file.replace(/\/(\([^/]*\)|@[^/]*)/g, '').replace(/\/(page|route)$/, '') || '/'

/** Never throws. */
export async function tellFault(error: unknown, method: string, { routePath, routeType, renderSource }: Parameters<Instrumentation.onRequestError>[2]): Promise<void> {
  // Only the first picture of it broke: the browser makes that part itself, and says so if it breaks there too (lib/use-page-crash.ts).
  if (renderSource === 'server-rendering') return
  // Pressed before its page was ready, a button is posted as a form: Next calls that the page's.
  const kind = routeType === 'route' ? 'route' : routeType === 'action' || method === 'POST' ? 'action' : 'page'
  const code = faultCode(error)
  if (kind === 'action' && !FAULT.test(code)) return
  const now = Date.now()
  told = told.filter(at => now - at < HOUR)
  if (told.length >= MOST) return
  told.push(now)
  const { digest } = Object(error) as { digest?: unknown }
  const sent = send('faults', {
    kind,
    name: pageName(patternOf(routePath)),
    code,
    digest: typeof digest === 'string' && /^\w{1,24}$/.test(digest) ? digest : null,
    build: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 9) ?? null,
  })
  // A page does not wait for this, and Vercel's server stops with the page. Outside a request Next waits itself.
  try { after(sent) } catch { /* as said */ }
  await sent
}
