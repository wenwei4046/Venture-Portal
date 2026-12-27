import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — production stood still, and half of what it was asked in a quiet minute were open pages asking the same again. What an open
// page of Marketing's asks by itself: told by the database, one round for what comes together, nothing out of sight, the clock where the
// database cannot be heard.

type Hear = (m: { payload?: unknown }) => void
const line = vi.hoisted(() => ({ made: [] as { topic: string; params: unknown; hears: Record<string, unknown>; status: (s: string) => void }[], left: [] as string[], there: [] as { topic: string }[], token: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    realtime: { setAuth: line.token },
    getChannels: () => line.there,
    channel: (name: string, params: unknown) => {
      const one = { topic: `realtime:${name}`, params, hears: {} as Record<string, unknown>, status: (_: string) => {} }
      const channel = {
        topic: one.topic,
        on: (_: string, f: { event: string }, hear: unknown) => { one.hears[f.event] = hear; return channel },
        subscribe: (say: (s: string) => void) => { one.status = say; return channel },
      }
      line.made.push(one)
      line.there.push(channel)
      return channel
    },
    removeChannel: async (c: { topic: string }) => { line.left.push(c.topic); line.there = line.there.filter(x => x !== c); return 'ok' },
  }),
}))

import { listening, MINUTE, onWord, tell, useChannel, usePulse, type Said } from './pulse'

let sight: 'visible' | 'hidden' = 'visible'
const see = (now: 'visible' | 'hidden') => { sight = now; document.dispatchEvent(new Event('visibilitychange')) }
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const offs: (() => void)[] = []
const heard = (...words: Said['word'][]) => {
  const hear = vi.fn<(said: readonly Said[]) => void>()
  offs.push(onWord(words, hear))
  return { rounds: () => hear.mock.calls.map(([said]) => said.map(x => (x.of ? `${x.word} ${x.of}` : x.word))) }
}
/** Whoever goes by the pulse: how often it asked. */
const goes = (pace: Parameters<typeof usePulse>[1]) => {
  const ask = vi.fn()
  const out = renderHook((p: typeof pace) => usePulse(ask, p), { initialProps: pace })
  return { ...out, ask, asked: () => ask.mock.calls.length }
}
/** The channel joined, and heard. */
const joined = async () => {
  const out = renderHook(({ login }: { login: string | null }) => useChannel(login), { initialProps: { login: 'u1' as string | null } })
  await wait(0)
  act(() => line.made.at(-1)?.status('SUBSCRIBED'))
  return out
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-27T02:00:00Z') })
  sight = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sight)
  Object.assign(line, { made: [], left: [], there: [] })
  line.token.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  offs.splice(0).forEach(off => off())
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('what is said', () => {
  it('what comes together is one round, each word once, and each hears its own', async () => {
    const bell = heard('notice', 'read'), chat = heard('chat')
    tell('notice')
    await wait(200)
    tell('notice')
    tell('read')
    tell('chat', 'lobby')
    tell('chat', 'mei')
    tell('chat', 'lobby')
    expect([bell.rounds(), chat.rounds()]).toEqual([[], []])
    await wait(400)
    expect([bell.rounds(), chat.rounds()]).toEqual([[['notice', 'read']], [['chat mei', 'chat lobby']]])
    // Nobody of theirs: not a round at all.
    tell('wrote')
    await wait(400)
    expect(bell.rounds()).toHaveLength(1)
  })

  it('words that never stop are passed on all the same, a second and a half after the first', async () => {
    const bell = heard('notice')
    for (let i = 0; i < 10; i++) { tell('notice'); await wait(200) }
    expect(bell.rounds()).toEqual([['notice']])
    await wait(400)
    expect(bell.rounds()).toHaveLength(2)
  })

  it('out of sight nothing goes on; looked at, all of it is one round', async () => {
    const bell = heard('notice', 'wrote')
    see('hidden')
    tell('notice')
    tell('wrote')
    await wait(10 * MINUTE)
    expect(bell.rounds()).toEqual([])
    see('visible')
    await wait(400)
    expect(bell.rounds()).toEqual([['notice', 'wrote']])
  })

  it('once nobody listens, what was said is forgotten', async () => {
    const first = heard('notice')
    tell('notice')
    offs.splice(0).forEach(off => off())
    const next = heard('notice')
    await wait(2000)
    expect([first.rounds(), next.rounds()]).toEqual([[], []])
  })
})

