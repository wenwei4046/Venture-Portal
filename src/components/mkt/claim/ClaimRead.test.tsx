import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import type { PaymentRequest } from '@/lib/payment-requests/model'
import { SAMPLE_NOW, sampleBoard, sampleStaff } from '@/test/mkt-sample'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { claimId, sampleApproval, sampleClaimPage, sampleContext, sampleMine } from '@/test/mkt-sample-claims'

// 2026-12-27 — what the server reads for Marketing's Claim page (note 12), and what of it goes to the browser: an account
// number whole for whoever sent the request and whoever says yes to it (the user: "看到整个号码比较好"; a salary account the
// database itself gives them as its last four) and for nobody else, nobody's name off People's list that the page does not need, and of somebody else's view nothing at all.

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), canDo: vi.fn(), readBoard: vi.fn(), readCampaigns: vi.fn(), month: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/permission-actions', () => ({ canDo: mocks.canDo }))
vi.mock('@/lib/marketing/server', () => ({ readBoard: mocks.readBoard, readCampaigns: mocks.readCampaigns }))
vi.mock('./ClaimPage', () => ({ default: () => null }))

import { boardFromRow } from '@/lib/marketing/board'
import { campaignsFromRow } from '@/lib/marketing/campaigns'
import type { ClaimData } from './ClaimPage'
import ClaimRead from './ClaimRead'

const user = (more: Partial<User> = {}) => ({ id: 'login-Rachel', name: 'RACHEL', viewingAs: null, ...more }) as User
const cells = (...have: string[]) => mocks.canDo.mockImplementation((_u: User, fn: string, action: string, reach: string) => have.includes(`${fn}.${action}.${reach}`))
/** What the database answers, by its function. */
const answers = (me: string, more: Record<string, unknown> = {}) => mocks.rpc.mockImplementation(async (fn: string) => {
  if (fn in more) return more[fn]
  return { data: fn === 'my_payment_requests' ? sampleMine(me) : fn === 'payment_requests_for_approval' ? sampleApproval(me) : sampleContext(me), error: null }
})
const read = async (as = user()) => ((await ClaimRead({ user: as })) as ReactElement<ClaimData>).props
const no = (rows: readonly PaymentRequest[], n: string) => rows.find(r => r.id === claimId(n)) as PaymentRequest

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ now: SAMPLE_NOW, toFake: ['Date'] })
  cells('claims.create.own', 'claims.view.dept')
  answers('Rachel')
  mocks.readBoard.mockResolvedValue(boardFromRow(sampleBoard('Rachel')))
  mocks.readCampaigns.mockResolvedValue(campaignsFromRow(sampleCampaigns('Rachel')))
  return () => { vi.useRealTimers() }
})

