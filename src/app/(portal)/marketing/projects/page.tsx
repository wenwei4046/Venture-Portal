import { requireAuth, requirePage } from '@/lib/auth'
import WorkListRead from '@/components/mkt/work/WorkListRead'

export const dynamic = 'force-dynamic'

/** The Work List (Marketing View v2, 2026-12-26 — note 05): everything Marketing is doing, of everybody, in one list. */
export default async function MarketingWorkListPage() {
  await requirePage('/marketing/projects')
  return <WorkListRead user={await requireAuth()} />
}