describe('whoever goes by it', () => {
  it('asks once a round; what was said before it asked by itself it knows already', async () => {
    const it_ = goes({ on: ['notice', 'wrote'] })
    tell('notice')
    tell('wrote')
    await wait(400)
    expect([it_.asked(), it_.ask.mock.calls[0][0].map((x: Said) => x.word)]).toEqual([1, ['notice', 'wrote']])
    tell('notice')
    it_.result.current.now()
    await wait(400)
    expect(it_.asked()).toBe(2)
    // Asked some other way: the same.
    tell('wrote')
    it_.result.current.touch()
    await wait(400)
    expect(it_.asked()).toBe(2)
    // Said in the very moment after: that is new.
    it_.result.current.touch()
    tell('wrote')
    await wait(400)
    expect(it_.asked()).toBe(3)
  })

  it('looked at again within a minute, nothing; after it, once — with what was said meanwhile in it', async () => {
    const it_ = goes({ on: ['notice'] })
    act(() => it_.result.current.now())
    see('hidden')
    await wait(30_000)
    see('visible')
    await wait(1000)
    expect(it_.asked()).toBe(1)
    see('hidden')
    tell('notice')
    await wait(MINUTE)
    see('visible')
    await wait(1000)
    expect(it_.asked()).toBe(2)
    expect(it_.result.current.due()).toBe(false)
  })

  it('by the clock hardly at all while the database is heard, more often while it is not, never out of sight', async () => {
    const it_ = goes({ on: ['chat'], live: 5 * MINUTE, deaf: 20_000 })
    act(() => it_.result.current.now())
    await wait(MINUTE)
    expect([listening(), it_.asked()]).toEqual([false, 4])
    const { unmount } = await joined()
    it_.ask.mockClear()
    await wait(4 * MINUTE)
    expect([listening(), it_.asked()]).toEqual([true, 0])
    await wait(2 * MINUTE)
    expect(it_.asked()).toBe(1)
    see('hidden')
    await wait(60 * MINUTE)
    expect(it_.asked()).toBe(1)
    unmount()
    expect(listening()).toBe(false)
  })

  it('switched off it neither hears nor looks at the clock', async () => {
    const it_ = goes({ on: ['notice'], live: MINUTE, deaf: MINUTE, off: true })
    tell('notice')
    await wait(10 * MINUTE)
    see('visible')
    expect(it_.asked()).toBe(0)
    it_.rerender({ on: ['notice'], live: MINUTE, deaf: MINUTE, off: false })
    tell('notice')
    await wait(400)
    expect(it_.asked()).toBe(1)
  })
})

describe('the channel', () => {
  it('is the login’s own, private, joined with their token; it says that there is something, and whose chat', async () => {
    const all = heard('notice', 'chat')
    await joined()
    expect([line.token.mock.calls.length, line.made.map(c => [c.topic, c.params, Object.keys(c.hears)])]).toEqual([1, [['realtime:bell:u1', { config: { private: true } }, ['notice', 'chat']]]])
    const { notice, chat } = line.made[0].hears as Record<string, Hear>
    notice({})
    chat({ payload: { with: 'mei', at: 'x' } })
    chat({ payload: { with: 7 } })
    await wait(400)
    expect(all.rounds()).toEqual([['notice', 'chat mei', 'chat']])
  })

  it('lost and heard again, nobody knows what was said meanwhile: both are asked', async () => {
    const all = heard('notice', 'chat')
    await joined()
    await wait(1000)
    expect(all.rounds()).toEqual([])
    act(() => line.made[0].status('CHANNEL_ERROR'))
    expect(listening()).toBe(false)
    act(() => line.made[0].status('SUBSCRIBED'))
    await wait(400)
    expect([listening(), all.rounds()]).toEqual([true, [['notice', 'chat']]])
  })

  it('nobody’s while somebody is viewed as; left with the shell, and one still being left is let go first', async () => {
    const { rerender, unmount } = renderHook(({ login }: { login: string | null }) => useChannel(login), { initialProps: { login: null as string | null } })
    await wait(0)
    expect(line.made).toEqual([])
    line.there.push({ topic: 'realtime:bell:u1' })
    rerender({ login: 'u1' })
    await wait(0)
    expect([line.left, line.made.length]).toEqual([['realtime:bell:u1'], 1])
    unmount()
    expect(line.left).toEqual(['realtime:bell:u1', 'realtime:bell:u1'])
    // What a channel left says late counts for nothing.
    act(() => line.made[0].status('SUBSCRIBED'))
    expect(listening()).toBe(false)
  })

  it('gone before its token came, none is joined; no token at all, the clock has to do', async () => {
    let token = () => {}
    line.token.mockImplementationOnce(() => new Promise<void>(go => { token = go }))
    const { unmount } = renderHook(() => useChannel('u1'))
    unmount()
    token()
    await wait(0)
    line.token.mockRejectedValueOnce(new Error('no session'))
    renderHook(() => useChannel('u1'))
    await wait(0)
    expect([line.made, listening()]).toEqual([[], false])
  })
})
