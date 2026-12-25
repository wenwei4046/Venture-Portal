import type { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/paginate'

type Client = Awaited<ReturnType<typeof createClient>>

/** The months that hold a payroll, newest first, with their rows and how many are still drafts (2026-12-25 — moved out of the page). */
export async function readPayrollMonths(supabase: Client) {
  // Every row, in 1000-row pages (2026-10-08): September added 56, and past
  // PostgREST's 1000-row cap whole months would drop off this list — the
  // current one too, and with it the jump into its grid. Only counted by
  // month, so the pages' order will do; a failed read still lists none.
  const allRows = await fetchAllRows((lo, hi) =>
    supabase.from('hr_monthly_payroll').select('period_month, status').order('id').range(lo, hi),
  ).catch(() => null)

  const byPeriod = new Map<string, { count: number; drafts: number }>()
  for (const r of allRows ?? []) {
    const entry = byPeriod.get(r.period_month) ?? { count: 0, drafts: 0 }
    entry.count++
    if (r.status === 'draft') entry.drafts++
    byPeriod.set(r.period_month, entry)
  }
  return [...byPeriod.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))
}
