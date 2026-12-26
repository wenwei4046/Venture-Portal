import { cookies } from 'next/headers'
import { requireActionOn, requirePage } from '@/lib/auth'
import { MKT_ADS_COLS_COOKIE } from '@/lib/marketing-view'
import { readAdsFeed } from '@/lib/marketing/ads-server'
import { readOutlets } from '@/lib/marketing/outlets-server'
import { readAdsAgain } from '@/lib/marketing/performance-actions'
import { markOf, pageDays, PERF_MONTHS } from '@/lib/marketing/performance-days'
import { startRead } from '@/lib/start-read'
import Ads from '@/components/mkt/perf/Ads'

export const dynamic = 'force-dynamic'

/** Performance › Ads (Marketing View v2, 2026-12-27 — note 13): from ad to sale, outlet by outlet, and the ads themselves, as
 * Meta gives them — read-only: what may change them is Lead Gen OS. The managers'. */
export default async function AdsPage({ searchParams }: { searchParams: Promise<{ days?: string; ad?: string }> }) {
  await requirePage('/marketing/performance/ads')
  await requireActionOn('/marketing/performance/ads', 'marketing', 'manage')
  const [q, kept] = await Promise.all([searchParams, cookies()])
  const page = await pageDays(q.days, PERF_MONTHS.meta)
  const { from, to } = page.span
  const [outlets, ads] = [readOutlets(from, to), readAdsFeed(from, page.today, to)]
  return (
    <Ads
      {...page}
      ad={typeof q.ad === 'string' ? q.ad : ''}
      cols={kept.get(MKT_ADS_COLS_COOKIE)?.value ?? ''}
      outlets={startRead(outlets.then(got => (got.ok ? { ok: true as const, outlets: got.outlets, sellers: [], noOrders: got.noOrders, readAt: got.readAt } : got)))}
      ads={startRead(ads)}
      read={startRead(Promise.all([outlets, ads]).then(([o, a]) => markOf(a, ...(o.ok ? [o] : []))))}
      onAgain={readAdsAgain}
    />
  )
}
