import 'server-only'
import { after } from 'next/server'
import { unstable_cache } from 'next/cache'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { pages } from '@/lib/leads/ad-spend-server'
import { daysOf, mergeSpend, spendRanges, type SpendRow } from './spend-merge'

/**
 * The report's ad spend read from Meta when the report opens (2026-12-10, the owner picked "打开报告时直接向 Meta 读" so DC's
 * spend reads as the CRM's Insight does): each branch's ad accounts, day by day, with `META_SYSTEM_USER_TOKEN` (never
 * leaves the server). Kept in Next's data cache like the CRM's figures — the days up to three days ago for an hour, the
 * last three days (today still running, Meta still revising) for 10 minutes — and answered stale-while-revalidate, so
 * only the very first open waits for Meta. A campaign named PNG is left out (`leftOut`: the owner, 2026-12-10, "png 不算在内").
 * Read at campaign level for that; the database's fallback days are per account and still hold them.
 *
 * A read that does not come back in time (the first open of the day: about 6 s for every account's year) is not waited
 * for: those days keep the figures the database has (`lead_ad_spend`, Lead View's copy) and the read carries on behind
 * the answer (after()) so the next open has it. An account Meta refuses keeps the database's figures too.
 */

const WAIT_MS = { recent: 4000, old: 2500 } as const
const KEEP_S = { recent: 600, old: 3600 } as const

/** One account's spend a day over [since, until], its PNG campaigns left out (`leftOut`). Throws when Meta refuses. */
async function accountDays(account: string, since: string, until: string, token: string): Promise<SpendRow[]> {
  const range = encodeURIComponent(JSON.stringify({ since, until }))
  const got = await pages<{ campaign_name?: string; spend?: string; date_start?: string }>(
    `https://graph.facebook.com/${GRAPH_VERSION}/act_${account}/insights?level=campaign&fields=campaign_name,spend&time_increment=1&limit=500&time_range=${range}`,
    token, fetch)
  // Thrown, so the data cache keeps nothing and the next open asks Meta again.
  if (!got.ok) throw new Error(got.reason)
  return daysOf(account, got.rows)
}

function keepGoing(p: Promise<unknown>) {
  try { after(p) } catch { /* outside a request: it just runs */ }
}

/** `null` when the read did not finish in `ms` (it carries on behind the answer) or Meta refused. */
function inTime<T>(p: Promise<T>, ms: number): Promise<T | null> {
  keepGoing(p.catch(() => undefined))
  return Promise.race([p.catch(() => null), new Promise<null>((res) => setTimeout(() => res(null), ms))])
}

/**
 * The database's spend rows with Meta's in their place wherever Meta answered in time: for an account and a stretch of
 * days read, Meta's days replace the database's.
 */
export async function liveSpend(dbRows: SpendRow[], accounts: string[], from: string, today: string): Promise<SpendRow[]> {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const ids = [...new Set(accounts)].filter((a) => /^\d{1,24}$/.test(a)).sort()
  if (!token || !ids.length) return dbRows
  const reads = spendRanges(from, today).flatMap((r) => ids.map(async (a) => {
    const cached = unstable_cache(() => accountDays(a, r.since, r.until, token), ['report-spend-v2', a, r.since, r.until], { revalidate: KEEP_S[r.kind] })
    return { a, since: r.since, until: r.until, rows: await inTime(cached(), WAIT_MS[r.kind]) }
  }))
  return mergeSpend(dbRows, await Promise.all(reads))
}
