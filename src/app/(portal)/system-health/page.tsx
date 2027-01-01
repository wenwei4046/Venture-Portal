import { redirect } from 'next/navigation'
import { requirePage, requirePermission } from '@/lib/auth'
import { readWatch, WATCH_PAGE } from '@/lib/system-health/watch'
import SystemHealthView from './_components/SystemHealthView'

export const dynamic = 'force-dynamic'

/**
 * System Health (2027-01-02): what the watch outside Venture sees of it — what is to be fixed, how each part is now, what stopped
 * before. The watch is asked only once the page has opened to somebody, and the database nothing that any other page does not.
 */
export default async function SystemHealthPage() {
  await requirePage('/system-health')
  const user = await requirePermission('system_health')
  if (user.viewingAs) redirect('/dashboard')
  return <SystemHealthView reading={await readWatch()} watchPage={WATCH_PAGE} />
}
