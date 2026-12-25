import type { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/paginate'

// Fund Summary, read: the capital HV pays for (every active fund source, at its cost), what is free in the pools, and
// what is allocated. The page and the AI connector's fund_summary (lib/mcp/toolkit/finance.ts) say the same figures.

type Client = Awaited<ReturnType<typeof createClient>>

export async function readFundSummary(supabase: Client) {
  // Resolve cash account codes for the Venture Pool computation.
  const { data: bankCodesData } = await supabase
    .from('bank_accounts')
    .select('gl_account_code')
    .eq('status', 'active')
  const cashCodes = (bankCodesData ?? [])
    .map((b) => b.gl_account_code as string)
    .filter(Boolean)

  const [
    { data: fundSources },
    { data: loans },
    { data: corpBankLines },
    { data: invoicePoolTxns },
    { data: deptPoolTxns },
  ] = await Promise.all([
    fetchAllRows((lo, hi) => supabase.from('fund_sources').select('*').eq('status', 'active').order('effective_date').order('id', { ascending: true }).range(lo, hi)).then((data) => ({ data })),
    fetchAllRows((lo, hi) => supabase.from('loans').select('principal, status').eq('status', 'active').order('id', { ascending: true }).range(lo, hi)).then((data) => ({ data })),
    // Venture Pool: corporate-segment journal_lines on HV bank accounts
    // (matches /dept-pool Venture row + dashboard hv_fund_balance per mig 272).
    // Legacy venture_pool table is empty per 2026-05-26 bank-recon decision.
    cashCodes.length > 0
      ? fetchAllRows((lo, hi) => supabase
          .from('journal_lines')
          .select('debit, credit, journal_entries!inner(segment, is_reversed)')
          .in('account_code', cashCodes)
          .in('journal_entries.segment', ['corporate', 'treasury'])
          // Net-only here, so void pairs cancelled out anyway — excluded for
          // consistency with every other report (user 2026-09-10).
          .eq('journal_entries.is_reversed', false)
          .order('id', { ascending: true })
          .range(lo, hi)).then((data) => ({ data }))
      : Promise.resolve({ data: [] }),
    fetchAllRows((lo, hi) => supabase.from('invoice_payout_pool').select('transaction_type, amount').order('id', { ascending: true }).range(lo, hi)).then((data) => ({ data })),
    fetchAllRows((lo, hi) => supabase.from('dept_pools').select('transaction_type, amount').order('id', { ascending: true }).range(lo, hi)).then((data) => ({ data })),
  ])

  // Paid Capital
  const totalPaid = (fundSources ?? []).reduce((s, f) => s + Number(f.amount), 0)
  const weightedCost = totalPaid > 0
    ? (fundSources ?? []).reduce((s, f) => s + Number(f.amount) * Number(f.cost_rate), 0) / totalPaid
    : 0

  // Venture Pool balance = Σ (debit − credit) on bank accounts tagged corporate.
  let hvFundBalance = 0
  for (const l of corpBankLines ?? []) {
    hvFundBalance += Number(l.debit ?? 0) - Number(l.credit ?? 0)
  }

  let deptPoolBalance = 0
  for (const t of deptPoolTxns ?? []) {
    deptPoolBalance += t.transaction_type === 'np_in' ? Number(t.amount) : -Number(t.amount)
  }

  let invoicePoolBalance = 0
  for (const t of invoicePoolTxns ?? []) {
    invoicePoolBalance += t.transaction_type === 'accumulate' ? Number(t.amount) : -Number(t.amount)
  }

  const loansOutstanding = (loans ?? []).reduce((s, l) => s + Number(l.principal), 0)

  return { fundSources: fundSources ?? [], totalPaid, weightedCost, hvFundBalance, deptPoolBalance, invoicePoolBalance, loansOutstanding }
}
