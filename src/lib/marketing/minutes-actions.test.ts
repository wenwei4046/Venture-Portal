import { beforeEach, describe, expect, it, vi } from 'vitest'

// The writes of meeting minutes (Marketing View v2, 2026-12-27 — note 09): each behind its gate, only what minutes have is sent, and a
// refusal is told apart — somebody else changed the same thing, something that is not taken, they were deleted — from no answer at all,
// which is thrown: whoever asked asks again.

const mocks = vi.hoisted(() => ({ on: vi.fn(), any: vi.fn(), rpc: vi.fn(), revalidate: vi.fn(), push: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on, requireAnyActionOn: mocks.any }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))
vi.mock('@/lib/push/outbox', () => ({ pushSoon: mocks.push }))

import { finishMktMinutes, signMktMinutes, taskFromMinutes, writeMktMinutes } from './minutes-actions'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const EITHER = ['/marketing/meeting-minutes/[id]', ['marketing', 'create'], ['marketing', 'edit']]
const refuse = (code: string, message: string) => mocks.rpc.mockResolvedValueOnce({ data: null, error: { code, message } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rpc.mockResolvedValue({ data: { id: A, code: 'MIN-2612-006', rev: 5, status: 'draft' }, error: null })
})

describe('kept as typed', () => {
  it('asks Create or Edit; only what minutes have goes along; while one types no other page is drawn again', async () => {
    expect(await writeMktMinutes(A, 4, { title: 'Kickoff', signed: {}, template: 'x', status: 'completed' } as never, true)).toEqual({ ok: true, code: 'MIN-2612-006', rev: 5, status: 'draft' })
    expect(mocks.any).toHaveBeenCalledExactlyOnceWith(...EITHER)
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_minutes_write', { p_id: A, p_rev: 4, p_patch: { title: 'Kickoff' } })
    expect(mocks.revalidate).not.toHaveBeenCalled()
    await writeMktMinutes(A, null, { title: 'Kickoff', template: 'form-1', version: 2, tasks: [B] })
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_minutes_write', { p_id: A, p_rev: null, p_patch: { title: 'Kickoff', template: 'form-1', version: 2, tasks: [B] } })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing', 'layout')
  })

  // Only 22023 was one that is not taken: a Library file binned meanwhile (P0002) was sent, and refused, with every later save.
  it('a refusal says which it is: changed by somebody else, not taken — whatever its code —, or deleted', async () => {
    refuse('PT409', 'Siti changed these minutes since you opened them.')
    expect(await writeMktMinutes(A, 4, { title: 'x' })).toEqual({ ok: false, reason: 'Siti changed these minutes since you opened them.', behind: true })
    for (const [code, message] of [['22023', 'Pick the day of the meeting.'], ['P0002', 'That file is not in the Library any more.'], ['42501', 'Writing minutes is not open to your account.'], ['23514', 'new row violates check constraint']]) {
      refuse(code, message)
      expect(await writeMktMinutes(A, 4, { title: 'x' })).toEqual({ ok: false, reason: message, bad: true })
    }
    refuse('P0002', 'Those minutes are not there any more.')
    expect(await writeMktMinutes(A, 4, { title: 'x' })).toEqual({ ok: false, reason: 'Those minutes are not there any more.', gone: true })
    expect(mocks.revalidate).not.toHaveBeenCalled()
  })

  it('no answer, or none just now, is no refusal: it is thrown', async () => {
    for (const [code, message] of [['', 'fetch failed'], ['PGRST003', 'Timed out acquiring connection from connection pool.'], ['57014', 'canceling statement due to statement timeout'], ['55P03', 'could not obtain lock'], ['40P01', 'deadlock detected'], ['53300', 'too many connections']]) {
      refuse(code, message)
      await expect(writeMktMinutes(A, 4, { title: 'x' })).rejects.toThrow(message)
    }
    refuse('57014', 'canceling statement due to statement timeout')
    await expect(finishMktMinutes(A, 4)).rejects.toThrow('canceling statement')
  })

  it('whoever is put under People once they are done hears of it on their phone at once', async () => {
    await writeMktMinutes(A, 4, { people: [B] })
    expect(mocks.push).not.toHaveBeenCalled()
    mocks.rpc.mockResolvedValue({ data: { id: A, code: 'MIN-2612-006', rev: 6, status: 'completed' }, error: null })
    await writeMktMinutes(A, 5, { title: 'x' })
    expect(mocks.push).not.toHaveBeenCalled()
    await writeMktMinutes(A, 5, { people: [B] })
    expect(mocks.push).toHaveBeenCalledTimes(1)
  })
})

