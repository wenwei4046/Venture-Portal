import { beforeEach, describe, expect, it, vi } from 'vitest'

// Claim & approve's two writes (2026-10-29, PR ③ of docs/module-spec-payment-requests.md): their department's requests
// sent to Finance, or back to their senders with one reason — behind Claims · Approve at Dept, never while viewing as,
// answered in words.

const mocks = vi.hoisted(() => ({ requireActionOn: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.requireActionOn, requireAuth: mocks.requireActionOn }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))

import { approveRequests, discardDraft, saveRequest, sendBackRequests } from './actions'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireActionOn.mockResolvedValue({ id: 'sia', name: 'SIA JOSIAH', viewingAs: null })
})

describe('approveRequests', () => {
  it('asks Claim & approve, sends them to Finance and says how many', async () => {
    mocks.rpc.mockResolvedValue({ data: 2, error: null })
    expect(await approveRequests([A, B, A])).toEqual({ ok: true, data: { approved: 2 } })
    expect(mocks.requireActionOn).toHaveBeenCalledWith('/claims', 'claims', 'approve', 'dept')
    expect(mocks.rpc).toHaveBeenCalledWith('payment_request_approve', { p_ids: [A, B] })
    expect(mocks.revalidate).toHaveBeenCalledWith('/payments/requests')
  })

  it('says the database’s refusal in its words; names nothing it cannot read', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'A request is no longer waiting for your approval — reload and try again.' } })
    expect(await approveRequests([A])).toEqual({ ok: false, reason: 'A request is no longer waiting for your approval — reload and try again.' })
    expect(await approveRequests(['nope'])).toEqual({ ok: false, reason: 'Which requests? Reload the page and try again.' })
    expect(await approveRequests([])).toEqual({ ok: false, reason: 'Which requests? Reload the page and try again.' })
  })

  // 2026-12-27: sent back by one manager, changed and sent again, while the other had the old amount in front of them. The
  // version read goes along and the database asks under its lock: no read of ours can fail, or be too early, before it.
  it('on the version that was read: another amount since is not approved unread, and one of no version is not either', async () => {
    const [v1, v2] = ['2026-12-24T09:40:00.123456+00:00', '2026-12-24T10:00:00+00:00']
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PT409', message: 'It was changed since you opened it. Please read it again.' } })
    expect(await approveRequests([A], { [A]: v1 })).toEqual({ ok: false, reason: 'It was changed since you opened it. Please read it again.', stale: true })
    expect(mocks.revalidate).not.toHaveBeenCalled()
    mocks.rpc.mockResolvedValue({ data: 2, error: null })
    expect(await approveRequests([A, B], { [A]: v2, [B]: 'yesterday' })).toEqual({ ok: true, data: { approved: 2 } })
    // Every face that names no version asks as it did.
    await approveRequests([A])
    expect(mocks.rpc.mock.calls).toEqual([
      ['payment_request_approve', { p_ids: [A], p_seen: { [A]: v1 } }],
      ['payment_request_approve', { p_ids: [A, B], p_seen: { [A]: v2, [B]: null } }],
      ['payment_request_approve', { p_ids: [A] }],
    ])
  })

  it('writes nothing while viewing as somebody', async () => {
    mocks.requireActionOn.mockResolvedValue({ id: 'sia', viewingAs: { id: 'x', name: 'X' } })
    expect((await approveRequests([A])).ok).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})

describe('sendBackRequests', () => {
  it('needs what to fix, then sends them back with it', async () => {
    expect(await sendBackRequests([A], '  ')).toEqual({ ok: false, reason: 'Say what to fix — they read it to send the request again.' })
    expect(mocks.rpc).not.toHaveBeenCalled()
    mocks.rpc.mockResolvedValue({ data: 1, error: null })
    expect(await sendBackRequests([A], ' The receipt is for September ')).toEqual({ ok: true, data: { sentBack: 1 } })
    expect(mocks.rpc).toHaveBeenCalledWith('payment_request_send_back', { p_ids: [A], p_reason: 'The receipt is for September' })
  })
  // 2026-12-27: several at once, and one that may have been edited since: what is to be fixed may be fixed already.
  it('on the version that was read, as a yes: changed since, it is said, and marked', async () => {
    const v = '2026-12-24T09:40:00.123456+00:00'
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PT409', message: 'Flyer print (PRQ-2612-0018) was changed since you opened it. Please read it again.' } })
    expect(await sendBackRequests([A, B], 'Which fair?', { [A]: v, [B]: 'never' })).toEqual({ ok: false, reason: 'Flyer print (PRQ-2612-0018) was changed since you opened it. Please read it again.', stale: true })
    expect(mocks.rpc).toHaveBeenCalledWith('payment_request_send_back', { p_ids: [A, B], p_reason: 'Which fair?', p_seen: { [A]: v, [B]: null } })
    expect(mocks.revalidate).not.toHaveBeenCalled()
  })
})

