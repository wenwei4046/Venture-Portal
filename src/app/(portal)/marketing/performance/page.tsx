import { mayActOn, requirePage } from '@/lib/auth'
import { officeToday } from '@/lib/office-time'
import { monthRange } from '@/lib/marketing/performance'
import { readAds } from '@/lib/marketing/performance-server'
import Performance from '@/components/mkt/performance/Performance'
import { readMonthPosts } from './_lib/posts-read'

export const dynamic = 'force-dynamic'

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')

/** Performance (2026-12-24): a month of the brands' posts and, for Marketing's managers, of their ads, as Meta counts them. */
export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ m?: string | string[]; show?: string | string[] }> }) {
  await requirePage('/marketing/performance')
  const [q, manage] = await Promise.all([searchParams, mayActOn('/marketing/performance', 'marketing', 'manage')])
  const range = monthRange(one(q.m), officeToday())
  // The ads' money is the manager's, as Analysis is.
  if (one(q.show) === 'ads' && manage) {
    const { ads, refused } = await readAds(range.from, range.to)
    return <Performance show="ads" range={range} manage ads={ads} refused={refused} />
  }
  const { posts, refused } = await readMonthPosts(range)
  return <Performance show="posts" range={range} manage={manage} posts={posts} refused={refused} />
}