describe('done, and signed', () => {
  const by = { name: 'Mei', staff: B, at: '2026-12-24T09:05:00+00:00' }
  const signed = { by, also: [{ name: 'Ali', staff: A, at: '2026-12-24T09:06:00+00:00' }] }

  it('Done asks Create or Edit, and says who signed; whoever was there hears of it at once', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: A, code: 'MIN-2612-006', rev: 5, status: 'completed', signed: { by } }, error: null })
    expect(await finishMktMinutes(A, 4)).toEqual({ ok: true, code: 'MIN-2612-006', rev: 5, status: 'completed', signed: { by, also: [] } })
    expect(mocks.any).toHaveBeenCalledExactlyOnceWith(...EITHER)
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_minutes_finish', { p_id: A, p_rev: 4 })
    expect([mocks.push.mock.calls.length, mocks.revalidate.mock.calls]).toEqual([1, [['/marketing', 'layout']]])
    refuse('22023', 'Still to fill in: Objective.')
    expect(await finishMktMinutes(A, 4)).toEqual({ ok: false, reason: 'Still to fill in: Objective.', bad: true })
    expect(mocks.push).toHaveBeenCalledTimes(1)
  })

  it('one signs for oneself: whoever may open them may, on the minutes as they were read', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: A, code: 'MIN-2612-006', rev: 5, status: 'completed', signed }, error: null })
    expect(await signMktMinutes(A, 5)).toEqual({ ok: true, code: 'MIN-2612-006', rev: 5, status: 'completed', signed })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/meeting-minutes/[id]', 'marketing', 'view')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_minutes_sign_own', { p_id: A, p_rev: 5 })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing', 'layout')
    refuse('PT409', 'Siti changed these minutes since you opened them.')
    expect(await signMktMinutes(A, 5)).toEqual({ ok: false, reason: 'Siti changed these minutes since you opened them.', behind: true })
    refuse('42501', 'Only whoever was there signs.')
    expect(await signMktMinutes(A, 5)).toMatchObject({ ok: false, reason: 'Only whoever was there signs.' })
    expect([(await signMktMinutes('x', 5)).ok, (await signMktMinutes(A, 1.5)).ok, mocks.rpc.mock.calls.length]).toEqual([false, false, 3])
  })
})

describe('an action item made a task', () => {
  // They heard of it with the next sweep, minutes later; from New Task at once.
  it('whose it is hears of it on their phone at once — of one that was made', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: B, track: 'TSK-CAR-2612-030', title: 'Script', sub: B, due: '2026-12-29' }, error: null })
    expect(await taskFromMinutes(A, 'f0', B)).toEqual({ ok: true, id: B, track: 'TSK-CAR-2612-030', title: 'Script', sub: B, due: '2026-12-29' })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/meeting-minutes/[id]', 'marketing', 'create')
    expect(mocks.push).toHaveBeenCalledTimes(1)
    refuse('22023', 'Pick who does it first.')
    expect(await taskFromMinutes(A, 'f0', B)).toEqual({ ok: false, reason: 'Pick who does it first.' })
    expect(mocks.push).toHaveBeenCalledTimes(1)
  })
})
