import { StrictMode } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEscape } from '@/components/hrv/overlay'
import { navigationStarted } from '@/lib/nav-progress'

// How the app's way back (lib/mkt-app/way.ts, whose rules way.test.ts holds) hangs on the browser: on a history made of an array,
// whose moves arrive a moment later, as a real one's do. An effect runs twice here, as it does in development.

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { useWay } from './useWay'

let entries: { state: Record<string, unknown> | null; url: string }[] = []
let i = 0
let moves: number[] = []
/** What happens just as the browser is asked to move. */
let asGo: (() => void) | null = null
const put = window.history.replaceState.bind(window.history)
const show = () => put(entries[i].state, '', entries[i].url)
const urls = () => entries.map(e => e.url)
/** Everything that waits: timers, then the browser's moves, until nothing does. */
const rest = async () => {
  for (let n = 0; n < 6; n++) {
    await act(async () => { await vi.advanceTimersByTimeAsync(5) })
    while (moves.length) {
      const to = i + moves.shift()!
      if (to < 0 || to >= entries.length || to === i) continue
      i = to
      show()
      await act(async () => { window.dispatchEvent(new PopStateEvent('popstate', { state: entries[i].state })) })
    }
  }
}
const open = (url: string, state: Record<string, unknown> | null = { __NA: true, tree: 'its' }) => { entries = [{ state, url }]; i = 0; show() }
const draw = () => {
  const layer = { open: false }
  const view = renderHook(() => { useEscape(layer.open, () => { layer.open = false; view.rerender() }); return useWay(true) }, { wrapper: StrictMode })
  return { ...view, layer: async (on: boolean) => { layer.open = on; view.rerender(); await rest() } }
}

beforeEach(() => {
  vi.useFakeTimers()
  moves = []
  sessionStorage.clear()
  vi.spyOn(window.history, 'pushState').mockImplementation((state, _, url) => { entries = [...entries.slice(0, i + 1), { state, url: String(url ?? entries[i].url) }]; i += 1; show() })
  vi.spyOn(window.history, 'replaceState').mockImplementation((state, _, url) => { entries[i] = { state, url: String(url ?? entries[i].url) }; show() })
  vi.spyOn(window.history, 'go').mockImplementation(n => { asGo?.(); asGo = null; moves.push(n ?? 0) })
  vi.spyOn(window.history, 'state', 'get').mockImplementation(() => entries[i]?.state ?? null)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); router.push.mockReset(); router.replace.mockReset(); put(null, '', '/') })

describe('the app opened from outside', () => {
  it('on a claim: the page and Tasks lie under it, put there once', async () => {
    open('/claims?open=c1')
    const { result } = draw()
    await rest()
    expect([urls(), i]).toEqual([['/claims', '/claims', '/claims?open=c1'], 2])
    expect(result.current.under()).toBe('/claims')
    moves.push(-1); await rest()
    moves.push(-1); await rest()
    // Tasks is drawn once Back comes to it.
    expect([i, router.replace.mock.calls]).toEqual([0, [['/marketing']]])
  })
  it('a page loaded again, or one that came after another of the app’s, is left as it is', async () => {
    open('/claims?open=c1', { __NA: true, mktAt: 0, mktStep: 0 })
    draw()
    await rest()
    expect(urls()).toEqual(['/claims?open=c1'])
    cleanup()
    // A notice pressed while the app stands: the window remembers its way.
    open('/claims?open=c2')
    draw()
    await rest()
    expect(urls()).toEqual(['/claims?open=c2'])
  })
})

describe('on Tasks, with nothing under it', () => {
  it('a layer closed on the screen takes its step along', async () => {
    open('/marketing')
    const { layer } = draw()
    await layer(true)
    expect(i).toBe(1)
    await layer(false)
    expect(i).toBe(0)
  })
  it('…but not while a page is on its way: that one takes the step’s place', async () => {
    open('/marketing')
    const { layer } = draw()
    await layer(true)
    navigationStarted({ url: '/marketing/projects/TSK-1', how: 'push' })
    await layer(false)
    expect([i, moves]).toEqual([1, []])
    await act(async () => { window.history.pushState({ __NA: true }, '', '/marketing/projects/TSK-1') })
    await rest()
    expect([urls(), i]).toEqual([['/marketing', '/marketing/projects/TSK-1'], 1])
  })
  it('one asked for just as the step goes back is asked for again: the router drops what a move of the browser meets', async () => {
    open('/marketing')
    const { layer } = draw()
    await layer(true)
    asGo = () => navigationStarted({ url: '/marketing/calendar', how: 'push' })
    await layer(false)
    expect([i, router.push.mock.calls]).toEqual([0, [['/marketing/calendar']]])
  })
})
