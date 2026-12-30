import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { countOf, rowsToCount, type InboxGroup } from './inbox-totals'
import type { LeadContact } from './types'
import { LIST_MAX, useOlderChats } from './use-older-chats'

const group = (over: Partial<InboxGroup>): InboxGroup => ({ brandId: 'b1', outletId: null, adId: null, sourceAd: '', adName: '', adCampaign: '', replier: 'cs', blocked: false, handed: false, stage: 'nophone', n: 1, ...over })
const chat = (id: string, lastAt: string, unread = 0) => ({ id, lastAt, unread }) as LeadContact

describe('the Inbox past its newest 500 (2026-12-29)', () => {
  it('counts every chat by tab', () => {
    const groups = [group({ n: 700 }), group({ handed: true, n: 40 })], waiting = [{ id: 'w1' }, { id: 'w2' }]
    expect((['all', 'waiting', 'answered', 'handed'] as const).map(t => countOf(rowsToCount(groups, waiting, t)))).toEqual([740, 2, 698, 40])
  })

  const newest = Array.from({ length: LIST_MAX }, (_, i) => chat(`n${i}`, new Date(Date.UTC(2026, 11, 29) - i * 60_000).toISOString()))

  it('brings older ones page after page, from just after the last one’s time, to the end', async () => {
    const page = Array.from({ length: 200 }, (_, i) => chat(`o${i}`, new Date(Date.UTC(2026, 10, 1) - i * 60_000).toISOString()))
    const read = vi.fn(async (_q: string, before: string | null) => ({ ok: true as const, data: before! > '2026-11-02' ? page : [chat('last', '2026-01-01T00:00:00.000Z')] }))
    const filter = { brand: 'b1' }
    const { result } = renderHook(() => useOlderChats({ listed: newest, waiting: [], query: '', filter, read }))
    expect([result.current.rows.length, result.current.left]).toEqual([0, true])
    await act(() => result.current.more())
    expect(read).toHaveBeenLastCalledWith('', new Date(Date.parse(newest.at(-1)!.lastAt) + 1).toISOString(), filter)
    expect([result.current.rows.length, result.current.left]).toEqual([200, true])
    await act(() => result.current.more())
    expect([result.current.rows.length, result.current.left]).toEqual([201, false])
  })

  it('shows a waiting one of any age, and an older one read since as read', async () => {
    const read = vi.fn(async () => ({ ok: true as const, data: [chat('a', '2026-01-02T00:00:00Z', 4), chat('b', '2026-01-01T00:00:00Z', 1)] }))
    const waiting = [chat('b', '2026-01-01T00:00:00Z', 1)], filter = {}
    const { result } = renderHook(() => useOlderChats({ listed: newest, waiting, query: '', filter, read }))
    expect(result.current.rows.map(c => c.id)).toEqual(['b'])
    await act(() => result.current.more())
    expect(result.current.rows.map(c => [c.id, c.unread])).toEqual([['a', 0], ['b', 1]])
  })

  it('asks for what is typed by itself; a failure says so and waits to be pressed', async () => {
    const read = vi.fn(async () => ({ ok: false as const, reason: 'No answer.' }))
    const filter = {}
    const { result } = renderHook(() => useOlderChats({ listed: [], waiting: null, query: 'koay', filter, read }))
    await waitFor(() => expect(result.current.failed).toBe('No answer.'))
    expect(read).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledWith('koay', null, filter)
  })
})
