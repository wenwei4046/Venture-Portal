import { notFound, redirect } from 'next/navigation'
import { mayActOn, requireAuth, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { taskPicks } from '@/lib/marketing/campaigns'
import { newMinutes, type MinLink } from '@/lib/marketing/minutes-doc'
import { readOwnName } from '@/lib/marketing/own-name'
import { readBoard, readCampaigns, readMinutesDoc, readMinutesPicks, readTask } from '@/lib/marketing/server'
import { mktMates, taskHref } from '@/lib/marketing/work-list'
import MinutesPage from '@/components/mkt/minutes/MinutesPage'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** One meeting's minutes, by their ID (MIN-2612-005) or their database id (Marketing View v2, 2026-12-27 — note 09). New ones come with an
 * id of the browser's own and what they start from (?template=, ?task=, ?campaign=, ?day=): nothing is kept until something is changed on
 * them. A project's own minutes stand on its page. */
export default async function MarketingMinutesPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ template?: string; task?: string; campaign?: string; day?: string; edit?: string }>
}) {
  await requirePage('/marketing/meeting-minutes/[id]')
  const user = await requireAuth()
  const [{ id }, sp, create] = await Promise.all([params, searchParams, mayActOn('/marketing/new', 'marketing', 'create')])
  const key = decodeURIComponent(id)
  const now = new Date()
  const [read, board, own] = await Promise.all([readMinutesDoc(key), readBoard(), readOwnName()])
  if (read && 'intake' in read) redirect(`${taskHref(read.project)}?minutes=1`)
  // Who writes them, called as on everything they do.
  const name = own.called ?? user.name
  const may = (action: 'edit' | 'approve' | 'manage') => !user.viewingAs && canDo(user, 'marketing', action)
  // As on a task's own page: named on a level is enough to decide.
  const can = { edit: may('edit'), approve: may('approve') || may('edit'), manage: may('manage'), create: create && !user.viewingAs }

  const begin = async () => {
    if (!UUID.test(key) || !sp.template || !can.create) notFound()
    const [picks, camps] = await Promise.all([readMinutesPicks(), sp.campaign ? readCampaigns() : null])
    const pick = picks.find(p => p.id === sp.template)
    if (!pick) notFound()
    const on = sp.task ? board.projects.find(p => p.id === sp.task || p.trackId === sp.task) ?? (await readTask(sp.task))?.project : undefined
    const camp = camps?.rows.find(c => c.id === sp.campaign || c.code === sp.campaign)
    const links: MinLink[] = on ? [{ id: on.id, track: on.trackId, title: on.title, sub: on.sub, item: null }] : []
    return newMinutes(key.toLowerCase(), pick, {
      me: board.me, name, team: board.team.map(m => m.id), today: board.today, day: DAY.test(sp.day ?? '') ? sp.day : undefined, links, camps: camp ? [{ id: camp.id, code: camp.code, name: camp.name, sub: camp.sub }] : [],
    })
  }
  const doc = read ?? await begin()
  const mates = mktMates(board)
  return (
    <MinutesPage
      key={doc.id} initial={doc} write={sp.edit === '1'} picks={taskPicks(board, now)} mates={mates} me={board.me && !mates.some(m => m.id === board.me) ? { id: board.me, name } : null} subs={board.subs.map(s => ({ id: s.id, code: s.code, name: s.name, closed: s.closed }))} can={can} signs={!user.viewingAs} at={now.toISOString()}
    />
  )
}
