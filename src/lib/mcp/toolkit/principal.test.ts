import { describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import type { AgentCaller } from '../caller'
import { runNamed } from '../named'
import { PRINCIPAL } from './principal'

vi.mock('server-only', () => ({}))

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
})

describe('what a claim was for', () => {
  // 2026-12-27 (Marketing View v2, note 12): a task or a campaign of Marketing's, none, or not asked.
  it('says the task or campaign, and finds it by that', async () => {
    const was = claims.requests
    const co = { code: 'HC', name: 'Houzs Century', dot: '' }
    const camp = { id: 'c', code: 'CMP-HC-2612-001', name: 'Mid Valley fair', co }
    claims.requests = [
      { ...was[0], id: '1', requestNo: 'PRQ-1', attached: { kind: 'task', id: 't', code: 'TSK-HC-2612-021', name: 'Booth backdrop', co, campaign: camp } },
      { ...was[0], id: '2', requestNo: 'PRQ-2', attached: { kind: 'campaign', ...camp, gone: true } },
      { ...was[0], id: '3', requestNo: 'PRQ-3', unattached: true },
      { ...was[0], id: '4', requestNo: 'PRQ-4' },
    ] as typeof was
    const rows = async (search?: string) => ((await ask('department_claims', search ? { search } : {})) as { rows: { number: string; attached_to?: string }[] }).rows.map(r => [r.number, r.attached_to])
    expect(await rows()).toEqual([
      ['PRQ-1', 'task TSK-HC-2612-021 Booth backdrop (Houzs Century), part of campaign CMP-HC-2612-001 Mid Valley fair'], ['PRQ-2', 'campaign CMP-HC-2612-001 Mid Valley fair (Houzs Century), deleted since'],
      ['PRQ-3', 'none'], ['PRQ-4', undefined],
    ])
    expect((await rows('mid valley')).map(r => r[0])).toEqual(['PRQ-1', 'PRQ-2'])
    claims.requests = was
  })
})

describe('a request edited while it waits', () => {
  it('tells whoever approves it what it was → what it is, and no account number', async () => {
    const was = claims.requests
    const snap = { kind: 'direct_pay', departmentName: 'HR', total: 90, payToSalary: false, payeeName: 'Print Shop', payeeBank: 'CIMB', payeeAccount: '8001234567', items: [{ description: 'Flyers', amount: 90 }], files: [], byHeadcount: false, shares: [], attached: null, unattached: false }
    claims.requests = [{ ...was[0], edits: [{ id: 'e', at: '2026-12-01T03:00:00Z', byName: 'Wei Ling Ong', approvedAt: null, approvedByName: null, accountChanged: false, was: snap, now: { ...snap, payeeName: 'Print House' } }] }] as unknown as typeof was
    const answer = await ask('department_claims') as { rows: object[] }
    expect(answer.rows).toMatchObject([{ waiting_for_you: true, edited: ['1 Dec 2026, 11:00, Wei Ling Ong: paid to Print Shop → Print House'] }])
    expect(JSON.stringify(answer)).not.toContain('8001')
    claims.requests = was
  })
})

describe('decided approvals', () => {
  it('reads a quarter at most, and says so before it reads anything', async () => {
    await expect(ask('decided_approvals', { from: '2026-01-01', to: '2026-12-26' })).rejects.toThrow('Ask for 93 days at most in one go.')
  })
})
