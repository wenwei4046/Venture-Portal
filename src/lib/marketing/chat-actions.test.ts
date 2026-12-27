import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — a message in the team's chat takes with it whom it names (mig 20261227210500), and they alone are told: a chat of
// two calls nobody, and a message that names nobody rings no phone (the user's answer 39 stands). What the database makes of
// it: tests/member-sql/validate-marketing-tags.mjs.

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), push: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ requireActionOn: vi.fn(), requireAnyActionOn: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/push/outbox', () => ({ pushSoon: mocks.push }))

import { sendMktChat } from './actions'

const id = (n: number) => `0b5f1c3e-0000-4000-8000-${String(n).padStart(12, '0')}`
const [MEI, ALI] = [id(1), id(2)]
const kept = (names?: string[]) => ({ id: 7, from: ALI, first: 'Ali', body: '@Mei look', project: null, data: names ? { names } : null, at: '2026-12-27T01:00:00Z' })

beforeEach(() => {
  mocks.push.mockClear()
  mocks.rpc.mockReset().mockResolvedValue({ data: kept([MEI]), error: null })
})

describe('sendMktChat', () => {
  it('whom it names goes with it, and their phone rings', async () => {
    expect(await sendMktChat('lobby', '@Mei look', [MEI])).toEqual({ ok: true, message: { id: 7, from: ALI, first: 'Ali', body: '@Mei look', project: null, names: [MEI], at: '2026-12-27T01:00:00Z' } })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_chat_send', { p_with: 'lobby', p_body: '@Mei look', p_more: { names: [MEI] } })
    expect(mocks.push).toHaveBeenCalledTimes(1)
  })
  it('nobody named, or nobody the database told: no phone rings', async () => {
    mocks.rpc.mockResolvedValue({ data: kept(), error: null })
    await sendMktChat('lobby', 'Lunch?')
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_chat_send', { p_with: 'lobby', p_body: 'Lunch?' })
    // Somebody who left the roster since: the message goes, and names nobody.
    await sendMktChat('lobby', '@Mei look', [MEI, 'x; drop'])
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_chat_send', { p_with: 'lobby', p_body: '@Mei look', p_more: { names: [MEI] } })
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('goes under the id it was given on the page, so that sent again it is the same one', async () => {
    const once = id(9)
    mocks.rpc.mockResolvedValue({ data: { ...kept([MEI]), data: { names: [MEI], once } }, error: null })
    expect(await sendMktChat('lobby', '@Mei look', [MEI], once.toUpperCase())).toMatchObject({ ok: true, message: { id: 7, once } })
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_chat_send', { p_with: 'lobby', p_body: '@Mei look', p_more: { names: [MEI], once } })
    await sendMktChat(MEI, 'x', [], once)
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_chat_send', { p_with: MEI, p_body: 'x', p_more: { once } })
    await sendMktChat('lobby', 'x', [], '7; drop')
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_chat_send', { p_with: 'lobby', p_body: 'x' })
  })
  it('in a chat of two nobody is called by a name', async () => {
    mocks.rpc.mockResolvedValue({ data: kept(), error: null })
    await sendMktChat(MEI.toUpperCase(), '@Mei look', [MEI])
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_chat_send', { p_with: MEI, p_body: '@Mei look' })
  })
  it('refused, in the database’s words; nowhere to go, not asked', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'That message is too long.' } })
    expect(await sendMktChat('lobby', 'x', [MEI])).toEqual({ ok: false, reason: 'That message is too long.' })
    mocks.rpc.mockClear()
    expect(await sendMktChat('everybody', 'x')).toMatchObject({ ok: false })
    expect([mocks.rpc.mock.calls.length, mocks.push.mock.calls.length]).toEqual([0, 0])
  })
})
