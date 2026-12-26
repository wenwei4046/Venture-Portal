import { cookies } from 'next/headers'
import { requireAuth } from '@/lib/auth'
import { MKT_WORK_COOKIE } from '@/lib/marketing-view'
import { readBoard, readMinutesList } from '@/lib/marketing/server'
import { mktMates, workRows } from '@/lib/marketing/work-list'
import { canDo } from '@/lib/permission-actions'
import WorkList from './WorkList'

/** The Work List as it is read: on its own page, and under New Task opened by its address. */
export default async function WorkListRead() {
  const user = await requireAuth()
  const [board, minutes, jar] = await Promise.all([readBoard(), readMinutesList(), cookies()])
  const own = !user.viewingAs && (canDo(user, 'marketing', 'create') || canDo(user, 'marketing', 'edit'))
  const viewer = { me: board.me, own, manage: !user.viewingAs && canDo(user, 'marketing', 'manage') }
  return <WorkList rows={workRows(board, minutes.rows, viewer, new Date())} mates={mktMates(board)} view={jar.get(MKT_WORK_COOKIE)?.value === 'card' ? 'card' : 'list'} />
}
