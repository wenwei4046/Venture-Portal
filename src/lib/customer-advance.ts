import type { SupabaseClient } from '@supabase/supabase-js'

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
    .select('id, voucher_no, payment_date, amount, payee_name, payee_company_id')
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
      }
    })
    .filter((a) => opts.withSpent || a.left > 0.005)
}

/** What a knock-off fills with: the advance's rest, or the invoice's, whichever is less. */
export const knockOffAmount = (left: number, owed: number): number => r2(Math.max(0, Math.min(left, owed)))
