import { requirePage } from '@/lib/auth'
import { readPostsAgain } from '@/lib/marketing/performance-actions'
import { markOf, pageDays, PERF_MONTHS } from '@/lib/marketing/performance-days'
import { readSocial } from '@/lib/marketing/social-server'
import { startRead } from '@/lib/start-read'
import SocialMedia from '@/components/mkt/perf/SocialMedia'

export const dynamic = 'force-dynamic'

/** Performance › Social Media (Marketing View v2, 2026-12-27 — note 13): the brands' posts on Facebook and Instagram, as Meta
 * counts them, each with the task that made it. Everybody's in Marketing until its box is unticked. */
export default async function SocialMediaPage({ searchParams }: { searchParams: Promise<{ days?: string; post?: string }> }) {
  await requirePage('/marketing/performance/social')
  const q = await searchParams
  const page = await pageDays(q.days, PERF_MONTHS.meta)
  const social = readSocial(page.span.from, page.span.to, page.today)
  return <SocialMedia {...page} post={typeof q.post === 'string' ? q.post : ''} social={startRead(social)} read={startRead(social.then(s => markOf(s)))} onAgain={readPostsAgain} />
}
