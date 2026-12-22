'use server'

import { revalidatePath } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { invoicePoolShares } from '@/lib/customer-advance'

// Knock off an advance against this invoice (2026-12-22 — the user: "到时开单了knock off"; "我到时开的单看你会多会少过
// advance的钱哦"): knock_off_advance (mig 20261222030000) checks it is the same customer, takes no more than the advance
// has left nor the invoice still owes, and writes a receipt on the invoice with no bank and no journal entry. The
// amount moves from the advance's pool to the pool(s) a receipt on this invoice would credit ("可以，帮我加").
export async function knockOffAdvance(input: {
  invoiceId: string
  advanceId: string
  amount: number
  date: string
}): Promise<{ ok: true; voucherId: string } | { ok: false; reason: string }> {
  await requireActionOn(['/invoices/[id]', '/statements'], 'treasury', 'create')
  if (!input.invoiceId || !input.advanceId) return { ok: false, reason: 'Choose the advance to knock off.' }
  if (!(input.amount > 0)) return { ok: false, reason: 'Enter the amount to knock off.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '')) return { ok: false, reason: 'Enter the knock-off date.' }
  const supabase = await createClient()
  const amount = Math.round(input.amount * 100) / 100
  let pools
  try {
    pools = await invoicePoolShares(supabase as never, input.invoiceId, amount)
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'The invoice’s pool could not be read.' }
  }
  const { data, error } = await supabase.rpc('knock_off_advance' as never, {
    p_invoice_id: input.invoiceId,
    p_advance_id: input.advanceId,
    p_amount: amount,
    p_date: input.date,
    p_pools: pools,
  } as never)
  if (error) return { ok: false, reason: error.message }
  revalidatePath(`/invoices/${input.invoiceId}`)
  revalidatePath('/statements')
  revalidatePath('/receipts')
  return { ok: true, voucherId: data as unknown as string }
}
