import { redirect } from 'next/navigation'
import { requireActionOn, requirePage } from '@/lib/auth'
import { readCampKit } from '@/lib/marketing/server'
import OpenNewCampaign from '@/components/mkt/campaign/OpenNewCampaign'
import WorkListRead from '@/components/mkt/work/WorkListRead'

export const dynamic = 'force-dynamic'

/** New Campaign by its address (Marketing View v2, 2026-12-27 — note 10): its window over the Work List — for a company, a day or
 * the days pulled over on the Calendar, a task or minutes it is made for: ?company=CAR&from=2027-01-02&until=2027-01-05&task=…  */
export default async function MarketingNewCampaignPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('/marketing/campaigns/new')
  const user = await requireActionOn('/marketing/campaigns/new', 'marketing', 'create')
  if (user.viewingAs) redirect('/marketing/projects')
  const sp = await searchParams
  const like = (key: string, form: RegExp) => { const v = sp[key]; return typeof v === 'string' && form.test(v) ? v : undefined }
  const [day, id] = [/^\d{4}-\d{2}-\d{2}$/, /^[0-9a-f-]{36}$/i]
  const preset = { sub: like('company', /^[A-Z0-9]{2,6}$/i), from: like('from', day), until: like('until', day), task: like('task', id), minutes: like('minutes', id) }
  return (
    <>
      <WorkListRead user={user} />
      <OpenNewCampaign preset={preset} kit={await readCampKit()} />
    </>
  )
}