describe('for whoever says yes', () => {
  it('one’s own and the department’s, each once, as the page’s sample has them', async () => {
    const [got, want] = [await read(), sampleClaimPage('Rachel')]
    expect(got.rows.map(r => r.requestNo).sort()).toEqual(want.rows.map(r => r.requestNo).sort())
    expect(got).toMatchObject({ now: '2026-12', first: '2026-10', decides: true, whole: true, me: 'RACHEL', who: 'login-Rachel', none: null })
    expect(got.names).toEqual(want.names)
    expect(got.picks?.task.length).toBe(want.picks?.task.length)
  })
  it('an account number whole on what one sent, and on what came to one for a yes — before it was edited too; of any other its last four', async () => {
    // Whatever the database hands over — a holder of the bank tick is handed it whole.
    const NO = '777712345678'
    const snap = { kind: 'direct_pay', total: 1, payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: NO, items: [], files: [], shares: [] }
    const edits = [{ id: 'e1', at: '2026-12-24T10:00:00Z', byName: 'AINA', accountChanged: true, was: snap, now: snap }]
    const hand = (asked: boolean) => {
      const whole = sampleApproval('Rachel')
      whole.requests = (whole.requests as Record<string, unknown>[]).map(r => ({ ...r, payeeAccount: NO, needsApproval: asked, edits }))
      return whole
    }
    const accounts = (rows: readonly PaymentRequest[], n: string) => { const r = no(rows, n); return [r.payeeAccount, r.edits?.[0]?.was.payeeAccount, r.edits?.[0]?.now.payeeAccount] }
    answers('Rachel', { payment_requests_for_approval: { data: hand(true), error: null } })
    const asked = (await read()).rows
    expect([accounts(asked, 'PRQ-2612-0018'), no(asked, 'PRQ-2612-0011').payeeAccount, no(asked, 'PRQ-2612-0017').payeeAccount]).toEqual([[NO, NO, NO], '212645001188', '514012344821'])
    // A fellow manager's own went straight to Finance: nobody was asked.
    answers('Rachel', { payment_requests_for_approval: { data: hand(false), error: null } })
    const straight = (await read()).rows
    expect(accounts(straight, 'PRQ-2612-0018')).toEqual(['•••• 5678', '•••• 5678', '•••• 5678'])
    expect(JSON.stringify(straight)).not.toContain(NO)
    // Whoever reads the department's and decides nothing.
    answers('Rachel', { payment_requests_for_approval: { data: { ...hand(true), canApprove: false }, error: null } })
    expect(JSON.stringify((await read()).rows)).not.toContain(NO)
  })
  it('of everybody on People only whom one’s own open requests pay', async () => {
    expect(await read()).toMatchObject({ write: { ctx: { people: [{ id: sampleStaff('Rachel') }] } } })
    const mine: Record<string, unknown>[] = sampleMine('Rachel').map(r => ({ ...r, status: 'paid' }))
    mine[0] = { ...mine[0], status: 'draft', payeeStaffId: sampleStaff('Ali'), payeeName: 'ALI' }
    answers('Rachel', { my_payment_requests: { data: mine, error: null } })
    const { write } = await read()
    expect(write && 'ctx' in write && write.ctx.people.map(p => p.name)).toEqual(['ALI', 'RACHEL'])
    // One that was sent and may still be edited is open too.
    for (const [status, names] of [['with_finance', ['ALI', 'RACHEL']], ['paid', ['RACHEL']]] as const) {
      mine[0] = { ...mine[0], status, pvId: null }
      const next = (await read()).write
      expect([status, next && 'ctx' in next && next.ctx.people.map(p => p.name)]).toEqual([status, names])
    }
  })
  it('more than were read: the months go back to the first whole one, and nothing says “in all”', async () => {
    const some = sampleApproval('Rachel').requests as Record<string, unknown>[]
    const five = Array.from({ length: 500 }, (_, i) => ({ ...some[i % some.length], id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}` }))
    answers('Rachel', { payment_requests_for_approval: { data: { ...sampleApproval('Rachel'), requests: five }, error: null } })
    expect(await read()).toMatchObject({ first: '2026-11', whole: false })
  })
})

describe('for the team', () => {
  it('its own alone: the department is not even asked for', async () => {
    cells('claims.create.own')
    answers('Aina')
    const got = await read(user({ id: 'login-Aina', name: 'AINA' }))
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(['my_payment_requests', 'payment_request_context'])
    expect([got.decides, got.whole, got.rows.every(r => r.mine)]).toEqual([false, false, true])
  })
  it('one who may not send, a login with no People record, a list that could not be read: each said', async () => {
    cells()
    expect((await read()).write).toBeNull()
    cells('claims.create.own')
    answers('Aina', { payment_request_context: { data: null, error: { code: '42501', message: 'Your login is not on a People record yet — ask HR to link it.' } } })
    expect((await read()).write).toEqual({ why: 'Your login is not on a People record yet — ask HR to link it.' })
    // What is not a refusal in the database's words is not shown.
    answers('Aina', { payment_request_context: { data: null, error: { code: 'XX000', message: 'relation "x" does not exist' } }, my_payment_requests: { data: null, error: { code: '57014', message: 'canceling statement' } } })
    expect(await read()).toMatchObject({ write: { why: 'This could not be read. Please reload the page.' }, none: 'Your claims could not be read. Please reload the page.', rows: [] })
  })
  it('the board or the campaigns not there: the claims are, and it can be attached to nothing it does not know', async () => {
    mocks.readBoard.mockRejectedValue(new Error('timeout'))
    expect(await read()).toMatchObject({ picks: null, names: {}, none: null })
  })
})

it('viewing as somebody: nothing is read, and nothing written', async () => {
  const got = await read(user({ viewingAs: { id: 'x', name: 'SITI' } as unknown as User['viewingAs'] }))
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(got).toMatchObject({ rows: [], write: null, none: 'Their claims are theirs to see' })
})
