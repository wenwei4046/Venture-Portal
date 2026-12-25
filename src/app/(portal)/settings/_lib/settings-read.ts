import type { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/paginate'
import { accountRowsRead } from './accounts-read'
import { departmentRowsRead } from './departments-read'

// What Settings' tabs draw, read at once (2026-12-25, lifted out of the page's read word for word so that an AI's
// portal_settings reads the very same — lib/mcp/toolkit/principal.ts).

type Client = Awaited<ReturnType<typeof createClient>>

export async function readSettings(supabase: Client) {
  const [
    { data: treasuryRows },
    { data: companyRows },
    { data: rentRows },
    { data: utilityRows },
    { data: directorRows },
    { data: fundSourceRows },
    { data: latestBaseRate },
    { data: bankAccountRows },
    { data: periodLockRows },
    { data: accountRows },
    { data: departmentRows },
  ] = await Promise.all([
    supabase.from('treasury_config').select('*'),
    supabase.from('companies').select('*').order('short_code'),
    supabase.from('rent_splits').select('id, company_id, is_hv_share, split_pct'),
    supabase.from('utility_splits').select('id, company_id, is_hv_share, split_pct'),
    supabase.from('directors').select('id, code, name, weightage, min_payout').eq('status', 'active').order('code'),
    fetchAllRows((lo, hi) => supabase.from('fund_sources').select('amount, cost_rate').eq('status', 'active').order('id', { ascending: true }).range(lo, hi)).then((data) => ({ data })),
    supabase.from('base_rate_history').select('weighted_cost, op_margin, base_rate').order('approved_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('bank_accounts').select('*').order('is_primary', { ascending: false }),
    supabase.from('period_locks').select('period_month, is_locked, closed_at, notes').order('period_month', { ascending: false }),
    // The chart, as the Finance phone app reads it (`accounts-read`).
    accountRowsRead(supabase),
    // The registry's rows, as the Finance phone app reads them (`departments-read`).
    departmentRowsRead(supabase),
  ])
  return { treasuryRows, companyRows, rentRows, utilityRows, directorRows, fundSourceRows, latestBaseRate, bankAccountRows, periodLockRows, accountRows, departmentRows }
}
