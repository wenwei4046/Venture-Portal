import { mayActOn, requirePage } from '@/lib/auth'
import { readMinutesList } from '@/lib/marketing/server'
import MeetingMinutes from '@/components/mkt/meeting-minutes/MeetingMinutes'

export const dynamic = 'force-dynamic'

/** Meeting Minutes (2026-12-20): every minutes written, to look back on — a row opens its project, where they are. */
export default async function MeetingMinutesPage() {
  await requirePage('/marketing/meeting-minutes')
  const [data, canOpen] = await Promise.all([readMinutesList(), mayActOn('/marketing/new', 'marketing', 'create')])
  return <MeetingMinutes data={data} canOpen={canOpen} />
}