// 2026-12-27 (Marketing View v2, note 12): saved on the version that was read.
describe('saveRequest', () => {
  const said = { kind: 'claim', items: [{ description: 'Glue', amount: '20' }], attach: { kind: 'none' }, id: A, seen: '2026-12-24T09:40:00+00:00' }
  it('hands on what it is for, its own id and the version read', async () => {
    mocks.rpc.mockResolvedValue({ data: { id: A, status: 'draft', kind: 'claim' }, error: null })
    expect((await saveRequest(null, said, false)).ok).toBe(true)
    expect(mocks.requireActionOn).toHaveBeenCalledWith('/claims', 'claims', 'create', 'own')
    expect(mocks.rpc).toHaveBeenCalledWith('payment_request_save', { p_request: null, p_submit: false, p_data: expect.objectContaining({ attach: { kind: 'none' }, id: A, seen: said.seen }) })
  })
  it('changed somewhere else since: said in the database’s words, and marked, so that nothing typed is lost', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PT409', message: 'It was changed somewhere else since you opened it.' } })
    expect(await saveRequest(A, said, true)).toEqual({ ok: false, reason: 'It was changed somewhere else since you opened it.', stale: true })
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'Add the receipt first.' } })
    expect(await saveRequest(A, said, true)).toEqual({ ok: false, reason: 'Add the receipt first.' })
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key value violates …' } })
    expect(await saveRequest(A, said, true)).toEqual({ ok: false, reason: 'The request could not be saved. Please try again.' })
  })
  // The answer to the first press was lost, or it went from another computer: none of what was just sent went in.
  it('sent before, or cancelled: answered as it stands, and said to be so', async () => {
    const as = (status: string, more = {}) => ({ data: { id: A, status, kind: 'claim', requestNo: 'PRQ-2612-0020', ...more }, error: null })
    mocks.rpc.mockResolvedValue(as('with_finance', { already: true }))
    expect(await saveRequest(A, said, true)).toMatchObject({ ok: true, already: true, data: { id: A, status: 'with_finance', requestNo: 'PRQ-2612-0020' } })
    mocks.rpc.mockResolvedValue(as('cancelled', { already: true }))
    expect(await saveRequest(null, said, false)).toMatchObject({ ok: true, already: true, data: { status: 'cancelled' } })
    mocks.rpc.mockResolvedValue(as('with_finance'))
    expect('already' in (await saveRequest(A, said, true))).toBe(false)
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(['payment_request_save', 'payment_request_save', 'payment_request_save'])
  })
})

// 2026-12-27: one that was sent, edited — on what it was read on, or not at all.
describe('saveRequest, an edit', () => {
  const said = { kind: 'claim', items: [{ description: 'Glue', amount: '20' }], id: A, seen: '2026-12-24T09:40:00+00:00', edit: B }
  const stands = { id: A, status: 'with_finance', kind: 'claim', requestNo: 'PRQ-2612-0020', approvedByName: 'Sia Josiah' }
  const answers = (error: { code: string; message: string } | null, list: unknown = [stands]) =>
    mocks.rpc.mockImplementation(async (fn: string) => (fn === 'my_payment_requests' ? { data: list, error: null } : { data: error ? null : { ...stands, status: 'pending_approval' }, error }))
  it('says that it is one, by its own id', async () => {
    answers(null)
    expect(await saveRequest(A, said, true)).toMatchObject({ ok: true, data: { status: 'pending_approval' } })
    expect(mocks.rpc.mock.calls).toEqual([['payment_request_save', { p_request: A, p_submit: true, p_data: expect.objectContaining({ id: A, seen: said.seen, edit: B }) }]])
    expect(mocks.revalidate).toHaveBeenCalledWith('/payments/requests')
  })
  it('refused, it comes back with the request as it stands now: what is typed goes on from there', async () => {
    answers({ code: 'PT409', message: 'Sia Josiah approved it meanwhile.' })
    expect(await saveRequest(A, said, true)).toMatchObject({ ok: false, reason: 'Sia Josiah approved it meanwhile.', stale: true, now: { id: A, status: 'with_finance' } })
    answers({ code: '22023', message: 'Finance has made its payment voucher — it can no longer be changed.' }, [{ ...stands, status: 'in_pv' }])
    const no = await saveRequest(A, said, true)
    expect([no.ok, 'stale' in no, no.ok ? null : no.now?.status]).toEqual([false, false, 'in_pv'])
    // It could not be read: said, and nothing is made up.
    answers({ code: 'PT409', message: 'Sia Josiah approved it meanwhile.' }, null)
    expect(await saveRequest(A, said, true)).toEqual({ ok: false, reason: 'Sia Josiah approved it meanwhile.', stale: true })
  })
  it('a draft that is refused reads nothing more', async () => {
    answers({ code: '22023', message: 'Add the receipt first.' })
    expect(await saveRequest(A, { ...said, edit: undefined }, true)).toEqual({ ok: false, reason: 'Add the receipt first.' })
    expect(mocks.rpc.mock.calls.map(c => c[0])).toEqual(['payment_request_save'])
  })
})

describe('discardDraft', () => {
  const list = (status: string) => mocks.rpc.mockImplementation(async (fn: string) => (fn === 'my_payment_requests' ? { data: [{ id: A, status, kind: 'claim' }], error: null } : { data: { id: A, status: 'cancelled', kind: 'claim' }, error: null }))
  it('a draft goes; one that was sent since — from another window — stays sent, and is answered as it stands', async () => {
    list('draft')
    expect(await discardDraft(A)).toMatchObject({ ok: true, data: { status: 'cancelled' } })
    expect(mocks.rpc).toHaveBeenCalledWith('payment_request_cancel', { p_request: A })
    mocks.rpc.mockClear()
    for (const status of ['pending_approval', 'with_finance', 'rejected']) {
      list(status)
      expect(await discardDraft(A)).toMatchObject({ ok: true, data: { status } })
    }
    expect(mocks.rpc).not.toHaveBeenCalledWith('payment_request_cancel', expect.anything())
  })
  it('one that is not there, and one while viewing as somebody: nothing goes', async () => {
    list('draft')
    expect((await discardDraft(B)).ok).toBe(false)
    mocks.requireActionOn.mockResolvedValue({ id: 'sia', viewingAs: { id: 'x', name: 'X' } })
    expect((await discardDraft(A)).ok).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalledWith('payment_request_cancel', expect.anything())
  })
})
