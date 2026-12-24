import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { officeToday } from '@/lib/office-time'
import { toReportData, viewerFrom, withErp, type RawReport } from './load'
import { liveAds, liveSpend } from './live-spend'
import type { ReportData, ReportViewer } from './model'
import { SHEET_ONLY } from './spend-merge'
import type { ErpSales } from './erp-sales'
import type { Retail2990 } from './retail'

/** How far back the report reads: the custom calendar's floor (the database refuses more than 400 days). */
export const READ_DAYS = 400

export type ReportRead =
  | { ok: true; data: ReportData; viewer: ReportViewer }
  | { ok: false; reason: string; denied: boolean }

/** The report as the signed-in person may see it — the database decides which branches (`report_scope`). */
export async function readReport(who: { name: string; title: string }): Promise<ReportRead> {
  const supabase = (await createClient()) as unknown as SupabaseClient
  const from = new Date(Date.parse(officeToday() + 'T00:00:00Z') - READ_DAYS * 86400000).toISOString().slice(0, 10)
  // 2990's Home's ERP orders beside it: a showroom's manager gets that showroom's alone; refused for
  // anybody else's branch and missing until its migration — nothing of it is then shown.
  const [{ data, error }, erp, shop] = await Promise.all([
    supabase.rpc('report_read', { p_from: from }), supabase.rpc('report_erp_read', { p_from: from }), supabase.rpc('report_products_read'),
  ])
  if (error) {
    const denied = error.code === '42501'
    return {
      ok: false,
      denied,
      reason: denied
        ? 'The report shows the branches you lead or manage — none is yours yet.'
        : error.code === 'PGRST202' || error.code === '42883'
          ? 'The report’s database is not set up yet.'
          : 'The report could not be read. Try again in a moment.',
    }
  }
  const raw = data as RawReport
  // Ad spend as Meta has it now (2026-12-10, the owner: the CRM's way, read when the report opens) for the accounts of the
  // branches the database let this person read; what Meta does not answer in time keeps the database's figures.
  // A showroom's branding comes from its own sheet, kept as 'sheet:<branch>' rows (toReportData puts them on the branch).
  // …and its inquiries, while Lead View has no Instagram messages: the messages its ads started, from Meta (the sheet's
  // PM, read at the source — 2026-12-11), else the sheet's PM for a day Meta did not answer.
  const [live, ads] = await Promise.all([
    liveSpend(raw.spend, raw.branches, from, officeToday()),
    liveAds(raw.branches.filter((b) => b.type === 'Revenue Team').flatMap((b) => b.adAccounts), from, officeToday()),
  ])
  raw.ads = ads
  raw.spend = live.rows
  // A showroom read from its sheet alone is so only while its sheet was read (else Meta's figures stood in combineSpend).
  for (const b of raw.branches) if (SHEET_ONLY.has(b.id) && live.read.includes(b.id)) b.sheetOnly = true
  raw.sheetInq = live.inq
  const report = withErp(toReportData(raw, Date.now()), erp.error ? null : { ...(erp.data as ErpSales), shop: shop.error ? undefined : (shop.data as Retail2990) })
  return { ok: true, data: report, viewer: viewerFrom(raw.scope, { name: who.name, title: raw.myTitle || who.title || (raw.scope.all ? 'All branches' : raw.scope.marketing ? 'Marketing' : 'Branch view') }, !!report.erp) }
}
