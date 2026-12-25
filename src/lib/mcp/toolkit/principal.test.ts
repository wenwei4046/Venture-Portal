import { describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import type { AgentCaller } from '../caller'
import { runNamed } from '../named'
import { PRINCIPAL } from './principal'

vi.mock('server-only', () => ({}))
vi.mock('@/app/(portal)/approvals/_lib/request-find', () => ({
  findApprovalRequests: async () => ['HV-PV-202612-0001', 'HV-PV-202612-0002'].map(no => ({ id: no, groupId: null, no, title: 'Refund', payee: PAYEE, type: 'Payment voucher', status: 'pending', amount: 90, sentAt: '2026-12-01T02:00:00Z' })),
  requestsTogether: async () => [],
}))

/** As one voucher on the real data names its payee (26 Dec 2026): the NRIC after the name, with no dashes. */
const PAYEE = 'TAN AH KOW (900101145678)'
const claims = { departmentName: 'HR', canApprove: true, approvers: [], requests: [{ id: '1', requestNo: 'PRQ-2612-0001', status: 'pending_approval', kind: 'direct_pay', mine: false, requesterName: 'Wei Ling Ong', departmentName: 'HR', payToSalary: false, payeeName: PAYEE, description: 'Refund, call 601112345678, invoice 123456789012', total: 90, submittedAt: '2026-12-01T02:00:00Z', createdAt: '2026-12-01T02:00:00Z', items: [], shares: [], files: [] }] }

const ask = (name: string, args: Record<string, unknown> = {}) => {
  const db = { rpc: async () => ({ data: claims, error: null }) }
  const user = { id: 'u', name: 'WEI', role: 'principal', permissions: ['claims', 'approve'] } as unknown as User
  return runNamed({ db, user, origin: 'https://portal.test' } as unknown as AgentCaller, PRINCIPAL.find(t => t.name === name)!, args)
}

describe('an NRIC typed into a payee’s name', () => {
  it('is hidden, a phone or an invoice number beside it is not', async () => {
    expect(await ask('department_claims')).toMatchObject({ rows: [{ pays: 'TAN AH KOW ([hidden])', for: 'Refund, call 601112345678, invoice 123456789012', amount: 90 }] })
  })

  it('is hidden in the question asked back, too', async () => {
    const asked = ask('approval_request', { request: 'refund' })
    await expect(asked).rejects.toThrow('HV-PV-202612-0001 (Refund, TAN AH KOW ([hidden]), RM 90')
    await expect(asked).rejects.not.toThrow('900101145678')
  })
})

describe('decided approvals', () => {
  it('reads a quarter at most, and says so before it reads anything', async () => {
    await expect(ask('decided_approvals', { from: '2026-01-01', to: '2026-12-26' })).rejects.toThrow('Ask for 93 days at most in one go.')
  })
})
