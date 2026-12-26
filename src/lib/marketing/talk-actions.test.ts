import { beforeEach, describe, expect, it, vi } from 'vitest'

// What is done to a conversation (Marketing View v2, 2026-12-27 — note 07): one gate for all of it, only what the database
// can read is sent, a refusal in words, a phone told once somebody was told.

const mocks = vi.hoisted(() => ({ on: vi.fn(), rpc: vi.fn(), push: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/push/outbox', () => ({ pushSoon: mocks.push }))

import { writeMktTalk } from './talk-actions'

const T = '11111111-1111-4111-8111-111111111111'
const M = '22222222-2222-4222-8222-222222222222'
const S = '33333333-3333-4333-8333-333333333333'
const ROW = { doc: { kind: 'task', id: S, code: 'TSK-CAR-2612-014', name: 'CNY reels' }, user: 'u', me: S, people: [], threads: [{ id: T, part: 'top', says: [{ id: M, who: 'Siti', body: 'Hi', at: 'x' }] }] }
const SAY = { do: 'say' as const, page: 'TSK-CAR-2612-014', thread: T, say: M, body: ' Hi ', names: [S] }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rpc.mockResolvedValue({ data: ROW, error: null })
})

describe('writeMktTalk', () => {
  it('a new one on a part: whoever may open the page, the spot it stands on, the page’s conversations back', async () => {
    const r = await writeMktTalk({ ...SAY, at: { part: 'f:0:0:Artwork', name: 'Artwork', x: 0.62, y: 0.5, quote: null } })
    expect(r).toMatchObject({ ok: true, talk: { code: 'TSK-CAR-2612-014', threads: [{ id: T }] } })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith(expect.arrayContaining(['/marketing/projects/[id]', '/marketing/campaigns/[id]']), 'marketing', 'view')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_talk_say', {
      p_key: 'TSK-CAR-2612-014', p_thread: T, p_say: M, p_body: 'Hi', p_names: [S], p_new: { part: 'f:0:0:Artwork', name: 'Artwork', quote: '', x: 0.62, y: 0.5 },
    })
    expect(mocks.push).toHaveBeenCalledTimes(1)
  })
  it('a reply brings no part', async () => {
    await writeMktTalk({ ...SAY, names: [S, 'Siti'] })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_talk_say', expect.objectContaining({ p_names: [S], p_new: null }))
  })
  it('refused before the database for what it cannot read, and in its words after', async () => {
    expect(await writeMktTalk({ ...SAY, body: '  ' })).toEqual({ ok: false, reason: 'A comment is 1 to 600 characters.' })
    expect(await writeMktTalk({ ...SAY, body: 'x'.repeat(601) })).toMatchObject({ ok: false })
    expect(await writeMktTalk({ ...SAY, thread: 'x' })).toEqual({ ok: false, reason: 'Open the page again.' })
    expect(await writeMktTalk({ do: 'cut', say: 'x', on: true })).toMatchObject({ ok: false })
    expect(await writeMktTalk({} as never)).toMatchObject({ ok: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'That page is not there any more.' } })
    expect(await writeMktTalk(SAY)).toEqual({ ok: false, reason: 'That page is not there any more.' })
    mocks.rpc.mockResolvedValue({ data: null, error: { message: '' } })
    expect(await writeMktTalk(SAY)).toEqual({ ok: false, reason: 'It could not be sent. Please try again.' })
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('closed, taken back, read: nobody’s phone rings', async () => {
    await writeMktTalk({ do: 'done', thread: T, on: true })
    await writeMktTalk({ do: 'cut', say: M, on: false })
    await writeMktTalk({ do: 'read', says: [M, 'x'] })
    expect(mocks.rpc.mock.calls).toEqual([['mkt_talk_done', { p_thread: T, p_on: true }], ['mkt_talk_cut', { p_say: M, p_on: false }], ['mkt_talk_read', { p_says: [M] }]])
    expect(mocks.push).not.toHaveBeenCalled()
  })
  // 2026-12-27, the review: counted as the database counts, and what came in other words is told apart.
  it('600 pictographs are 600 characters; sent before in other words, the answer says so', async () => {
    expect(await writeMktTalk({ ...SAY, body: '👍'.repeat(600) })).toEqual({ ok: true, talk: expect.objectContaining({ code: 'TSK-CAR-2612-014' }) })
    expect(await writeMktTalk({ ...SAY, body: '👍'.repeat(601) })).toEqual({ ok: false, reason: 'A comment is 1 to 600 characters.' })
    mocks.rpc.mockResolvedValue({ data: { ...ROW, first: true }, error: null })
    expect(await writeMktTalk(SAY)).toEqual({ ok: true, talk: expect.objectContaining({ code: 'TSK-CAR-2612-014' }), first: true })
  })
})
