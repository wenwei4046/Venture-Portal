import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth'
import { isPhone } from '@/lib/one-app'
import More from '@/components/mkt-app/More'

export const dynamic = 'force-dynamic'

/** More, the Marketing app's last tab (2026-12-27): the pages under it and the account, as the shell hands them over — nothing is read.
 * A computer has its menu for them. */
export default async function MarketingMorePage() {
  await requirePermission('marketing')
  if (!isPhone((await headers()).get('user-agent'))) redirect('/marketing')
  return <More />
}
