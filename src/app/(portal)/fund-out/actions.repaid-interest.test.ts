import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingSupabase, type RecordedCall } from '@/test/recording-supabase'

// 2026-12-22 (the user, on The Cont's 10,000 — principal repaid by contra, RM 1,600.04 interest received later:
// "可以，帮我改"): a fully repaid loan takes the interest it still owes, or a penalty — never principal, never more
// interest than is owed, and not once the rest was waived.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), createClient: vi.fn(), loanInterestLeft: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requirePermission: mocks.requireActionOn, requireActionOn: mocks.requireActionOn, requireAnyActionOn: mocks.requireActionOn, requirePayrollPayoutsActionOn: mocks.requireActionOn }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('@/lib/loan-interest-left', () => ({ loanInterestLeft: mocks.loanInterestLeft }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { recordRepayment } from './actions'

const LOAN = 'loan-cont-10k'
const form = (fields: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}
const book = (loan: Record<string, unknown>) => (call: RecordedCall) => {
  if (call.table === 'loans') return { data: { id: LOAN, principal: 10000, company_id: 'co-cont', iis_account_code: '3513', ...loan } }
  if (call.table === 'bank_accounts') return { data: { id: 'bank-al', gl_account_code: '3010', current_balance: 253245.39 } }
  if (call.table === 'chart_of_accounts') return { data: { code: '3513', parent_code: '3060', is_active: true } }
  return { data: null }
}
const setup = (loan: Record<string, unknown>) => {
  const db = recordingSupabase(book(loan), (fn) => (fn === 'post_journal_entry_as_caller' ? { data: 'je-int' } : {}))
  mocks.createClient.mockResolvedValue(db.client)
  return db
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: new Date('2026-12-22T04:00:00Z'), toFake: ['Date'] })
  mocks.requireActionOn.mockResolvedValue({ id: 'finance-user', role: 'finance', permissions: ['treasury'] })
  mocks.loanInterestLeft.mockResolvedValue(1600.04)
})

describe('recording on a fully repaid loan', () => {
  it('takes the interest still owed, into the bank picked', async () => {
    const db = setup({ status: 'fully_repaid', interest_waived: false })
    await recordRepayment(form({ loan_id: LOAN, payment_type: 'interest', amount: '1600.04', payment_date: '2026-12-22', bank_account_id: 'bank-al' }))
    expect(db.writes('repayments').map((w) => w.values)).toEqual([
      expect.objectContaining({ loan_id: LOAN, payment_type: 'interest', amount: 1600.04, payment_date: '2026-12-22', journal_entry_id: 'je-int' }),
    ])
    const lines = (db.rpcs.find((r) => r.fn === 'post_journal_entry_as_caller')?.args as { p_lines: Array<{ account_code: string; debit?: number; credit?: number }> }).p_lines
    expect(lines[0]).toMatchObject({ account_code: '3010', debit: 1600.04 })
    expect(db.rpcs.filter((r) => r.fn === 'bump_bank_balance').map((r) => r.args)).toEqual([{ p_bank_account_id: 'bank-al', p_delta: 1600.04 }])
    expect(db.writes('venture_pool')).toEqual([])
  })

  it('refuses more interest than is owed, before anything is written', async () => {
    const db = setup({ status: 'fully_repaid', interest_waived: false })
    await expect(recordRepayment(form({ loan_id: LOAN, payment_type: 'interest', amount: '1700', payment_date: '2026-12-22' }))).rejects.toThrow(/exceeds the 1600\.04 still owed/)
    expect(db.writes()).toEqual([])
    expect(db.rpcs).toEqual([])
  })

  it('refuses principal', async () => {
    const db = setup({ status: 'fully_repaid', interest_waived: false })
    await expect(recordRepayment(form({ loan_id: LOAN, payment_type: 'principal', amount: '100', payment_date: '2026-12-22' }))).rejects.toThrow(/fully repaid/)
    expect(db.writes()).toEqual([])
  })

  it('refuses once the rest was waived', async () => {
    const db = setup({ status: 'fully_repaid', interest_waived: true })
    await expect(recordRepayment(form({ loan_id: LOAN, payment_type: 'interest', amount: '100', payment_date: '2026-12-22' }))).rejects.toThrow(/waived/)
    expect(db.writes()).toEqual([])
  })

  it('still refuses a cancelled loan', async () => {
    const db = setup({ status: 'cancelled' })
    await expect(recordRepayment(form({ loan_id: LOAN, payment_type: 'interest', amount: '100', payment_date: '2026-12-22' }))).rejects.toThrow(/cancelled loan/)
    expect(db.writes()).toEqual([])
  })
})
