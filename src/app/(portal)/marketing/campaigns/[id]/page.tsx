import { notFound } from 'next/navigation'
import { mayActOn, requireAuth, requirePage } from '@/lib/auth'
import { taskPicks } from '@/lib/marketing/campaigns'
import { minutesPicks } from '@/lib/marketing/minutes-list'
import { readBoard, readCampaign, readCampKit, readMinutesList } from '@/lib/marketing/server'
import { mktMates } from '@/lib/marketing/work-list'
import { canDo } from '@/lib/permission-actions'
import CampaignPage from '@/components/mkt/campaign/CampaignPage'

export const dynamic = 'force-dynamic'

/** One campaign, by its ID or its database id (Marketing View v2, 2026-12-27 — note 10): what it is and its days, every change
 * kept at once, and the tasks made for it, opened in place. */
export default async function MarketingCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage('/marketing/campaigns/[id]')
  const user = await requireAuth()
  const [{ id }, create] = await Promise.all([params, mayActOn('/marketing/new', 'marketing', 'create')])
  const now = new Date()
  const [doc, kit, board, minutes] = await Promise.all([readCampaign(decodeURIComponent(id)), readCampKit(), readBoard(), readMinutesList()])
  if (!doc) notFound()
  const may = (action: 'edit' | 'approve' | 'manage') => !user.viewingAs && canDo(user, 'marketing', action)
  // As on a task's own page: named on a level is enough to decide.
  const can = { edit: may('edit'), approve: may('approve') || may('edit'), manage: may('manage'), create: create && !user.viewingAs }
  const own = { ...kit, models: kit.models.filter(m => m.sub === doc.sub), typed: kit.typed.filter(t => t.sub === doc.sub) }
  return <CampaignPage key={doc.id} initial={doc} kit={own} picks={taskPicks(board, now)} notes={minutesPicks(minutes.rows)} mates={mktMates(board)} can={can} at={now.toISOString()} />
}
