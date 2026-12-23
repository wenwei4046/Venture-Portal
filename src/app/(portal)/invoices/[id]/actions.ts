'use server'

import { revalidatePath } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { customerAdvances, invoiceOwed, knockOffOne, type CustomerAdvance } from '@/lib/customer-advance'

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
  const res = await knockOffOne(supabase as never, input)
  if (!res.ok) return res
  revalidatePath(`/invoices/${input.invoiceId}`)
  revalidatePath('/statements')
  revalidatePath('/receipts')
  return res
}

/**
 * The advances that may pay these invoices (Settle's "Paid from", 2026-12-22 — "可以bull settle 吗？" → "可以，帮我加"):
 * the one customer they are all billed to (a company, or one name), its advances with money left. None when they are
 * billed to more than one, to a department, or the reader may not knock off.
 */
export async function advancesForInvoices(invoiceIds: string[]): Promise<CustomerAdvance[]> {
  try {
    await requireActionOn(['/invoices/[id]', '/statements'], 'treasury', 'create')
  } catch {
    return []
  }
  if (invoiceIds.length === 0) return []
  const supabase = await createClient()
  const { data } = await supabase
    .from('invoices')
    .select('billable_to_type, company_id, billable_to_freetext_name, status')
    .in('id', invoiceIds)
  const rows = (data ?? []) as Array<{ billable_to_type: string; company_id: string | null; billable_to_freetext_name: string | null; status: string }>
  if (rows.length !== invoiceIds.length || rows.some((r) => r.status !== 'issued')) return []
  const keys = new Set(
    rows.map((r) =>
      r.billable_to_type === 'subsidiary' && r.company_id
        ? `c:${r.company_id}`
        : r.billable_to_type === 'freetext'
          ? `n:${(r.billable_to_freetext_name ?? '').trim().toLowerCase()}`
          : 'x',
    ),
  )
  if (keys.size !== 1 || keys.has('x') || keys.has('n:')) return []
  const first = rows[0]
  return customerAdvances(supabase as never, {
    companyId: first.billable_to_type === 'subsidiary' ? first.company_id : null,
    name: first.billable_to_type === 'freetext' ? first.billable_to_freetext_name : null,
  }).catch(() => [])
}

/**
 * Settle several invoices from one advance: in the order given, each takes what it still owes until the advance runs
 * out (knockOffPlan) — each a knock-off of its own (knock_off_advance: same customer, its pool moved, no bank, no
 * journal entry). Stops at the first refusal and says what was done before it.
 */
export async function knockOffAdvanceMany(input: {
  invoiceIds: string[]
  advanceId: string
  date: string
}): Promise<{ ok: true; count: number; total: number; left: number; partNo: string | null } | { ok: false; reason: string }> {
  await requireActionOn(['/invoices/[id]', '/statements'], 'treasury', 'create')
  if (input.invoiceIds.length === 0) return { ok: false, reason: 'Choose the invoices to knock off.' }
  if (!input.advanceId) return { ok: false, reason: 'Choose the advance to knock off.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '')) return { ok: false, reason: 'Enter the knock-off date.' }
  const supabase = await createClient()
  const r2 = (n: number) => Math.round(n * 100) / 100
  const { data: leftRaw, error: leftErr } = await supabase.rpc('customer_advance_left' as never, { p_advance: input.advanceId } as never)
  if (leftErr) return { ok: false, reason: leftErr.message }
  let left = r2(Number(leftRaw ?? 0))
  if (!(left > 0.005)) return { ok: false, reason: 'That advance has nothing left.' }
  let count = 0
  let total = 0
  let partNo: string | null = null
  for (const invoiceId of input.invoiceIds) {
    if (left <= 0.005) break
    let owed: Awaited<ReturnType<typeof invoiceOwed>>
    try {
      owed = await invoiceOwed(supabase as never, invoiceId)
    } catch (e) {
      return stopped(count, total, e instanceof Error ? e.message : 'An invoice could not be read.')
    }
    if (owed.status !== 'issued' || owed.owed <= 0.005) continue
    const amount = r2(Math.min(left, owed.owed))
    const res = await knockOffOne(supabase as never, { invoiceId, advanceId: input.advanceId, amount, date: input.date })
    if (!res.ok) return stopped(count, total, `${owed.no ?? 'An invoice'}: ${res.reason}`)
    count += 1
    total = r2(total + amount)
    left = r2(left - amount)
    if (amount < owed.owed - 0.005) partNo = owed.no
    revalidatePath(`/invoices/${invoiceId}`)
  }
  revalidatePath('/statements')
  revalidatePath('/receipts')
  if (count === 0) return { ok: false, reason: 'None of these invoices still owes anything.' }
  return { ok: true, count, total, left, partNo }
}

function stopped(count: number, total: number, reason: string): { ok: false; reason: string } {
  if (count > 0) {
    revalidatePath('/statements')
    revalidatePath('/receipts')
  }
  const done = count > 0 ? ` ${count} ${count === 1 ? 'invoice was' : 'invoices were'} knocked off before it (RM ${total.toFixed(2)}).` : ''
  return { ok: false, reason: `${reason}${done}` }
}
