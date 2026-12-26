import { redirect } from 'next/navigation'
import { requirePage } from '@/lib/auth'

/** Meeting Minutes (2026-12-20) stand in the Work List since 2026-12-26: their address leads there. */
export default async function MeetingMinutesPage() {
  await requirePage('/marketing/meeting-minutes')
  redirect('/marketing/projects')
}
