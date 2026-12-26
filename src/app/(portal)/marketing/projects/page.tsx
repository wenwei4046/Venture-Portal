import { cookies } from 'next/headers'
import { requireAuth, requirePage } from '@/lib/auth'
import { MKT_WORK_COOKIE } from '@/lib/marketing-view'
import { readBoard, readMinutesList } from '@/lib/marketing/server'
import { mktMates, workRows } from '@/lib/marketing/work-list'
import { canDo } from '@/lib/permission-actions'
import WorkList from '@/components/mkt/work/WorkList'

export const dynamic = 'force-dynamic'

/** The Work List (Marketing View v2, 2026-12-26 — note 05): everything Marketing is doing, of everybody, in one list. */
export default async function MarketingWorkListPage() {
  await requirePage('/marketing/projects')
  const user = await requireAuth()
  const [board, minutes, jar] = await Promise.all([readBoard(), readMinutesList(), cookies()])
  const own = !user.viewingAs && (canDo(user, 'marketing', 'create') || canDo(user, 'marketing', 'edit'))
  const viewer = { me: board.me, own, manage: !user.viewingAs && canDo(user, 'marketing', 'manage') }
  return <WorkList rows={workRows(board, minutes.rows, viewer, new Date())} mates={mktMates(board)} view={jar.get(MKT_WORK_COOKIE)?.value === 'card' ? 'card' : 'list'} />
}
