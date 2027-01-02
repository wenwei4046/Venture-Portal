import 'server-only'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { outboxSecret } from '@/lib/push/outbox'
import { readSheet, sheetRowsPayload } from './gsheet'

/**
 * Every 5 minutes (vercel.json, 2026-12-10 — the owner: "要，加自动同步", then "改成 5 分钟"): each Google Sheet branch's sheet is read from
 * its link and kept by `report_sheet_save`, as Sync now does for a person — which passes its rows by while nothing they are
 * decided by has changed (mig 20270102030000). No session and NO service role: the calls go
 * with the publishable key and prove themselves with the push outbox's secret (made from VAPID_PRIVATE_KEY; the
 * database holds only its sha256 — push_outbox_ok), so nothing new is set on Vercel.
 */
function cronClient(): SupabaseClient {
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => [], setAll: () => {} },
  }) as unknown as SupabaseClient
}

/** The secret those calls prove themselves with; null where this server has none. */
async function serverSecret(): Promise<string | null> {
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  return privateKey ? outboxSecret(privateKey) : null
}

interface SheetBranch { id: string; sheetUrl: string; outlets: { id: string; name: string }[] }

/**
 * Each Google Sheet branch's link, for this server alone (2026-12-27): whoever holds one reads the names in the showroom's
 * sheet, so Marketing's Performance is given none (`mkt_perf_outlets`) — and the server, which counts a showroom's ad spend and
 * inquiries from its sheet (live-spend.ts), asks as the sync above does. Not answered: the sheets are then not read, as when
 * Google does not answer.
 */
export async function sheetLinks(opts: { client?: SupabaseClient; secret?: string } = {}): Promise<Record<string, string>> {
  try {
    const secret = opts.secret ?? (await serverSecret())
    if (!secret) return {}
    const { data, error } = await (opts.client ?? cronClient()).rpc('report_sheet_due', { p_secret: secret })
    if (error) throw new Error(error.message)
    return Object.fromEntries((data as SheetBranch[]).map((b) => [b.id, b.sheetUrl]))
  } catch (e) {
    console.error('The showrooms’ sheet links were not read', e instanceof Error ? e.message : e)
    return {}
  }
}

export interface SheetSyncLine { branch: string; ok: boolean; added?: number; updated?: number; unchanged?: number; failed?: number; reason?: string }

/**
 * `wrong` is told that a sheet was not read, or what the database would not keep of it (System Health's jobs). A branch with no outlet, and a
 * new sheet with nobody in it yet, are how things are set up.
 */
export async function syncAllSheets(opts: { client?: SupabaseClient; fetcher?: typeof fetch; secret?: string; wrong?: (error: unknown) => void } = {}): Promise<SheetSyncLine[] | null> {
  const secret = opts.secret ?? (await serverSecret())
  if (!secret) return null
  const db = opts.client ?? cronClient()
  const due = await db.rpc('report_sheet_due', { p_secret: secret })
  if (due.error) throw new Error('report_sheet_due: ' + due.error.message, { cause: due.error })
  const branches = (Array.isArray(due.data) ? due.data : []) as SheetBranch[]
  // One after the other: two sheets at a time would only race for the same minute.
  const out: SheetSyncLine[] = []
  for (const b of branches) {
    if (!b.outlets?.length) { out.push({ branch: b.id, ok: false, reason: 'no Lead View outlet' }); continue }
    const read = await readSheet(b.sheetUrl, b.outlets, opts.fetcher)
    if (!read.ok) {
      if (!read.empty) opts.wrong?.('not-read')
      await db.rpc('report_sheet_save', { p_secret: secret, p_branch: b.id, p_rows: [], p_error: read.reason })
      out.push({ branch: b.id, ok: false, reason: read.reason })
      continue
    }
    const kept = await db.rpc('report_sheet_save', { p_secret: secret, p_branch: b.id, p_rows: sheetRowsPayload(read.parsed.rows), p_error: null })
    if (kept.error) { opts.wrong?.(kept.error); out.push({ branch: b.id, ok: false, reason: kept.error.message }); continue }
    const r = kept.data as { added: number; updated: number; unchanged: number; failed: unknown[] }
    out.push({ branch: b.id, ok: true, added: r.added, updated: r.updated, unchanged: r.unchanged, failed: (r.failed?.length ?? 0) + read.parsed.skipped.length })
  }
  return out
}
