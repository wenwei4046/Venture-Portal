import { redirect } from 'next/navigation'
import { mayActOn, requirePage } from '@/lib/auth'
import { readAdsFeed } from '@/lib/marketing/ads-server'
import { slimFeed } from '@/lib/marketing/ads-feed'
import { readOutlets } from '@/lib/marketing/outlets-server'
import { oldAddress, pageDays, PERF_MONTHS } from '@/lib/marketing/performance-days'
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
  // The ads and the posts are asked of Meta half a year back at most.
  const meta = addMonths(page.today, -PERF_MONTHS.meta)
  const from = page.from > meta ? page.from : meta
  return (
    <Overview
      {...page}
      outlets={startRead(readOutlets(page.from))}
      ads={startRead(readAdsFeed(from, page.today).then(slimFeed))}
      social={startRead(readSocial(from, page.today))}
    />
  )
}
