import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readReconHub } from './recon-read'

/** A client over fixed rows that caps every answer at 1000 rows, as PostgREST does. */
function client(tables: Record<string, unknown[]>): SupabaseClient {
  const from = (table: string) => {
    let range: [number, number] = [0, 999]
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      range: (lo: number, hi: number) => {
        range = [lo, Math.min(hi, lo + 999)]
        return q
      },
      then: (done: (a: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: (tables[table] ?? []).slice(range[0], range[1] + 1), error: null }).then(done),
    }
    return q
  }
  return { from } as unknown as SupabaseClient
}

const bank = (id: string, code: string | null, balance: number) => ({ id, bank_name: id, account_number: null, current_balance: balance, gl_account_code: code, is_primary: false })

// 2026-12-17: the hub took one month of the trial balance for the whole
// balance, and said Hong Leong was 23,834.68 off while its books tied.
describe('readReconHub — a bank against its GL', () => {
  it('adds every month of the account up', async () => {
    const { banks } = await readReconHub(
      client({
        bank_accounts: [bank('hlb', '3000', 33245.76), bank('cash', null, 5)],
        trial_balance: [
          { account_code: '3000', balance: 83053.63 },
          { account_code: '3000', balance: -59218.95 },
          { account_code: '3010', balance: 777 },
          { account_code: '3000', balance: 9411.08 },
        ],
      }),
    )
    expect(banks.map((b) => [b.id, b.gl])).toEqual([['hlb', 33245.76], ['cash', 0]])
  })

  it('reads past the first thousand rows', async () => {
    const months = Array.from({ length: 1200 }, () => ({ account_code: '3000', balance: 1 }))
    const { banks } = await readReconHub(client({ bank_accounts: [bank('hlb', '3000', 1200)], trial_balance: months }))
    expect(banks[0].gl).toBe(1200)
  })
})
