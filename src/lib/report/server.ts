import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { kept, orderRows, outletRows } from '@/lib/marketing/performance-kept'
import { createClient } from '@/lib/supabase/server'
import { officeToday } from '@/lib/office-time'
import { fromPerf, toReportData, viewerFrom, withErp, type PerfRows, type RawReport } from './load'
import { liveAds, liveSpend } from './live-spend'
import type { ReportData, ReportViewer } from './model'
import { SHEET_ONLY, type InquiryGap } from './spend-merge'
import type { ErpSales } from './erp-sales'
import type { Retail2990 } from './retail'
import { sheetLinks } from './sheet-cron'

/** How far back the report reads: the custom calendar's floor (the database refuses more than 400 days). */
export const READ_DAYS = 400
const farthest = () => new Date(Date.parse(officeToday() + 'T00:00:00Z') - READ_DAYS * 86400000).toISOString().slice(0, 10)

export type ReportRead =
  | { ok: true; data: ReportData; viewer: ReportViewer }
  | { ok: false; reason: string; denied: boolean }

const refused = (error: { code: string }) => {
  const denied = error.code === '42501'
  return {
    ok: false as const,
    denied,
    reason: denied
      ? 'The report shows the branches you lead or manage — none is yours yet.'
      : error.code === 'PGRST202' || error.code === '42883'
        ? 'The report’s database is not set up yet.'
        : 'The report could not be read. Try again in a moment.',
  }
}

/**
 * 2990's Home alone, for a question that needs no leads (lib/mcp/toolkit/revenue): its orders from a day on, the retail
 * prices and stories when they are wanted, and the report's branches — off one day's leads, none of Meta's; whoever has
 * Marketing's Performance and not the report has their names from there. One read after another, as `readReport` from a day on.
 */
export async function readShop(since: string, prices: boolean): Promise<{ ok: true; erp: ErpSales | null; branches: { name: string; color: string; type: string }[] } | { ok: false; reason: string }> {
  const supabase = (await createClient()) as unknown as SupabaseClient
  const report = await supabase.rpc('report_read', { p_from: officeToday() })
  const { data, error } = report.error?.code === '42501' ? await supabase.rpc('mkt_perf_outlets') : report
  if (error) return refused(error)
  const erp = await supabase.rpc('report_erp_read', { p_from: since })
  const shop = prices && !erp.error ? await supabase.rpc('report_products_read') : null
  return { ok: true, erp: erp.error ? null : { ...(erp.data as ErpSales), shop: !shop || shop.error ? undefined : (shop.data as Retail2990) }, branches: (data as RawReport).branches }
}

export interface Branches {
  raw: RawReport
  /** 2990's orders; null, and then `erpError` says whether they are not this person's to see (42501) or were not read. */
  erp: ErpSales | null
  erpError: string | null
  /** The days nobody counted a branch's inquiries of, and those its ad spend is not known of. */
  gaps: InquiryGap[]
  unspent: InquiryGap[]
  /** The branches whose last days Meta did not say just now: from when they are. */
  late: { b: string; at: number }[]
  /** When these were read, the oldest of them: the database's rows, and what Meta said of the newest days. */
  readAt: number
}
/**
 * The branches' rows of some days — when somebody asked, came and bought, what was spent — and 2990's orders beside them: what
 * Marketing's Overview and Ads count their outlets from (lib/marketing/outlets-server.ts), by a reader of their own
 * (`mkt_perf_outlets`). The report's hands a customer over by the day they first wrote, so a deal won today needed its whole 400
 * days, every name and every reply's time with them; this one knows whose day it is asked about. Kept five minutes
 * (performance-kept.ts). A showroom's sheet is the server's to open: no session is given its link. `oneByOne`: for a question of
 * an AI's, the reads one after the other.
 */
