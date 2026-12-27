import { requireActionOn, requireAuth, requirePage } from '@/lib/auth'
import { readBoard, readMinutesForms } from '@/lib/marketing/server'
import { mktMates } from '@/lib/marketing/work-list'
import FormPage from '@/components/mkt/minutes/FormPage'

export const dynamic = 'force-dynamic'

/** Builder › Minutes (Marketing View v2, 2026-12-27 — note 09): the templates New Minutes offers, a draft each until Save. */
export default async function MarketingMinutesFormsPage() {
  await requirePage('/marketing/minutes')
  // The manager's: Marketing · Manage.
  await requireActionOn('/marketing/minutes', 'marketing', 'manage')
  const user = await requireAuth()
  const [board, forms] = await Promise.all([readBoard(), readMinutesForms()])
  return <FormPage forms={forms} mates={mktMates(board)} today={board.today} edit={!user.viewingAs} />
}
