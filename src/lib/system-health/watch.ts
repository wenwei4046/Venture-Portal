import 'server-only'
import { WATCH_URL } from '@/lib/watch/config'
import { readSaid, type Reading } from './reading'

/**
 * The one place in the portal's server that asks the watch outside Venture anything (`.claude/rules/portal-wide/system-health.md`),
 * and the System Health page alone asks it: one GET of its /feed, each time that page is opened, by somebody it opened to.
 *
 * It can only read. The key is the portal's own service token of Cloudflare Access — not the one Claude reads with — and stays on
 * the server: two secrets of Vercel's, never logged, never sent to a browser, never in an error. Whatever goes wrong is an answer
 * too: the portal runs the same with the watch broken, slow, or not there.
 */

/** Asked once, and not waited for longer, its whole answer included. */
const TIMEOUT_MS = 3_000
/** Many times what fifty problems take: past it, it is not the watch that answers. */
const MOST = 1_000_000

/** Access and the Worker say no with these, or send to a sign-in page (0: a browser's way to say it was sent on). */
const notTaken = (status: number) => status === 401 || status === 403 || status === 0 || (status >= 300 && status < 400)

/** The watch's own page, for when Venture is down and this one cannot open. */
export const WATCH_PAGE = WATCH_URL && `${WATCH_URL}/status`

export async function readWatch(): Promise<Reading> {
  const at = Date.now()
  const id = process.env.WATCH_FEED_CLIENT_ID?.trim()
  const secret = process.env.WATCH_FEED_CLIENT_SECRET?.trim()
  if (!WATCH_URL || !id || !secret) return { at, state: 'unset' }
  try {
    const res = await fetch(`${WATCH_URL}/feed`, {
      headers: { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret },
      // Sent on to a sign-in page, the key was not taken: it is not carried there.
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status !== 200) {
      await res.body?.cancel()
      console.warn(`[system-health] the watch answered ${res.status}`)
      return { at, state: notTaken(res.status) ? 'refused' : 'silent' }
    }
    const body = await res.text()
    const said = body.length > MOST ? null : readSaid(body, at)
    if (said) return { at, state: 'said', said }
    console.warn('[system-health] what answered is not the watch')
  } catch (error) {
    console.warn(`[system-health] the watch did not answer: ${error instanceof Error ? error.name : 'unknown'}`)
  }
  return { at, state: 'silent' }
}
