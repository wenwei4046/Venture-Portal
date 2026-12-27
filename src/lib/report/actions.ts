'use server'

import { revalidatePath } from 'next/cache'
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { getUser, mayActOn, requireActionOn } from '@/lib/auth'
import { letGoOfRows } from '@/lib/marketing/performance-kept'
import { createClient } from '@/lib/supabase/server'
import { readSheet, sheetRowsPayload } from './gsheet'
import type { SheetSkip } from './sales-sheet'

/**
 * The Sales & Marketing Report's writes (2026-12-10). Refusals come back as `{ ok: false, reason }` — a thrown message
 * reaches production's browser only as a digest.
 *
 * - A showroom's Google Sheet (Sync now / Save & sync): read here from its link, kept by `report_sheet_save` as Lead
 *   View showroom visits with Lead View's own gate (Lead View · Edit, the Showroom visits tab's box, the outlets the
 *   person may write).
 * - A branch kept (Branch settings: a sheet link, a new branch from the ERP's list): `report_save_branch`, which asks
 *   the CRM's View at All and Manage itself; no portal page stands for it, so the app asks a sign-in and not viewing as.
 */

export type ReportOutcome<T> = { ok: true; data: T } | { ok: false; reason: string }

function refusal(error: PostgrestError, fallback: string): string {
  if (error.code === '42501') return error.message || 'That needs a permission you do not hold.'
  if (error.code === 'P0001' || error.code === '22023' || error.code === '23505' || error.code === 'PT409') return error.message
  if (error.code === '23514') return 'Something is not in the right shape.'
  return fallback
}

export interface SyncResult { added: number; updated: number; unchanged: number; failed: SheetSkip[] }

/**
 * Sync now / Save & sync: the showroom's Google Sheet (shared by link) is downloaded here, read (gsheet.ts, sales-sheet.ts),
 * and kept by `report_sheet_save` in one call — each row becomes, or updates, a Lead View showroom visit, with the
 * checks of Lead View's own writer (Lead View · Edit, the outlets the person may write). Every 5 minutes
 * /api/report-sync does the same without a person.
 */
export async function syncSalesSheet(branchId: string, link: string, outlets: { id: string; name: string }[]): Promise<ReportOutcome<SyncResult>> {
  // Answered in the drawer, never a redirect: the report is its own site (a lapsed sign-in or a missing box would
  // otherwise land on the portal's /login or /dashboard).
  if (!(await getUser())) return { ok: false, reason: 'Sign in again, please — then press Sync now once more.' }
  if (!(await mayActOn('/leads/list', 'leads', 'edit'))) return { ok: false, reason: 'Syncing a sales sheet needs Lead View · Edit (Showroom visits). Ask the Principal to tick it.' }
  await requireActionOn('/leads/list', 'leads', 'edit')
  if (!Array.isArray(outlets) || !outlets.length) return { ok: false, reason: 'This branch has no showroom in Lead View to put the rows on.' }
  const supabase = (await createClient()) as unknown as SupabaseClient
  const read = await readSheet(String(link ?? ''), outlets.map((o) => ({ id: String(o.id), name: String(o.name) })))
  if (!read.ok) {
    await supabase.rpc('report_sheet_save', { p_secret: null, p_branch: branchId, p_rows: [], p_error: read.reason })
    return { ok: false, reason: read.reason }
  }
  const { data, error } = await supabase.rpc('report_sheet_save', {
    p_secret: null, p_branch: branchId, p_rows: sheetRowsPayload(read.parsed.rows), p_error: null,
  })
  if (error) return { ok: false, reason: refusal(error, 'The sheet’s rows were not kept.') }
  const out = data as { added: number; updated: number; unchanged: number; failed: SheetSkip[] }
  revalidatePath('/report')
  revalidatePath('/marketing/performance/products')
  letGoOfRows(0)
  revalidatePath('/leads', 'layout')
  return { ok: true, data: { ...out, failed: read.parsed.skipped.concat(out.failed ?? []).sort((x, y) => x.line - y.line) } }
}

export interface BranchPatch {
  id: string
  sheetUrl?: string
  adAccounts?: string[]
  /** A new branch (set up from the ERP's list). */
  name?: string
  type?: 'Showroom' | 'Revenue Team' | 'Lead generation'
  color?: string
  portal?: 'IR CRM' | 'DC CRM' | 'Google Sheet' | 'Lead View'
  erpBranch?: string
}

/** Branch settings: a sheet link changed, or a branch set up. */
export async function saveReportBranch(patch: BranchPatch): Promise<ReportOutcome<null>> {
  const user = await getUser()
  if (!user) return { ok: false, reason: 'Sign in again, please.' }
  if (user.viewingAs) return { ok: false, reason: 'Read-only while viewing as somebody — nothing is saved.' }
  if (patch.sheetUrl != null && patch.sheetUrl !== '' && !/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(patch.sheetUrl.trim())) {
    return { ok: false, reason: 'A Google Sheet link, please (https://docs.google.com/spreadsheets/d/…).' }
  }
  const supabase = (await createClient()) as unknown as SupabaseClient
  const { error } = await supabase.rpc('report_save_branch', { p: patch })
  if (error) return { ok: false, reason: refusal(error, 'The branch was not saved.') }
  revalidatePath('/report')
  revalidatePath('/marketing/performance/products')
  letGoOfRows(0)
  return { ok: true, data: null }
}
