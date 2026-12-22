import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordingSupabase, type RecordedCall } from '@/test/recording-supabase'
import { customerAdvances, knockOffAmount } from './customer-advance'

// 2026-12-22 — a customer's advances and what each has left once its knock-offs are taken off.

const ADVANCES = [
  { id: 'a1', voucher_no: 'HV-OR-202612-0901', payment_date: '2026-12-01', amount: 5000, payee_name: 'Hookka', payee_company_id: 'hk' },
  { id: 'a2', voucher_no: 'HV-OR-202612-0902', payment_date: '2026-12-10', amount: 1000, payee_name: 'Hookka', payee_company_id: 'hk' },
]
const OFFS = [
  { reference_id: 'a1', amount: 3000 },
  { reference_id: 'a2', amount: 1000 },
]
const db = () =>
  recordingSupabase((c: RecordedCall) =>
    c.table === 'payment_vouchers' && c.chain.some((x) => JSON.stringify(x).includes('advance_knock_off')) ? { data: OFFS } : { data: ADVANCES },
  )

describe('customerAdvances', () => {
  it('takes each knock-off off its advance and leaves out the used-up ones', async () => {
    const r = db()
    const list = await customerAdvances(r.client as unknown as SupabaseClient, { companyId: 'hk', name: 'Hookka' })
    expect(list.map((a) => [a.no, a.amount, a.used, a.left])).toEqual([['HV-OR-202612-0901', 5000, 3000, 2000]])
  })
  it('with withSpent, keeps the used-up ones too', async () => {
    const list = await customerAdvances(db().client as unknown as SupabaseClient, undefined, { withSpent: true })
    expect(list.map((a) => a.left)).toEqual([2000, 0])
  })
  it('asks by company when billed to one', async () => {
    const r = db()
    await customerAdvances(r.client as unknown as SupabaseClient, { companyId: 'hk', name: 'Hookka' })
    expect(JSON.stringify(r.calls[0].chain)).toContain('payee_company_id')
  })
  it('no name, no advances', async () => {
    expect(await customerAdvances(db().client as unknown as SupabaseClient, { companyId: null, name: '  ' })).toEqual([])
  })
})

describe('knockOffAmount', () => {
  it('is the less of what the advance has left and what the invoice still owes', () => {
    expect(knockOffAmount(5000, 3000)).toBe(3000) // the invoice smaller: paid in full, 2,000 stays
    expect(knockOffAmount(2000, 8000)).toBe(2000) // the invoice bigger: 6,000 still to receive
    expect(knockOffAmount(0, 100)).toBe(0)
  })
})
