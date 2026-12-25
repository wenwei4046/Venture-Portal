import type { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/paginate'

// The Invoice Payout Pool, read: its balance and its latest hundred movements. The page and the AI connector's
// invoice_payout_pool (lib/mcp/toolkit/finance.ts) say the same figures.

type Client = Awaited<ReturnType<typeof createClient>>

export async function readInvoicePayoutPool(supabase: Client) {
  const { data: transactions } = await supabase
    .from('invoice_payout_pool')
    .select('*, directors(code, name)')
    .order('created_at', { ascending: false })
    .limit(100)

  // Calculate balance — over every pool row, in 1000-row pages (2026-10-08):
  // past PostgREST's cap an unranged read would short the balance silently.
  // A failed read still shows the empty pool it always did.
  const allTxns = await fetchAllRows((lo, hi) =>
    supabase.from('invoice_payout_pool').select('transaction_type, amount').order('id').range(lo, hi),
  ).catch(() => null)

  let balance = 0
  for (const t of allTxns ?? []) {
    const amt = Number(t.amount)
    if (t.transaction_type === 'accumulate') {
      balance += amt
    } else {
      balance -= amt
    }
  }

  return { transactions, balance }
}
