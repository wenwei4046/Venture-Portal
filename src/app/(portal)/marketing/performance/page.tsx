import { redirect } from 'next/navigation'
import { mayActOn, requirePage } from '@/lib/auth'
import { readAdsFeed } from '@/lib/marketing/ads-server'
import { slimFeed } from '@/lib/marketing/ads-feed'
import { readOutlets } from '@/lib/marketing/outlets-server'
import { readAdsAgain } from '@/lib/marketing/performance-actions'
import { markOf, oldAddress, pageDays, PERF_MONTHS } from '@/lib/marketing/performance-days'
import { readSocial } from '@/lib/marketing/social-server'
import { addMonths } from '@/lib/marketing/board'
import { officeToday } from '@/lib/office-time'
import { startRead } from '@/lib/start-read'
import Overview from '@/components/mkt/perf/Overview'

export const dynamic = 'force-dynamic'

type Query = { days?: string; m?: string; show?: string }

/**
 * Performance › Overview (Marketing View v2, 2026-12-27 — note 13). The page stands at once and its parts come as they are
 * read: the outlets' money from the report's rows, the ads and the posts from Meta. What sells and what is spent is the
 * managers'; anybody else in Marketing is led to the posts.
 */
export default async function PerformanceOverviewPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requirePage('/marketing/performance')
  const [q, manage] = await Promise.all([searchParams, mayActOn('/marketing/performance', 'marketing', 'manage')])
  const old = oldAddress(q, officeToday())
  if (old) redirect(old)
  if (!manage) redirect('/marketing/performance/social')
  const page = await pageDays(q.days, PERF_MONTHS.sales)
  const { from, to } = page.span
  // Its cards show the ads and the posts of the days alone, so Meta is asked for their months and no others — none before the
  // first its own pages go back to.
  const [first, month] = [addMonths(page.today, -PERF_MONTHS.meta), addMonths(page.days.from, 0)]
  const near = month > first ? month : first
  const [outlets, ads, social] = [readOutlets(from, to), readAdsFeed(near, page.today, to), readSocial(near, to, page.today)]
  return (
    <Overview
      {...page}
      near={near === first ? null : near}
      outlets={startRead(outlets)}
      ads={startRead(ads.then(slimFeed))}
      social={startRead(social)}
      read={startRead(Promise.all([outlets, ads, social]).then(([o, a, p]) => markOf(a, p, ...(o.ok ? [o] : []))))}
      onAgain={readAdsAgain}
    />
  )
}
