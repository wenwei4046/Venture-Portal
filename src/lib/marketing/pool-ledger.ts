import type { CoaAccount, GlLine } from '@/lib/gl-reports'
import { bridgeLinesOf, type BridgeRows, type PoolRow } from '@/lib/inter-billing-cash-flow'
import type { CashFlowSources, PnlSources } from '@/lib/monthly-statements'
import { MARKETING_POOL } from './pool'

/**
 * Marketing's own P&L and Cash Flow for somebody's AI (2026-12-26). The page reads the ledger through the service role,
 * which the AI connector never uses: its people's own key asks `marketing_pool_ledger()` instead (mig 20261226050000),
 * which hands over what the page's figures are worked out of — Marketing's alone, and no words. The working out is the
 * page's (lib/monthly-statements.ts), so the figures are.
 */

/** `marketing_pool_ledger()`'s answer. */
export interface MarketingLedger {
  /** Marketing's own entries line by line; `entry` says which lines stand together. */
  lines: ReadonlyArray<{ entry: number; date: string; account_code: string; debit: number; credit: number }>
  layouts: Partial<Record<'pnl' | 'cash_flow_in' | 'cash_flow_out', unknown>>
  bank_codes: readonly string[]
  /** Its pool's internal transfers, by their voucher's number: what it paid a department, was paid back, and gave HR for payroll. */
  pool: ReadonlyArray<{ kind: 'paid' | 'received' | 'funded'; ref: string | null; amount: number; created_at: string }>
  flags: { voided?: string[]; payroll_refs?: string[] }
  slices: BridgeRows['slices']
}

export function marketingSources(ledger: MarketingLedger, accounts: CoaAccount[]): { pnl: PnlSources; cashFlow: CashFlowSources } {
  const lines = ledger.lines.map((l): GlLine => ({
    account_code: l.account_code, debit: Number(l.debit), credit: Number(l.credit), date: l.date, entry_id: String(l.entry), segment: MARKETING_POOL.segment,
    description: null, entry_no: null, entry_description: null, ref_type: null, ref_id: null,
  }))
  const bankCodes = new Set(ledger.bank_codes)
  const of = (kind: MarketingLedger['pool'][number]['kind']) => ledger.pool.filter(r => r.kind === kind)
  const row = (r: MarketingLedger['pool'][number]): PoolRow => ({ amount: Number(r.amount), created_at: r.created_at, description: r.ref, departments: { name: MARKETING_POOL.label } })
  const bridge = bridgeLinesOf({
    // Who paid Marketing back is another department: its voucher's number pairs the two, and its amount is not here.
    paid: [...of('paid').map(row), ...of('received').map(r => ({ ...row(r), amount: 0, departments: null }))],
    received: of('received').map(row), funded: of('funded').map(row), custody: [], accruals: [],
    voided: ledger.flags.voided ?? [], payrollRefs: ledger.flags.payroll_refs ?? [], slices: ledger.slices,
  }, bankCodes)
  return {
    pnl: { lines, accounts, layout: ledger.layouts.pnl ?? null },
    cashFlow: { lines, bridge, accounts, bankCodes, inLayout: ledger.layouts.cash_flow_in ?? null, outLayout: ledger.layouts.cash_flow_out ?? null },
  }
}
