import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { readReport } from '@/lib/report/server'
import { DEFAULT_STATE } from '@/lib/report/model'
import { stateFromQuery } from '@/lib/report/url'
import ReportApp from '@/components/report/ReportApp'
import ReportRefused from '@/components/report/ReportRefused'
import { syncSalesSheet } from '@/lib/report/actions'

export const dynamic = 'force-dynamic'

/**
 * The report (2026-12-10). Who sees which branches is the database's answer (`report_scope`: the CRM's View at
 * All, Marketing's View while Performance's three pages of money are open to them, a CRM HOD / leader's own brand, a
 * Lead View outlet's showroom) — never decided here.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await getUser()
  if (!user) redirect('/report/login')
  const q = await searchParams
  const read = await readReport({ name: user.name, title: '' })
  if (!read.ok) return <ReportRefused name={user.name} reason={read.reason} />
  return <ReportApp data={read.data} viewer={read.viewer} initial={stateFromQuery(q, DEFAULT_STATE)} sync={syncSalesSheet} />
}
