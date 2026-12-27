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
/** The channel joined, and heard — once what is asked for then was. */
const joined = async (moment = 500) => {
  const out = renderHook(({ login }: { login: string | null }) => useChannel(login), { initialProps: { login: 'u1' as string | null } })
  await wait(0)
  act(() => line.made.at(-1)?.status('SUBSCRIBED'))
  await wait(moment)
  return out
}

/** Each test on a day of its own: a page's clock never goes back. */
let day = 0
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-27T02:00:00Z') + day++ * 86_400_000 })
  sight = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sight)
  // The pace of its own that each page goes at: the very one that is said.
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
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
    await wait(5000)
    const { unmount } = await joined()
    // Heard from now on: what was said before nobody knows.
    expect(it_.asked()).toBe(5)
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

  // 27 Dec 2026, 17:33: the database did not answer for a long while, and nobody is heard then either — the clock would have asked it more
  // than ever, just when it could take the least.
  it('a database that does not answer is asked twice as seldom each time; once it does, as before', async () => {
    const it_ = goes({ deaf: 20_000 })
    it_.ask.mockResolvedValue(false)
    act(() => it_.result.current.now())
    const at: number[] = []
    for (let s = 5; s <= 900; s += 5) {
      const was = it_.asked()
      await wait(5000)
      if (it_.asked() > was) at.push(s)
    }
    expect(at).toEqual([40, 120, 280, 600])
    expect(it_.result.current.due()).toBe(false)
    it_.ask.mockResolvedValue(true)
    act(() => it_.result.current.now())
    it_.ask.mockClear()
    await wait(MINUTE)
    expect(it_.asked()).toBe(3)
  })

  it('while it owes an answer it is left alone, by the clock, with another page and as one looks at it again', async () => {
    const it_ = goes({ on: ['wrote'], deaf: 20_000 })
    let answer = (_: boolean) => {}
    it_.ask.mockImplementation(() => new Promise<boolean>(go => { answer = go }))
    act(() => it_.result.current.now())
    await wait(9 * MINUTE)
    see('hidden')
    see('visible')
    await wait(1000)
    expect([it_.asked(), it_.result.current.due()]).toEqual([1, false])
    // What one wrote oneself, it took: that is asked for all the same.
    tell('wrote')
    await wait(400)
    expect(it_.asked()).toBe(2)
    await wait(MINUTE)
    expect(it_.asked()).toBe(2)
    answer(true)
    it_.ask.mockResolvedValue(true)
    await wait(10 * MINUTE)
    expect(it_.asked()).toBeGreaterThan(2)
  })

  // The review of 27 Dec 2026: the database says once that there is something. Read just as it stumbled, a notice was never looked for again —
  // one ask, still one after three hours.
  it('not answered while the database is heard, it is asked again by the clock, twice as seldom each time, until it is', async () => {
    const it_ = goes({ on: ['notice'] })
    await joined()
    it_.ask.mockReset().mockResolvedValue(false)
    tell('notice')
    await wait(400)
    const at: number[] = []
    for (let s = 5; s <= 1800; s += 5) {
      const was = it_.asked()
      await wait(5000)
      if (it_.asked() > was) at.push(s)
    }
    expect([listening(), at]).toEqual([true, [45, 125, 285, 605, 1205]])
    it_.ask.mockResolvedValue(true)
    await wait(10 * MINUTE)
    it_.ask.mockClear()
    await wait(3 * 60 * MINUTE)
    expect(it_.asked()).toBe(0)
  })

  it('no two pages go by the clock at one pace: a quarter faster, or slower', async () => {
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(1)
    const quick = goes({ live: 4 * MINUTE }), slow = goes({ live: 4 * MINUTE })
    await joined()
    for (const p of [quick, slow]) { act(() => p.result.current.now()); p.ask.mockClear() }
    await wait(3 * MINUTE + 5000)
    expect([quick.asked(), slow.asked()]).toEqual([1, 0])
    await wait(2 * MINUTE)
    expect([quick.asked(), slow.asked()]).toEqual([1, 1])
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
    await joined()
    const all = heard('notice', 'chat')
    expect([line.token.mock.calls.length, line.made.map(c => [c.topic, c.params, Object.keys(c.hears)])]).toEqual([1, [['realtime:bell:u1', { config: { private: true } }, ['notice', 'chat']]]])
    const { notice, chat } = line.made[0].hears as Record<string, Hear>
    notice({})
    chat({ payload: { with: 'mei', at: 'x' } })
    chat({ payload: { with: 7 } })
    await wait(400)
    expect(all.rounds()).toEqual([['notice', 'chat mei', 'chat']])
  })

  // The review of 27 Dec 2026: what was told between the first reading and a channel that came late was lost.
  it('heard for the first time, what was said before nobody knows: whoever asked a while ago asks again, once — not whoever asked just now', async () => {
    const early = goes({ on: ['notice'] }), late = goes({ on: ['chat'] }), never = goes({ on: ['wrote'] })
    act(() => { early.result.current.now(); never.result.current.now() })
    renderHook(() => useChannel('u1'))
    await wait(1500)
    act(() => late.result.current.now())
    await wait(300)
    act(() => line.made[0].status('SUBSCRIBED'))
    await wait(1000)
    expect([early.asked(), late.asked(), never.asked()]).toEqual([2, 1, 1])
    // Said for once in that very moment, it is news to both.
    act(() => { late.result.current.now(); line.made[0].status('CLOSED'); line.made[0].status('SUBSCRIBED') })
    tell('chat')
    await wait(1000)
    expect(late.asked()).toBe(3)
  })

  it('lost and heard again, nobody knows what was said meanwhile: both are asked — at any moment of twenty seconds, not by all open pages in one', async () => {
    const { unmount } = await joined()
    const all = heard('notice', 'chat')
    act(() => line.made[0].status('CHANNEL_ERROR'))
    expect(listening()).toBe(false)
    act(() => line.made[0].status('SUBSCRIBED'))
    await wait(9000)
    expect([listening(), all.rounds()]).toEqual([true, []])
    await wait(2000)
    expect(all.rounds()).toEqual([['notice', 'chat']])
    // Gone meanwhile: nobody is left to ask.
    act(() => { line.made[0].status('CLOSED'); line.made[0].status('SUBSCRIBED') })
    unmount()
    await wait(MINUTE)
    expect(all.rounds()).toHaveLength(1)
  })

  // The second look at #1381: a channel that came and went every ten seconds made each reader ask thirty times in ten minutes.
  const flaps = async (times: number) => {
    for (let i = 0; i < times; i++) {
      act(() => line.made[0].status('SUBSCRIBED'))
      await wait(5000)
      act(() => line.made[0].status('CHANNEL_ERROR'))
      await wait(5000)
    }
  }
  it.each([
    ['refuses', () => Promise.resolve(false), 4],
    ['owes its answer', () => new Promise<boolean>(() => {}), 1],
    // As while it is not heard at all: the bell's two minutes.
    ['answers', () => Promise.resolve(true), 5],
  ])('it comes and goes, and the database %s: asked no oftener than it would be without', async (_, answer, most) => {
    const it_ = goes({ on: ['notice'], live: 7 * MINUTE, deaf: 2 * MINUTE })
    await joined()
    it_.ask.mockReset().mockImplementation(answer)
    act(() => it_.result.current.now())
    act(() => line.made[0].status('CHANNEL_ERROR'))
    it_.ask.mockClear()
    await flaps(60)
    expect(it_.asked()).toBeLessThanOrEqual(most)
  })
  it('back after a real silence, whoever asked long ago asks at once; whoever asked just now, a while later — once', async () => {
    const pace = { on: ['notice'] as const, live: 7 * MINUTE, deaf: 2 * MINUTE }
    const old = goes(pace), young = goes(pace)
    await joined()
    act(() => old.result.current.now())
    await wait(3 * MINUTE)
    act(() => { line.made[0].status('CHANNEL_ERROR'); young.result.current.now() })
    old.ask.mockClear()
    young.ask.mockClear()
    await wait(5000)
    act(() => line.made[0].status('SUBSCRIBED'))
    await wait(11_000)
    expect([old.asked(), young.asked()]).toEqual([1, 0])
    await wait(2 * MINUTE)
    expect([old.asked(), young.asked()]).toEqual([1, 1])
    await wait(3 * MINUTE)
    expect([old.asked(), young.asked()]).toEqual([1, 1])
  })
  it('joined while a first answer is still owed: what was said in between is asked for once it came', async () => {
    let answer = (_: boolean) => {}
    const it_ = goes({ on: ['notice'], live: 7 * MINUTE, deaf: 2 * MINUTE })
    it_.ask.mockImplementationOnce(() => new Promise<boolean>(go => { answer = go })).mockResolvedValue(true)
    act(() => it_.result.current.now())
    await wait(5000)
    await joined()
    expect(it_.asked()).toBe(1)
    answer(true)
    await wait(2 * MINUTE + 5000)
    expect(it_.asked()).toBe(2)
  })

  it('lost, the clock begins there: a page long open does not ask in the very second everybody lost it', async () => {
    const it_ = goes({ deaf: 20_000 })
    act(() => it_.result.current.now())
    await joined()
    it_.ask.mockClear()
    act(() => it_.result.current.now())
    await wait(10 * MINUTE)
    act(() => line.made[0].status('CHANNEL_ERROR'))
    await wait(15_000)
    expect(it_.asked()).toBe(1)
    await wait(10_000)
    expect(it_.asked()).toBe(2)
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
