import { requireActionOn, requirePage } from '@/lib/auth'
import { readReport } from '@/lib/report/server'
import { DEFAULT_STATE } from '@/lib/report/model'
import { stateFromQuery } from '@/lib/report/url'
import ReportApp from '@/components/report/ReportApp'

export const dynamic = 'force-dynamic'

/**
 * Analysis (2026-12-15, the user: "可以直接加进去吗？analysis"): the Sales & Marketing Report inside Marketing's view,
 * under MANAGER TOOLS after Pool. The same page as /report — who sees which branches is the database's answer
 * (`report_scope`), never decided here — without the report's own account row and Sign out, which the shell keeps.
 */
export default async function MarketingAnalysisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePage('/marketing/analysis')
  // The manager's, as the other manager tools: Marketing · Manage.
  const user = await requireActionOn('/marketing/analysis', 'marketing', 'manage')
  const q = await searchParams
  const read = await readReport({ name: user.name, title: '' })
  // No branch for this account, or the read failed: said plainly — the shell keeps the account and its Sign out.
  if (!read.ok) return <p className="p-8 text-sm text-neutral-600">{read.reason}</p>
  return <ReportApp data={read.data} viewer={read.viewer} initial={stateFromQuery(q, DEFAULT_STATE)} base="/marketing/analysis" embedded />
}
