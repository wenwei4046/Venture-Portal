import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingSupabase } from '@/test/recording-supabase'

// 2026-12-22 — Knock off advance on an invoice: knock_off_advance does the checking; its refusal comes back in words.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), createClient: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.requireActionOn }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

import { advancesForInvoices, knockOffAdvance, knockOffAdvanceMany } from './actions'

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

describe('knockOffAdvanceMany — Settle, paid from an advance', () => {
  const invs: Record<string, { invoice_no: string; status: string; total_amount: number; billing_mode: string }> = {
    i1: { invoice_no: 'HV-INV-1', status: 'issued', total_amount: 600, billing_mode: 'hr_attribution' },
    i2: { invoice_no: 'HV-INV-2', status: 'issued', total_amount: 600, billing_mode: 'marketing_project' },
    i3: { invoice_no: 'HV-INV-3', status: 'issued', total_amount: 600, billing_mode: 'hr_attribution' },
  }
  const idOf = (chain: unknown[]) => JSON.stringify(chain).match(/"(i\d)"/)?.[1] ?? ''
  const database = (fail?: string) =>
    recordingSupabase(
      (c) =>
        c.table === 'invoices' ? { data: invs[idOf(c.chain)] } : c.table === 'invoice_lines' || c.table === 'credit_notes' || c.table === 'payment_vouchers' ? { data: [] } : {},
      (fn, args) =>
        fn === 'customer_advance_left'
          ? { data: 1000 }
          : fn === 'knock_off_advance'
            ? (args as { p_invoice_id: string }).p_invoice_id === fail
              ? { error: { message: 'The period of Dec 2026 is locked' } }
              : { data: `ko-${(args as { p_invoice_id: string }).p_invoice_id}` }
            : {},
    )

  it('knocks the advance off each in turn until it runs out — the last it reaches in part', async () => {
    const db = database()
    mocks.createClient.mockResolvedValue(db.client)
    const res = await knockOffAdvanceMany({ invoiceIds: ['i1', 'i2', 'i3'], advanceId: 'adv', date: '2026-12-22' })
    expect(res).toEqual({ ok: true, count: 2, total: 1000, left: 0, partNo: 'HV-INV-2' })
    const calls = db.rpcs.filter((r) => r.fn === 'knock_off_advance').map((r) => r.args as Record<string, unknown>)
    expect(calls.map((a) => [a.p_invoice_id, a.p_amount])).toEqual([
      ['i1', 600],
      ['i2', 400],
    ])
    expect(calls[1].p_pools).toEqual([{ pool: 'dept_pool_marketing', amount: 400 }])
  })

  it('stops at a refusal and says what was done before it', async () => {
    const db = database('i2')
    mocks.createClient.mockResolvedValue(db.client)
    expect(await knockOffAdvanceMany({ invoiceIds: ['i1', 'i2', 'i3'], advanceId: 'adv', date: '2026-12-22' })).toEqual({
      ok: false,
      reason: 'HV-INV-2: The period of Dec 2026 is locked 1 invoice was knocked off before it (RM 600.00).',
    })
  })
})

describe('advancesForInvoices', () => {
  it('none when the invoices are billed to more than one customer', async () => {
    const db = recordingSupabase((c) =>
      c.table === 'invoices'
        ? {
            data: [
              { billable_to_type: 'subsidiary', company_id: 'c1', billable_to_freetext_name: null, status: 'issued' },
              { billable_to_type: 'subsidiary', company_id: 'c2', billable_to_freetext_name: null, status: 'issued' },
            ],
          }
        : {},
    )
    mocks.createClient.mockResolvedValue(db.client)
    expect(await advancesForInvoices(['a', 'b'])).toEqual([])
  })
  it('none for a reader who may not knock off', async () => {
    mocks.requireActionOn.mockRejectedValueOnce(new Error('no'))
    expect(await advancesForInvoices(['a'])).toEqual([])
  })
})
