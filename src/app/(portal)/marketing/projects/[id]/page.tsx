import { notFound } from 'next/navigation'
import { mayActOn, requireAuth, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { isSeries } from '@/lib/marketing/board'
import { campsFor } from '@/lib/marketing/campaigns'
import { isMinutesCode, minutesHref, minutesPicks } from '@/lib/marketing/minutes-list'
import { readAdsPage, readBoard, readCampaigns, readMinutesList, readOptionLists, readProductProject, readTask, readTaskBill, readTaskContents, readTaskFiles } from '@/lib/marketing/server'
import { builderPeople } from '@/lib/marketing/tasks'
import { mktMates, partOf, taskHref } from '@/lib/marketing/work-list'
import AssignmentPlan from '@/components/mkt/plan/AssignmentPlan'
import ProductProject from '@/components/mkt/project/ProductProject'
import LeadOn from '@/components/mkt/shell/LeadOn'
import { MktOpened } from '@/components/mkt/shell/MktFormer'
import { TalkAll } from '@/components/mkt/talk'
import Talk from '@/components/mkt/talk/Talk'
import TaskPage from '@/components/mkt/task/TaskPage'
import Loading from '../loading'

export const dynamic = 'force-dynamic'

/** A product project's own Track ID (MKT-CAR-2610-007) — its deliverables add -Dnn and are tasks. */
const PRODUCT_TRACK = /^MKT-[A-Z0-9]{2,6}-\d{4}-\d{3}$/i

/** What the Work List opens, by its ID or its database id: a task on one page (Marketing View v2, 2026-12-26 — note 06), or a
 * sub-task of it. A product project (MKT-…) — its minutes with the PIC, its deliverables — and, for a manager, a
 * deliverable's Assignment Plan (?plan=1) stand in their former dress until the pages that replace them. */
export default async function MarketingProjectPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ plan?: string; minutes?: string }>
}) {
  await requirePage('/marketing/projects/[id]')
  const user = await requireAuth()
  // Whether a project may be opened from this one (④-4c): New Project's own gate.
  const [{ id }, sp, create] = await Promise.all([params, searchParams, mayActOn('/marketing/new', 'marketing', 'create')])
  const key = decodeURIComponent(id)
  // Minutes named by their ID have a page of their own.
  if (isMinutesCode(key)) return <><Loading /><LeadOn to={minutesHref(key)} /></>
  const part = partOf(key)
  const at = new Date().toISOString()
  const may = (action: 'edit' | 'approve' | 'manage') => !user.viewingAs && canDo(user, 'marketing', action)
  // Named on a level is enough to decide (2026-11-14): whoever works on tasks may be asked for a yes.
  const can = { edit: may('edit'), approve: may('approve') || may('edit'), manage: may('manage'), create: create && !user.viewingAs }
  // A Track ID says which it is; a database id is read as a task first, and a product project's read on its own page.
  const [page, board] = PRODUCT_TRACK.test(key) ? [null, null] : await Promise.all([readTask(part?.task ?? key), readBoard()])
  if (page && board && page.project.kind !== 'product') {
    const p = page.project
    if (sp.plan === '1' && can.manage && p.kind === 'deliverable' && (p.status === 'planning' || p.status === 'active')) {
      const { people, approvers } = builderPeople(board)
      return <MktOpened><AssignmentPlan key={p.id} initial={page} people={people} approvers={approvers} /></MktOpened>
    }
    const code = part ? page.subtasks.find(t => t.code.toUpperCase() === key.toUpperCase())?.code ?? null : null
    // Taken back since: its task, with the comment the address was about.
    if (part && !code) return <><Loading /><LeadOn to={taskHref(p.trackId)} /></>
    // A choice naming a shared list (③d-2) offers the list's options; the Ads report is an Ads task's or series' (2026-10-25).
    const shared = page.stages.some(s => s.form.some(f => !!f.list))
    const adsOn = !part && p.qType === 'ads' && (p.kind === 'quick' || isSeries(p))
    const [files, lists, ads, contents, camps, minutes, bill] = await Promise.all([
      isSeries(p) ? [] : readTaskFiles(p.id),
      shared ? readOptionLists() : {},
      adsOn ? readAdsPage(p.id) : null,
      readTaskContents(p.id),
      // A sub-task's page shows its whole task under it, with what that is linked to.
      readCampaigns(),
      readMinutesList(),
      can.manage && !part ? readTaskBill(p.id) : null,
    ])
    return (
      <TaskPage key={code ?? p.id} initial={page} part={code} can={can} at={at} mates={mktMates(board)} files={files} lists={lists} ads={ads}
        contents={contents} minutes={sp.minutes === '1'} camps={camps ? campsFor(camps.rows, p.id, page.today) : undefined} mins={minutes ? minutesPicks(minutes.rows) : undefined} bill={bill} />
    )
  }
  const product = await readProductProject(page?.project.id ?? key)
  if (!product) notFound()
  const ads = await readAdsPage(product.project.id)
  // Its comments are behind the bubble in the bar: its parts have no marks in the former dress.
  return (
    <Talk key={product.project.id} page={product.project.track}>
      <MktOpened tools={<TalkAll />}><ProductProject initial={product} can={{ edit: can.edit, manage: can.manage, create: can.create }} ads={ads} /></MktOpened>
    </Talk>
  )
}
