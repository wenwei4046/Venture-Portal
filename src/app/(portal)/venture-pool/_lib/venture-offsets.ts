import type { createClient } from '@/lib/supabase/server'
import { officeTime } from '@/lib/office-time'
import type { PoolLine } from '../_components/PoolLedgerTable'

// What departments and Venture (Office) paid each other with no bank movement
// (2026-12-29): the hidden Venture Office department's dept_pools rows — the
// slice Dept Pool's Venture (Office) row and the dashboard's Venture Pool card
// always added to the bank lines, and this page did not. Read by the page, the
// phone app (both through `readVenturePool`) and the Export.
//
// The directors' 5% co-saving comes in this way: an inter-billing invoice on
// 5070 Director Co-Saving, settled by netting. Venture spends its own pool and fund
// first and the 5% last (the user, 2026-12-29: "他会优先扣自己的pool 和 fund，
// 之后才会动到打进来的 5%").

type Client = Awaited<ReturnType<typeof createClient>>

const IN = new Set(['np_in', 'void_in', 'jv_in'])
const OUT = new Set(['expense_out', 'inter_billing_out', 'void_out', 'jv_out'])
const VOID = new Set(['void_in', 'void_out'])
const REF = /HV-(?:OR|PV)-\d+-\d+/

const r2 = (n: number) => Math.round(n * 100) / 100

export interface OffsetRow {
  id: string
  transaction_type: string
  amount: number | string | null
  description: string | null
  created_at: string
  /** A receipt of the directors' 5%. */
  co_saving: boolean
}

export interface VentureOffsets {
  lines: PoolLine[]
  /** The directors' 5% received to date. */
  coSaving: number
}

/** Pure: the pool rows as ledger lines. A voided voucher's rows (they net to nothing) are left out, as the bank's
 *  reversal pairs are. */
export function offsetLines(rows: readonly OffsetRow[]): VentureOffsets {
  const read = rows
    .filter((r) => IN.has(r.transaction_type) || OUT.has(r.transaction_type))
    .map((r) => ({
      row: r,
      ref: REF.exec(r.description ?? '')?.[0] ?? null,
      amount: (IN.has(r.transaction_type) ? 1 : -1) * Number(r.amount ?? 0),
    }))
  const byRef = new Map<string, { net: number; voided: boolean }>()
  for (const { row, ref, amount } of read) {
    if (!ref) continue
    const t = byRef.get(ref) ?? { net: 0, voided: false }
    byRef.set(ref, { net: r2(t.net + amount), voided: t.voided || VOID.has(row.transaction_type) })
  }
  const live = read.filter(({ ref }) => {
    const t = ref ? byRef.get(ref) : undefined
    return !(t?.voided && t.net === 0)
  })
  let coSaving = 0
  const lines = live.map(({ row, amount }): PoolLine => {
    if (row.co_saving) coSaving = r2(coSaving + amount)
    return {
      id: `dp-${row.id}`,
      date: officeTime(row.created_at).format('YYYY-MM-DD'),
      type: row.co_saving ? 'Director co-saving' : 'Inter-billing',
      dir: amount >= 0 ? 'in' : 'out',
      description: (row.description ?? '—').replace(/^PV\s+/, '').replace('Venture (Office) cash offset — ', ''),
      amount,
    }
  })
  return { lines, coSaving }
}

/** `venture_pool_offsets()` (mig 20261229120000): whoever reads the Venture Pool may ask, though `dept_pools` itself is
 *  closed to them; it says which rows are the 5% (receipts of an invoice on 5070 Director Co-Saving). */
export async function readVentureOffsets(supabase: Client): Promise<VentureOffsets> {
  const { data, error } = await supabase.rpc('venture_pool_offsets' as never)
  if (error) throw new Error(`What departments paid the Venture Pool could not be read: ${error.message}`)
  return offsetLines((data ?? []) as unknown as OffsetRow[])
}

export interface VentureFunds {
  /** Venture's own pool and fund. */
  own: number
  /** The 5% not spent yet, and what of it was. */
  saving: number
  savingUsed: number
}

/** Pure: the balance in two — own money is spent first, so the 5% is whole until the balance falls below it. */
export function splitVentureFunds(balance: number, received: number): VentureFunds {
  const saving = r2(Math.min(Math.max(balance, 0), Math.max(received, 0)))
  return { own: r2(balance - saving), saving, savingUsed: r2(Math.max(received, 0) - saving) }
}
