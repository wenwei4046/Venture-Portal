import type { SupabaseClient } from '@supabase/supabase-js'
import { invoicePoolForBillingMode } from '@/lib/cfo-reports'
import { extraBillingModeToSegment, extraSegmentToPool, primeDeptRegistryFromDb } from '@/lib/dept-registry'
import { lineAttributions, receiptShares } from '@/lib/invoice-settlement'

// A customer's advances (2026-12-22 — the user: "如果别的公司多还钱了呢？我想先记录先，到时开单了knock off"): receipts
// recorded as an advance (reference_type 'customer_advance') and what each has left once its knock-offs
// (reference_type 'advance_knock_off', reference_id = the advance) are taken off. Mig 20261222030000.

export interface CustomerAdvance {
  id: string
  no: string | null
  /** YYYY-MM-DD — the day it came in. */
  date: string | null
  payer: string
  companyId: string | null
  amount: number
  used: number
  left: number
  /** The pool it was received into — a knock-off moves its amount from here to the invoice's pool. */
  pool: string
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
type Row = Record<string, unknown>

/** Every advance standing — or, with `party`, that customer's (its company, or its name when billed by name). */
export async function customerAdvances(
  supabase: SupabaseClient,
  party?: { companyId: string | null; name: string | null },
  opts: { withSpent?: boolean } = {},
): Promise<CustomerAdvance[]> {
  let q = supabase
    .from('payment_vouchers')
    .select('id, voucher_no, payment_date, amount, payee_name, payee_company_id, target_pool')
    .eq('reference_type', 'customer_advance')
    .eq('status', 'paid')
    .order('payment_date', { ascending: true })
  if (party?.companyId) q = q.eq('payee_company_id', party.companyId)
  else if (party) {
    const name = (party.name ?? '').trim()
    if (!name) return []
    q = q.is('payee_company_id', null).ilike('payee_name', name.replace(/[%_\\]/g, (c) => `\\${c}`))
  }
  const { data: advances, error } = await q
  if (error) throw new Error(`The advances could not be read: ${error.message}`)
  const list = (advances ?? []) as Row[]
  if (list.length === 0) return []
  const { data: offs, error: offError } = await supabase
    .from('payment_vouchers')
    .select('reference_id, amount')
    .eq('reference_type', 'advance_knock_off')
    .neq('status', 'voided')
    .in('reference_id', list.map((a) => a.id as string))
  if (offError) throw new Error(`The knock-offs could not be read: ${offError.message}`)
  const used = new Map<string, number>()
  for (const o of (offs ?? []) as Row[]) used.set(o.reference_id as string, r2((used.get(o.reference_id as string) ?? 0) + Number(o.amount)))
  return list
    .map((a) => {
      const amount = r2(Number(a.amount))
      const u = used.get(a.id as string) ?? 0
      return {
        id: a.id as string,
        no: (a.voucher_no as string | null) ?? null,
        date: (a.payment_date as string | null) ?? null,
        payer: (a.payee_name as string) ?? '',
        companyId: (a.payee_company_id as string | null) ?? null,
        amount,
        used: u,
        left: r2(amount - u),
        pool: advancePool(a),
      }
    })
    .filter((a) => opts.withSpent || a.left > 0.005)
}

/** The pool an advance came into: its receipt's target pool (a receipt's one source row carries the same pool —
 *  knock_off_advance reads that; anyone who may open an invoice may not read the sources). */
function advancePool(a: Row): string {
  return (a.target_pool as string | null) ?? 'venture_pool'
}

export interface PoolShare {
  pool: string
  amount: number
}

/**
 * The pool(s) a receipt of `amount` on this invoice would credit — as Create receipt does it: an invoice whose lines
 * carry departments of their own (a consolidated payroll invoice among them) gives each department its share;
 * any other goes to its billing mode's pool (2026-12-22, for Knock off advance).
 */
export async function invoicePoolShares(supabase: SupabaseClient, invoiceId: string, amount: number): Promise<PoolShare[]> {
  const { data: inv, error } = await supabase.from('invoices').select('billing_mode, total_amount').eq('id', invoiceId).maybeSingle()
  if (error || !inv) throw new Error(`The invoice could not be read${error ? `: ${error.message}` : ''}`)
  const mode = ((inv as Row).billing_mode as string | null) ?? null
  const total = r2(Number((inv as Row).total_amount ?? 0))
  const registry = await primeDeptRegistryFromDb(supabase)
  if (mode) {
    const { data: lines } = await supabase.from('invoice_lines').select('amount, segment').eq('invoice_id', invoiceId)
    const rows = ((lines ?? []) as Row[]).map((l) => ({ amount: Number(l.amount), segment: (l.segment as string | null) ?? null }))
    if (mode === 'payroll_consolidated' || rows.some((l) => l.segment)) {
      const groups = lineAttributions(rows, mode, {
        modeToSegment: extraBillingModeToSegment(registry),
        segmentToPool: extraSegmentToPool(registry),
      })
      if (groups.length > 1 || (mode === 'payroll_consolidated' && groups.length === 1)) {
        const merged = new Map<string, number>()
        for (const g of receiptShares(groups, total, amount)) if (g.amount > 0) merged.set(g.pool, r2((merged.get(g.pool) ?? 0) + g.amount))
        if (merged.size > 0) return [...merged].map(([pool, a]) => ({ pool, amount: a }))
      }
    }
  }
  return [{ pool: invoicePoolForBillingMode(mode), amount: r2(amount) }]
}

/** What a knock-off fills with: the advance's rest, or the invoice's, whichever is less. */
export const knockOffAmount = (left: number, owed: number): number => r2(Math.max(0, Math.min(left, owed)))

/**
 * Bulk knock-off (2026-12-22 — the user, on Settle 6 invoices: "可以bull settle 吗？" → "可以，帮我加"): the advance
 * goes to the invoices in the order given, each taking what it still owes, until the advance runs out — the last one
 * it reaches may take only part. Amounts in the invoices' order; 0 for those it does not reach.
 */
export function knockOffPlan(left: number, owed: readonly number[]): number[] {
  let rest = r2(left)
  return owed.map((o) => {
    const take = knockOffAmount(rest, o)
    rest = r2(rest - take)
    return take
  })
}

/** What an issued invoice still owes: its total less approved credit notes and the receipts standing on it. */
export async function invoiceOwed(supabase: SupabaseClient, invoiceId: string): Promise<{ no: string | null; status: string; owed: number }> {
  const [{ data: inv, error }, { data: cns }, { data: pvs }] = await Promise.all([
    supabase.from('invoices').select('invoice_no, status, total_amount').eq('id', invoiceId).maybeSingle(),
    supabase.from('credit_notes').select('amount').eq('invoice_id', invoiceId).eq('status', 'approved'),
    supabase.from('payment_vouchers').select('amount').eq('invoice_id', invoiceId).eq('direction', 'credit').neq('status', 'voided'),
  ])
  if (error || !inv) throw new Error(`The invoice could not be read${error ? `: ${error.message}` : ''}`)
  const sum = (rows: unknown) => ((rows ?? []) as Row[]).reduce((t, x) => t + Number(x.amount ?? 0), 0)
  const row = inv as Row
  return {
    no: (row.invoice_no as string | null) ?? null,
    status: row.status as string,
    owed: r2(Math.max(0, Number(row.total_amount ?? 0) - sum(cns) - sum(pvs))),
  }
}

/** One knock-off: the invoice's pool(s) read as a receipt on it would credit them, then knock_off_advance. */
export async function knockOffOne(
  supabase: SupabaseClient,
  a: { invoiceId: string; advanceId: string; amount: number; date: string },
): Promise<{ ok: true; voucherId: string } | { ok: false; reason: string }> {
  const amount = r2(a.amount)
  let pools: PoolShare[]
  try {
    pools = await invoicePoolShares(supabase, a.invoiceId, amount)
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'The invoice’s pool could not be read.' }
  }
  const { data, error } = await supabase.rpc('knock_off_advance', {
    p_invoice_id: a.invoiceId,
    p_advance_id: a.advanceId,
    p_amount: amount,
    p_date: a.date,
    p_pools: pools,
  })
  if (error) return { ok: false, reason: error.message }
  return { ok: true, voucherId: data as string }
}
