import { requireActionOn, requirePage } from '@/lib/auth'
import { readTracking } from '@/lib/marketing/server'
import TrackingPage from '@/components/mkt/tracking/TrackingPage'

export const dynamic = 'force-dynamic'

const word = (v: string | string[] | undefined) => (typeof v === 'string' && v ? v : null)

/** The Tracking Dashboard (Marketing View v2, 2026-12-27 — note 16): what everybody finished against the plan, what they have
 * in hand, and their next four weeks — Marketing · Manage. */
export default async function MarketingTrackingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('/marketing/tracking')
  const user = await requireActionOn('/marketing/tracking', 'marketing', 'manage')
  const { days, co } = await searchParams
  const read = await readTracking(word(days), word(co))
  return <TrackingPage {...read} co={word(co)} now={new Date().toISOString()} may={!user.viewingAs} />
}
