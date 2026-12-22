import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingSupabase } from '@/test/recording-supabase'

// 2026-12-22 — Knock off advance on an invoice: knock_off_advance does the checking; its refusal comes back in words.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.requireActionOn }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

import { knockOffAdvance } from './actions'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireActionOn.mockResolvedValue({ id: 'finance-user' })
})

describe('knockOffAdvance', () => {
  it('asks knock_off_advance with the invoice, the advance, the amount and the day', async () => {
    const db = recordingSupabase(
      (c) => (c.table === 'invoices' ? { data: { billing_mode: 'hr_attribution', total_amount: 3000 } } : c.table === 'invoice_lines' ? { data: [] } : {}),
      (fn) => (fn === 'knock_off_advance' ? { data: 'pv-ko' } : {}),
    )
    mocks.createClient.mockResolvedValue(db.client)
    const res = await knockOffAdvance({ invoiceId: 'inv-1', advanceId: 'adv-1', amount: 2999.999, date: '2026-12-22' })
    expect(res).toEqual({ ok: true, voucherId: 'pv-ko' })
    // …and the pool a receipt on the invoice would credit — HR's, for an HR invoice — where the advance's money moves.
    expect(db.rpcs.filter((r) => r.fn === 'knock_off_advance')).toEqual([
      {
        fn: 'knock_off_advance',
        args: { p_invoice_id: 'inv-1', p_advance_id: 'adv-1', p_amount: 3000, p_date: '2026-12-22', p_pools: [{ pool: 'dept_pool_hr', amount: 3000 }] },
      },
    ])
    expect(mocks.requireActionOn).toHaveBeenCalledWith(['/invoices/[id]', '/statements'], 'treasury', 'create')
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/invoices/inv-1')
  })
  it('answers a refusal in words', async () => {
    const db = recordingSupabase(
      (c) => (c.table === 'invoices' ? { data: { billing_mode: 'hr_attribution', total_amount: 3000 } } : {}),
      (fn) => (fn === 'knock_off_advance' ? { error: { message: 'The advance HV-OR-202612-0901 has RM 2,000.00 left' } } : {}),
    )
    mocks.createClient.mockResolvedValue(db.client)
    expect(await knockOffAdvance({ invoiceId: 'inv-1', advanceId: 'adv-1', amount: 2500, date: '2026-12-22' })).toEqual({
      ok: false,
      reason: 'The advance HV-OR-202612-0901 has RM 2,000.00 left',
    })
  })
  it('asks for what is missing before going to the database', async () => {
    const db = recordingSupabase()
    mocks.createClient.mockResolvedValue(db.client)
    expect(await knockOffAdvance({ invoiceId: 'inv-1', advanceId: '', amount: 1, date: '2026-12-22' })).toEqual({ ok: false, reason: 'Choose the advance to knock off.' })
    expect(await knockOffAdvance({ invoiceId: 'inv-1', advanceId: 'a', amount: 0, date: '2026-12-22' })).toEqual({ ok: false, reason: 'Enter the amount to knock off.' })
    expect(await knockOffAdvance({ invoiceId: 'inv-1', advanceId: 'a', amount: 1, date: '' })).toEqual({ ok: false, reason: 'Enter the knock-off date.' })
    expect(db.rpcs).toEqual([])
  })
})
