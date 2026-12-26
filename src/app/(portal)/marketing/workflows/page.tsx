import { requireActionOn, requireAuth, requirePage } from '@/lib/auth'
import { flowPeople } from '@/lib/marketing/flows'
import { readBoard, readFlows, readOptionLists } from '@/lib/marketing/server'
import WorkflowPage from '@/components/mkt/flow/WorkflowPage'

export const dynamic = 'force-dynamic'

/** Builder › Workflow (Marketing View v2, 2026-12-27 — note 08): the workflows New Task offers, a draft each until Save. */
export default async function MarketingWorkflowsPage() {
  await requirePage('/marketing/workflows')
  // The manager's: Marketing · Manage.
  await requireActionOn('/marketing/workflows', 'marketing', 'manage')
  const user = await requireAuth()
  const [board, flows, lists] = await Promise.all([readBoard(), readFlows(), readOptionLists()])
  return <WorkflowPage flows={flows} people={flowPeople(board)} today={board.today} lists={lists} edit={!user.viewingAs} />
}
