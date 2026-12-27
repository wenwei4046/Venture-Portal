import 'server-only'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { isBranding } from './overview'

/**
 * Lead View › Overview's ad spend (2026-11-17): the ad accounts the system user can read and each one's spend per day,
 * Lead funnel / Branding by the campaign's objective, from Meta's insights with `META_SYSTEM_USER_TOKEN`. Never throws:
 * what Meta refuses comes back as words. The token never leaves the server.
 */

export interface MetaAccount { accountId: string; name: string }
export interface SpendDay { accountId: string; day: string; funnel: number; branding: number }
export type SpendRead = { ok: true; accounts: MetaAccount[]; rows: SpendDay[]; refused: string[] } | { ok: false; reason: string }

type Page<T> = { data?: T[]; paging?: { next?: string }; error?: { message?: string; code?: number; is_transient?: boolean } }

/** Meta's rate limits: the app's (4), a user's (17), a Page's (32), the application's and a call's (341, 613), each kind of business use's (800xx). */
const isBusy = (code = 0) => [4, 17, 32, 341, 613].includes(code) || (code >= 80000 && code < 80100)

/** `passing`: Meta was busy, had a fault of its own (1, 2) or did not answer — asked later it may; a permission it wants stays wanted. */
export async function pages<T>(url: string, token: string, fetchImpl: typeof fetch, max = 20): Promise<{ ok: true; rows: T[] } | { ok: false; reason: string; passing: boolean }> {
  const rows: T[] = []
  let next: string | undefined = url
  for (let i = 0; next && i < max; i++) {
    let body: Page<T>
    try {
      const res = await fetchImpl(next, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) })
      body = (await res.json()) as Page<T>
    } catch {
      return { ok: false, reason: 'Meta did not answer.', passing: true }
    }
    if (body.error) {
      const { code, is_transient } = body.error
      const busy = isBusy(code)
      return {
        ok: false, passing: busy || is_transient === true || code === 2 || (code === 1 && is_transient !== false),
        reason: busy ? 'Meta says it is busy — try again in a few minutes.' : body.error.message || 'Meta refused the request.',
      }
    }
    rows.push(...(body.data ?? []))
    next = body.paging?.next
  }
  return { ok: true, rows }
}

/** Every day of [from, to] (YYYY-MM-DD). */
function days(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400; t += 864e5) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

/** The accounts and their days in [from, to]; a day Meta has no row for reads 0, so the cache knows it was asked. */
export async function readAdSpend(from: string, to: string, token: string | undefined, fetchImpl: typeof fetch = fetch, skip: ReadonlySet<string> = new Set()): Promise<SpendRead> {
  if (!token) return { ok: false, reason: 'Meta is not connected on this server (no system user token).' }
  const base = `https://graph.facebook.com/${GRAPH_VERSION}`
  const listed = await pages<{ account_id?: string; name?: string }>(`${base}/me/adaccounts?fields=name,account_id&limit=200`, token, fetchImpl)
  if (!listed.ok) return { ok: false, reason: listed.reason }
  const accounts = listed.rows.filter(a => typeof a.account_id === 'string' && /^\d{1,24}$/.test(a.account_id))
    .map(a => ({ accountId: a.account_id as string, name: String(a.name ?? '') }))
  const range = encodeURIComponent(JSON.stringify({ since: from, until: to }))
  const rows: SpendDay[] = []
  const refused: string[] = []
  // A hidden account (Overview › Ad accounts › Hide) is still listed — its name kept — but its spend is not asked.
  for (const a of accounts) {
    if (skip.has(a.accountId)) continue
    const got = await pages<{ objective?: string; spend?: string; date_start?: string }>(
      `${base}/act_${a.accountId}/insights?level=campaign&fields=objective,spend&time_increment=1&limit=500&time_range=${range}`, token, fetchImpl)
    if (!got.ok) { refused.push(`${a.name || a.accountId}: ${got.reason}`); continue }
    const byDay = new Map(days(from, to).map(d => [d, { funnel: 0, branding: 0 }]))
    for (const r of got.rows) {
      const d = byDay.get(String(r.date_start ?? ''))
      const n = Number(r.spend)
      if (!d || !Number.isFinite(n) || n <= 0) continue
      if (isBranding(r.objective)) d.branding += n
      else d.funnel += n
    }
    for (const [day, v] of byDay) rows.push({ accountId: a.accountId, day, funnel: Math.round(v.funnel * 100) / 100, branding: Math.round(v.branding * 100) / 100 })
  }
  return { ok: true, accounts, rows, refused }
}
