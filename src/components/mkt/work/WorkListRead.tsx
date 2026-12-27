import { cookies } from 'next/headers'
import { MKT_WORK_COOKIE } from '@/lib/marketing-view'
import { minutesPicks } from '@/lib/marketing/minutes-list'
import { readBoard, readCampaigns, readMinutesList } from '@/lib/marketing/server'
import { mktMates, workRows } from '@/lib/marketing/work-list'
import { canDo } from '@/lib/permission-actions'
import type { User } from '@/types'
import WorkList from './WorkList'

/** The Work List as whoever looks may work it: what is being done, the minutes, the campaigns — on its own page, and under
 * New Task and New Campaign opened by their address. */
export default async function WorkListRead({ user }: { user: User }) {
  const [board, minutes, camps, jar] = await Promise.all([readBoard(), readMinutesList(), readCampaigns(), cookies()])
  const may = (action: 'create' | 'edit' | 'manage') => !user.viewingAs && canDo(user, 'marketing', action)
  const viewer = { me: board.me, own: may('create') || may('edit'), manage: may('manage') }
  return (
    <WorkList
      rows={workRows(board, minutes.rows, viewer, new Date(), camps.rows)} camps={camps.rows} minutes={minutesPicks(minutes.rows)} mates={mktMates(board)} today={board.today} holidays={board.holidays.map(h => h.day)} can={{ create: may('create'), link: viewer.own }}
      view={jar.get(MKT_WORK_COOKIE)?.value === 'card' ? 'card' : 'list'}
    />
  )
}
