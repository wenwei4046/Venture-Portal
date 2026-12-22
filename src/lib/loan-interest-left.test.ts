import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordingSupabase, type RecordedCall } from '@/test/recording-supabase'
import { loanInterestLeft } from './loan-interest-left'

// 2026-12-22 — The Cont's 10,000 (8 Jul, no fixed term, 4.0001%/month): its principal came back by contra on 13 Nov,
// its interest not — the loan page says RM 1,600.04 still to collect. Record repayment takes no more than that.

const LOAN = {
  id: 'loan-cont-10k', status: 'fully_repaid', principal: 10000, base_rate: 0.011201, risk_premium: 0.0288, effective_rate: 0.040001,
  rate_basis: 'month', tenure_months: 1, compound_interest: false, min_pay_interest: false, min_pay_interest_from: null,
  repayment_terms: '利滚利挂账(未定还款) · 利息从放款日起算 · 资金来源: 2990s', disbursement_date: '2026-07-08',
  principal_per_month: null, repayment_start_date: null, repayment_start_month: null, terms_effective_from: null, interest_waived: false,
}
const PRINCIPAL = { payment_date: '2026-11-13', payment_type: 'principal', amount: 10000 }

const db = (repayments: object[]) =>
  recordingSupabase((call: RecordedCall) => (call.table === 'repayments' ? { data: repayments } : { data: [] })).client as unknown as SupabaseClient

describe('a repaid loan’s interest still owed', () => {
  it('is what the loan page shows — RM 1,600.04 on The Cont’s 10,000', async () => {
    expect(await loanInterestLeft(db([PRINCIPAL]), LOAN, '2026-12-22')).toBe(1600.04)
  })
  it('is nothing once it came in', async () => {
    const paid = [PRINCIPAL, { payment_date: '2026-12-22', payment_type: 'interest', amount: 1600.04 }]
    expect(await loanInterestLeft(db(paid), LOAN, '2026-12-22')).toBe(0)
  })
  it('is the rest after part of it came in', async () => {
    const part = [PRINCIPAL, { payment_date: '2026-12-22', payment_type: 'interest', amount: 800.02 }]
    expect(await loanInterestLeft(db(part), LOAN, '2026-12-22')).toBe(800.02)
  })
})
