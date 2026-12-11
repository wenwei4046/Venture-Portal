import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withActions } from '@/test/with-actions'
import { recordingSupabase, type RecordedCall } from '@/test/recording-supabase'

// 2026-12-11: a new fund source approved with no account. ensure_deal_accounts refused ("The fund source has no
// account") only after the approval was marked approved, the source activated and the Venture Pool and bank credited,
// so its GL entry was never posted. The accounts are made first now: a refusal leaves everything as it was.

const mocks = vi.hoisted(() => ({ requirePermission: vi.fn(), createClient: vi.fn(), redirect: vi.fn(), ensureDealAccounts: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requirePermission: mocks.requirePermission, requireActionOn: mocks.requirePermission, requireAnyActionOn: mocks.requirePermission, requirePayrollPayoutsActionOn: mocks.requirePermission, requireApproverOn: mocks.requirePermission, requireApprovalQueue: mocks.requirePermission }))
vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/lib/slack', () => ({ notifyApprovalDecision: vi.fn(async () => undefined), notifyNewApproval: vi.fn(async () => undefined) }))
vi.mock('@/lib/loans-coa', () => ({ resolveLoansReceivableLeaf: vi.fn(async () => '3051'), ensureDealAccounts: mocks.ensureDealAccounts }))

import { approveRequest } from './actions'

const fundSourceDb = (sourceType: string) =>
  recordingSupabase((call: RecordedCall) => {
    if (call.table === 'approval_requests' && call.op === 'select') {
      return { data: { id: 'ap', request_type: 'new_fund_source', reference_id: 'fs-1', description: 'New fund source', group_id: null, status: 'pending', requested_by: 'finance' } }
    }
    if (call.table === 'fund_sources' && call.op === 'select') {
      return { data: { id: 'fs-1', amount: 10000, source_type: sourceType, from_company_id: 'hc', from_director_id: null, from_department_id: null, effective_date: '2026-10-26', account_code: null, bank_account_id: 'bank-1' } }
    }
    if (call.table === 'bank_accounts' && call.op === 'select') return { data: { id: 'bank-1', current_balance: 1000, gl_account_code: '3000' } }
    if (call.table === 'period_locks') return { data: null }
    return {}
  }, () => ({ data: 'je-1' }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requirePermission.mockResolvedValue(withActions({ id: 'principal', name: 'Principal', role: 'principal', permissions: ['approvals'] }))
  mocks.redirect.mockImplementation(() => { throw new Error('NEXT_REDIRECT') })
})

const approve = () => {
  const form = new FormData()
  form.set('id', 'ap')
  return approveRequest(form)
}

describe('approving a new fund source', () => {
  it('makes its accounts before anything is recorded — a refusal leaves the request pending, no pool or bank move', async () => {
    const db = fundSourceDb('subsidiary')
    mocks.createClient.mockResolvedValue(db.client)
    mocks.ensureDealAccounts.mockRejectedValue(new Error("The deal's own account could not be made: boom"))
    await expect(approve()).rejects.toThrow('boom')
    expect(mocks.ensureDealAccounts).toHaveBeenCalledWith(db.client, 'fund_source', 'fs-1')
    expect(db.writes('approval_requests')).toEqual([])
    expect(db.writes('fund_sources')).toEqual([])
    expect(db.writes('venture_pool')).toEqual([])
    expect(db.writes('bank_accounts')).toEqual([])
  })

  it('makes them first, then approves', async () => {
    const db = fundSourceDb('subsidiary')
    mocks.createClient.mockResolvedValue(db.client)
    let writesBefore = -1
    mocks.ensureDealAccounts.mockImplementation(async () => { writesBefore = db.writes().length })
    await expect(approve()).rejects.toThrow('NEXT_REDIRECT')
    expect(writesBefore).toBe(0)
    expect(db.writes('approval_requests')).toHaveLength(1)
    expect(db.writes('venture_pool')).toHaveLength(1)
  })

  it('a department-pool transfer gets no deal account', async () => {
    const db = fundSourceDb('department_pool')
    mocks.createClient.mockResolvedValue(db.client)
    await expect(approve()).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.ensureDealAccounts).not.toHaveBeenCalled()
  })
})
