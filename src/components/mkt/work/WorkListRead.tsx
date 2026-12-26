import { cookies } from 'next/headers'
import { MKT_WORK_COOKIE } from '@/lib/marketing-view'
import { readBoard, readMinutesList } from '@/lib/marketing/server'
import { mktMates, workRows } from '@/lib/marketing/work-list'
import { canDo } from '@/lib/permission-actions'
import type { User } from '@/types'
import WorkList from './WorkList'

/** The Work List as whoever looks may work it: on its own page, and under New Task opened by its address. */
export default async function WorkListRead({ user }: { user: User }) {
  const [board, minutes, jar] = await Promise.all([readBoard(), readMinutesList(), cookies()])
  const may = (action: 'create' | 'edit' | 'manage') => !user.viewingAs && canDo(user, 'marketing', action)
  const viewer = { me: board.me, own: may('create') || may('edit'), manage: may('manage') }
  return <WorkList rows={workRows(board, minutes.rows, viewer, new Date())} mates={mktMates(board)} view={jar.get(MKT_WORK_COOKIE)?.value === 'card' ? 'card' : 'list'} />
}