export async function readBranches(from: string, { to = officeToday(), oneByOne = false }: { to?: string; oneByOne?: boolean } = {}): Promise<({ ok: true } & Branches) | { ok: false; reason: string; denied: boolean }> {
  const sheets = () => kept('sheets', () => sheetLinks(), l => Object.keys(l).length > 0, {})
  const [rows, orders, links] = oneByOne ? [await outletRows(from), await orderRows(from), await sheets()] : await Promise.all([outletRows(from), orderRows(from), sheets()])
  const { data, error } = rows.got
  if (error) {
    const denied = error.code === '42501'
    return { ok: false, denied, reason: denied ? 'The outlets’ figures are not open to your account.' : 'The outlets could not be read. Try again in a moment.' }
  }
  const raw = fromPerf(data as PerfRows)
  for (const b of raw.branches) b.sheetUrl = links.got[b.id] ?? ''
  raw.spend = raw.spend.filter((s) => s.day <= to)
  const { gaps, unspent, late, readAt } = await withSpend(raw, from, to)
  const erp = orders.got
  return { ok: true, raw, erp: erp.error ? null : (erp.data as ErpSales), erpError: erp.error ? erp.error.code || 'unread' : null, gaps, unspent, late, readAt: Math.min(rows.at, orders.at, readAt ?? rows.at) }
}

/**
 * The report's ad spend and inquiries in the place of the database's copy. Ad spend as Meta has it now (2026-12-10, the owner:
 * the CRM's way, read when the report opens) for the accounts of the branches the database let this person read; what Meta
 * does not answer in time keeps the database's figures. A showroom's branding comes from its own sheet, kept as
 * 'sheet:<branch>' rows (toReportData puts them on the branch). …and its inquiries, while Lead View has no Instagram messages:
 * the messages its ads started, from Meta (the sheet's PM, read at the source — 2026-12-11), else the sheet's PM for a day
 * Meta did not answer.
 */
async function withSpend(raw: RawReport, from: string, to?: string): Promise<Pick<Branches, 'gaps' | 'unspent' | 'late'> & { readAt: number | null }> {
  const live = await liveSpend(raw.spend, raw.branches, from, officeToday(), to)
  raw.spend = live.rows
  // A showroom read from its sheet alone is so only while its sheet was read (else Meta's figures stood in combineSpend).
  for (const b of raw.branches) if (SHEET_ONLY.has(b.id) && live.read.includes(b.id)) b.sheetOnly = true
  raw.sheetInq = live.inq
  return live
}

/**
 * The report as the signed-in person may see it — the database decides which branches (`report_scope`). The screen holds
 * the whole 400 days, so a period switches without asking again; `since` is for a question about some days (the AI
 * connector): from that day on, the two heavy reads one after the other, no products.
 */
export async function readReport(who: { name: string; title: string }, since?: string): Promise<ReportRead> {
  const supabase = (await createClient()) as unknown as SupabaseClient
  const from = since ?? farthest()
  const leads = () => supabase.rpc('report_read', { p_from: from })
  // 2990's Home's ERP orders beside it: a showroom's manager gets that showroom's alone; refused for
  // anybody else's branch and missing until its migration — nothing of it is then shown.
  const orders = () => supabase.rpc('report_erp_read', { p_from: from })
  const [{ data, error }, erp, shop] = since ? [await leads(), await orders(), null] : await Promise.all([leads(), orders(), supabase.rpc('report_products_read')])
  if (error) return refused(error)
  const raw = data as RawReport
  const [ads] = await Promise.all([
    liveAds(raw.branches.filter((b) => b.type === 'Revenue Team').flatMap((b) => b.adAccounts), from, officeToday()),
    withSpend(raw, from),
  ])
  raw.ads = ads
  const report = withErp(toReportData(raw, Date.now()), erp.error ? null : { ...(erp.data as ErpSales), shop: !shop || shop.error ? undefined : (shop.data as Retail2990) })
  return { ok: true, data: report, viewer: viewerFrom(raw.scope, { name: who.name, title: raw.myTitle || who.title || (raw.scope.all ? 'All branches' : raw.scope.marketing ? 'Marketing' : 'Branch view') }, !!report.erp) }
}
