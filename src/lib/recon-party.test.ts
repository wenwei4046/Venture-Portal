import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PermissionHolder } from './permissions'
import { bookLineWords, fetchReconParties } from './recon-party'

// Bank Reconciliation names who a book line is with (2026-12-17).
const LOAN = '23f17b58-d90d-4ad2-8a48-bd4e8dfd25e4'
const TABLES: Record<string, Array<Record<string, unknown>>> = {
  loans: [{ id: LOAN, company_id: 'c-carres', repayment_terms: 'RM 200k · [LO#1]' }],
  payment_vouchers: [
    { id: 'pv-cont', payee_name: 'The Cont', voucher_type: 'expense', reference_type: null },
    { id: 'pv-pay', payee_name: 'A Person', voucher_type: 'other', reference_type: 'payroll_disbursement' },
    { id: 'pv-dash', payee_name: '—', voucher_type: 'billing_payment', reference_type: null },
  ],
  fund_sources: [
    { id: 'fs-co', from_company_id: 'c-hc', from_director_id: null, from_freetext_name: null },
    { id: 'fs-dir', from_company_id: null, from_director_id: 'd-1', from_freetext_name: null },
  ],
  companies: [{ id: 'c-carres', name: 'Carres' }, { id: 'c-hc', name: 'HOUZS Century' }],
  directors: [{ id: 'd-1', name: 'Lim Wei Siang' }],
}
function fake() {
  const asked: Array<{ table: string; n: number }> = []
  const db = {
    from: (table: string) => ({
      select: () => {
        const all = { data: TABLES[table] }
        return Object.assign(Promise.resolve(all), {
          in: (_: string, ids: string[]) => {
            asked.push({ table, n: ids.length })
            return Promise.resolve({ data: TABLES[table].filter((r) => ids.includes(r.id as string)) })
          },
        })
      },
    }),
  } as unknown as SupabaseClient
  return { db, asked }
}
const FINANCE = { role: 'finance', permissions: ['treasury', 'reconciliation'] } as unknown as PermissionHolder
const RECON_ONLY = { role: 'finance', permissions: ['reconciliation'] } as unknown as PermissionHolder
const ref = (reference_type: string, reference_id: string, description = '') => ({ reference_type, reference_id, description })

describe('who a book line is with', () => {
  it('a loan repayment says who and which loan where it said the loan id', async () => {
    const e = ref('repayment', LOAN, `Loan principal repayment — ${LOAN}`)
    const parties = await fetchReconParties(fake().db, FINANCE, [e])
    expect(bookLineWords(e, 'Bank — principal received', parties)).toEqual({ party: 'Carres', description: 'Loan principal repayment [LO#1] · Bank — principal received' })
  })

  it('a payment’s payee stands apart from its words, whether or not they say it', async () => {
    const a = ref('payment_voucher', 'pv-cont', 'PV HV-PV-202611-0685: Partial - Loan Repayment')
    const b = ref('payment_voucher', 'pv-cont', 'Loan disbursement to THE CONT')
    const parties = await fetchReconParties(fake().db, FINANCE, [a, b])
    expect(bookLineWords(a, null, parties)).toEqual({ party: 'The Cont', description: 'PV HV-PV-202611-0685: Partial - Loan Repayment' })
    expect(bookLineWords(b, null, parties)).toEqual({ party: 'The Cont', description: 'Loan disbursement to THE CONT' })
  })

  it('a payroll voucher never gains a person’s name, and a placeholder payee is no name', async () => {
    const parties = await fetchReconParties(fake().db, FINANCE, [ref('payment_voucher', 'pv-pay'), ref('payment_voucher', 'pv-dash')])
    expect(parties.size).toBe(0)
    expect(bookLineWords(ref('payment_voucher', 'pv-pay', 'Payroll net Nov 2026'), null, parties)).toEqual({ party: null, description: 'Payroll net Nov 2026' })
  })

  it('money borrowed says who lent it — a company or a director', async () => {
    const parties = await fetchReconParties(fake().db, FINANCE, [ref('fund_source', 'fs-co'), ref('fund_source', 'fs-dir')])
    expect(parties.get('fs-co')?.name).toBe('HOUZS Century')
    expect(bookLineWords(ref('fund_source', 'fs-dir', 'New fund source'), null, parties)).toEqual({ party: 'Lim Wei Siang', description: 'New fund source' })
  })

  it('asks for many vouchers a chunk at a time, each once', async () => {
    const { db, asked } = fake()
    const many = Array.from({ length: 400 }, (_, i) => ref('payment_voucher', `pv-${i}`))
    await fetchReconParties(db, FINANCE, [...many, ...many])
    expect(asked.map((a) => a.n)).toEqual([150, 150, 100])
  })

  it('a reader without the treasury asks for nothing and reads the words as posted', async () => {
    const { db, asked } = fake()
    const parties = await fetchReconParties(db, RECON_ONLY, [ref('payment_voucher', 'pv-cont')])
    expect(parties.size).toBe(0)
    expect(asked).toEqual([])
  })

  it('an entry with no reference is as it was posted', () => {
    expect(bookLineWords({ reference_type: null, reference_id: null, description: 'Bank charge' }, 'fee', new Map())).toEqual({ party: null, description: 'Bank charge · fee' })
  })
})
