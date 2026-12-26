import { redirect } from 'next/navigation'
import { requireAuth, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'

/** Team Workload is the Tracking Dashboard's next four weeks (Marketing View v2, 2026-12-27 — note 16), the managers'; the
 * Work List has everybody's work for the rest. */
export default async function TeamPage() {
  await requirePage('/marketing/team')
  const user = await requireAuth()
  redirect(canDo(user, 'marketing', 'manage') ? '/marketing/tracking?see=next' : '/marketing/projects')
}
