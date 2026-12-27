import { redirect } from 'next/navigation'
import { requireAuth, requirePage } from '@/lib/auth'
import { readAdsFeed } from '@/lib/marketing/ads-server'
import { slimFeed } from '@/lib/marketing/ads-feed'
import { readOutlets } from '@/lib/marketing/outlets-server'
import { readAdsAgain } from '@/lib/marketing/performance-actions'
import { leadsTo, markOf, pageDays, PERF_MONTHS } from '@/lib/marketing/performance-days'
import { readSocial } from '@/lib/marketing/social-server'
import { addMonths } from '@/lib/marketing/board'
import { officeToday } from '@/lib/office-time'
import { opensPage } from '@/lib/page-tabs'
import { startRead } from '@/lib/start-read'
import Overview from '@/components/mkt/perf/Overview'

export const dynamic = 'force-dynamic'

type Query = { days?: string; m?: string; show?: string }

/**
 * Performance › Overview (Marketing View v2, 2026-12-27 — note 13). The page stands at once and its parts come as they are
 * read: the outlets' money from the report's rows, the ads and the posts from Meta. Everybody's in Marketing until its box is
 * unticked (People › Permissions); its three cards are the other pages' — one that is closed has none here, and is not read.
 */
export default async function PerformanceOverviewPage({ searchParams }: { searchParams: Promise<Query> }) {
  const [q, { tabs }] = await Promise.all([searchParams, requireAuth()])
  const elsewhere = leadsTo(q, officeToday(), page => opensPage(tabs, page))
  if (elsewhere) redirect(elsewhere)
  await requirePage('/marketing/performance')
  const page = await pageDays(q.days, PERF_MONTHS.sales)
  const { from, to } = page.span
  // Its cards show the ads and the posts of the days alone, so Meta is asked for their months and no others — none before the
  // first its own pages go back to.
  const [first, month] = [addMonths(page.today, -PERF_MONTHS.meta), addMonths(page.days.from, 0)]
  const near = month > first ? month : first
  const ads = opensPage(tabs, '/marketing/performance/ads') ? readAdsFeed(near, page.today, to, from) : null
  const social = opensPage(tabs, '/marketing/performance/social') ? readSocial(near, to, page.today) : null
  const products = opensPage(tabs, '/marketing/performance/products')
  const outlets = readOutlets(from, to)
  return (
    <Overview
      {...page}
      near={near === first || !(ads || social) ? null : near}
      outlets={startRead(outlets.then(got => (got.ok && !products ? { ...got, goods: null } : got)))}
      ads={ads && startRead(ads.then(slimFeed))}
      social={social && startRead(social)}
      products={products}
      read={startRead(Promise.all([outlets, ads, social]).then(([o, ...meta]) => markOf(...meta.flatMap(x => x ?? []), ...(o.ok ? [o] : []))))}
      onAgain={readAdsAgain}
    />
  )
}
