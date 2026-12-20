import 'server-only'
import { unstable_cache } from 'next/cache'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { adBatches } from './ads'
import { parseStatusBatch } from './ad-status'

/**
 * Each ad's effective_status from Ads Manager (Insight › By ad's Running / Paused / Deleted, 2026-12-10), with the system
 * user's token (META_SYSTEM_USER_TOKEN, the CRM's). Graph's Batch API, 50 ads a call (`?ids=` is refused since v26). An ad on
 * an account the system user does not have is left out — the screen estimates it. Read only; kept 1 minute per set of
 * ads (production is Vercel, where the data cache works), so opening Insight does not ask Meta each time (2026-12-10: 15 min → 1 min plus Refresh status, `refreshAdStatuses`; the owner asked for 10 s, taken down so the CRM's ad figures on the same token never meet Meta's rate limit). Never throws.
 */
async function askStatuses(ids: string[]): Promise<Record<string, string>> {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  if (!token) return {}
  const out: Record<string, string> = {}
  await Promise.all(adBatches(ids).map(async batch => {
    try {
      const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000), cache: 'no-store',
        body: new URLSearchParams({ batch: JSON.stringify(batch.map(id => ({ method: 'GET', relative_url: `${id}?fields=effective_status` }))), include_headers: 'false' }),
      })
      if (res.ok) Object.assign(out, parseStatusBatch(batch, await res.json()))
    } catch { /* Meta not reached: every ad of this batch is estimated */ }
  }))
  return out
}

export const AD_STATUS_TAG = 'lead-ad-status'

const cached = unstable_cache(askStatuses, ['lead-ad-status-v1'], { revalidate: 60, tags: [AD_STATUS_TAG] })

export async function readAdStatuses(ids: string[]): Promise<Record<string, string>> {
  const clean = [...new Set(ids.filter(id => /^[0-9]{5,30}$/.test(id)))].sort()
  if (!clean.length) return {}
  try { return await cached(clean) } catch { return {} }
}
