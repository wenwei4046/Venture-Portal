/**
 * How often Lead Gen OS may ask (2026-12-27): its pages read the CRM's leads every few minutes while somebody has one
 * open, and the database is a small machine the whole company works on (lib/mcp/turns.ts). So each route answers one
 * CRM at most `FEED_CALLS` times in any `FEED_WINDOW_MS`: a call a minute for each CRM is far under it, and a first
 * read of every lead, a page after a page, still goes through. Past it: 429 with how long to wait.
 *
 * Counted in this instance of the server alone, and nothing is written: several instances each count their own, so the
 * line is a brake on a caller gone wrong, not a quota.
 */
export const FEED_CALLS = 30
export const FEED_WINDOW_MS = 60_000

/** When each caller last asked, by what it asked for. */
export type Calls = Map<string, number[]>

/** Takes a turn, or says how many seconds until one is free. Pure: `calls` is the only thing it changes. */
export function takeTurn(calls: Calls, who: string, now: number, most: number = FEED_CALLS, windowMs: number = FEED_WINDOW_MS): { ok: true } | { ok: false; retryAfter: number } {
  const recent = (calls.get(who) ?? []).filter((at) => at > now - windowMs)
  if (recent.length >= most) {
    calls.set(who, recent)
    return { ok: false, retryAfter: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) }
  }
  calls.set(who, [...recent, now])
  return { ok: true }
}

const asked: Calls = new Map()

/** A turn for this route and CRM, on this server's own count. */
export const feedTurn = (what: string, now: number = Date.now()) => takeTurn(asked, what, now)
