import { mayActOn, requirePage } from '@/lib/auth'
import { officeDay, officeToday } from '@/lib/office-time'
import { indexBoard } from '@/lib/marketing/board'
import { contentPosts } from '@/lib/marketing/contents'
import { monthRange, postRows, type KnownPost } from '@/lib/marketing/performance'
import { readAds, readPosts } from '@/lib/marketing/performance-server'
import { readBoard, readContents } from '@/lib/marketing/server'
import Performance from '@/components/mkt/performance/Performance'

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
  const [board, book, meta] = await Promise.all([readBoard(range), readContents(), readPosts(range.from, range.to)])
  const ix = indexBoard(board)
  const known: KnownPost[] = [
    ...board.dates.flatMap(d => {
      const p = d.posted?.link ? board.projects.find(x => x.id === d.project) : undefined
      return p && d.posted ? [{ url: d.posted.link, day: d.day, title: p.title, track: p.trackId, code: null, brand: ix.sub(p.sub)?.name ?? '' }] : []
    }),
    ...contentPosts(book, at => officeDay(at).format('YYYY-MM-DD')),
  ]
  return <Performance show="posts" range={range} manage={manage} posts={postRows(meta.posts, known, range.from, range.to)} refused={meta.refused} insights={meta.insights} />
}
