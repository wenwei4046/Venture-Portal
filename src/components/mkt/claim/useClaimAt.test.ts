import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

// 2026-12-27 — where one is on the Claim page stands in its address (Marketing View v2, note 12): a link, ✕, Esc and the
// browser's Back all say the same, an address written by somebody else is followed, nothing of ours is taken back that was not
// put there by us — and nothing at all once the page is left.

/** Next hears every address the browser gets. */
const nav = vi.hoisted(() => ({ ears: new Set<() => void>() }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const hear = (ear: () => void) => { nav.ears.add(ear); return () => { nav.ears.delete(ear) } }
  return { useSearchParams: () => { const q = useSyncExternalStore(hear, () => window.location.search, () => ''); return useMemo(() => new URLSearchParams(q), [q]) } }
})

import { readAt, useClaimAt, writeAt } from './useClaimAt'

const A = '00000000-0000-4000-8000-261200180000'
const B = '00000000-0000-4000-8000-261200190000'

describe('the address', () => {
  it('says the month, what is open and what is written; anything else in it is none of these', () => {
    expect(readAt(`?month=2026-11&open=${A}`)).toEqual({ month: '2026-11', open: A, write: '' })
    expect([readAt('?write=claim').write, readAt('?write=payment').write, readAt(`?write=${A}`).write]).toEqual(['claim', 'payment', A])
    expect(readAt('?month=2026-13&open=PRQ-1&write=salary')).toEqual({ month: '', open: '', write: '' })
  })
  it('changes what is asked and leaves the rest', () => {
    expect(writeAt('?from=bell&month=2026-11', { open: A })).toBe(`?from=bell&month=2026-11&open=${A}`)
    expect(writeAt(`?open=${A}`, { open: '', write: '' })).toBe('')
  })
})

describe('its steps', () => {
  let stack: string[], on: number
  const replace = window.history.replaceState.bind(window.history)
  const put = (_: null, __: string, url: string) => act(() => { replace(null, '', url); nav.ears.forEach(ear => ear()) })
  const pop = () => act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
  /** A link pressed somewhere: Next puts its address there. */
  const link = (url: string) => { stack = [...stack.slice(0, on + 1), url]; on++; put(null, '', url) }
  /** The browser goes back when it gets to it. */
  let step: (() => void) | null = null
  const go = (n: number) => { on = Math.max(0, Math.min(stack.length - 1, on + n)); put(null, '', stack[on]); pop() }
  beforeEach(() => {
    vi.useFakeTimers()
    stack = ['/claims']; on = 0
    put(null, '', '/claims')
    vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; on++; put(null, '', stack[on]) })
    vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); put(null, '', stack[on]) })
    vi.spyOn(window.history, 'back').mockImplementation(() => { step = () => go(-1) })
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); step = null })
  const draw = () => { const moved = vi.fn(); const { result, unmount } = renderHook(() => useClaimAt(moved)); return { moved, unmount, ...result.current } }

  it('opened here, closing it is the step back; opened by a link, the address is cleaned in place', () => {
    const { put: to, back, moved } = draw()
    to({ open: A }, true)
    expect([stack.length, window.location.search]).toEqual([2, `?open=${A}`])
    back()
    step!()
    // Our own way back is no news to the page.
    expect([on, window.location.search, moved.mock.calls.length]).toEqual([0, '', 0])
    stack = [`/claims?open=${A}`]; put(null, '', stack[0])
    back()
    expect([stack, window.location.search]).toEqual([['/claims'], ''])
  })
  it('the browser’s own Back and Forward are told', () => {
    const { put: to, moved } = draw()
    to({ open: A }, true)
    go(-1)
    expect(moved).toHaveBeenLastCalledWith({ month: '', open: '', write: '' })
    go(1)
    expect(moved).toHaveBeenLastCalledWith({ month: '', open: A, write: '' })
  })
  // 27 Dec 2026, the review of PR 15: the task's list in Submit claim closed by the phone's Back, the window by its × — and a Back that did nothing.
  it('a list closed by the phone’s Back is no step of this page: closing the window still takes one back', () => {
    const { put: to, back, moved } = draw()
    to({ write: 'claim' }, true)
    pop()
    pop()
    expect(moved).not.toHaveBeenCalled()
    back()
    expect(step).not.toBeNull()
    // Nor does one of them say that the way back has arrived.
    pop()
    to({ open: B }, true)
    expect(window.location.search).toBe('?write=claim')
    step!()
    expect([on, window.location.search]).toEqual([1, `?open=${B}`])
  })
  it('another opened while the first is still closing waits for it', () => {
    const { put: to, back } = draw()
    to({ open: A }, true)
    back()
    to({ open: B }, true)
    expect(window.location.search).toBe(`?open=${A}`)
    step!()
    expect([on, stack]).toEqual([1, ['/claims', `/claims?open=${B}`.replace('/claims', '')]])
  })
  it('a browser that never answers does not hold the next one', () => {
    const { put: to, back } = draw()
    to({ open: A }, true)
    back()
    to({ write: 'claim' }, false)
    vi.advanceTimersByTime(700)
    expect(window.location.search).toBe(`?open=${A}&write=claim`)
  })
  // A notice pressed while one is on Claim changed the address and opened nothing.
  it('an address this page did not write is followed: closing what it opened takes no step back', () => {
    const { put: to, back, moved } = draw()
    to({ open: A }, true)
    expect(moved).not.toHaveBeenCalled()
    link(`/claims?open=${B}`)
    expect(moved.mock.calls).toEqual([[{ month: '', open: B, write: '' }]])
    back()
    expect([stack, on, step]).toEqual([['/claims', `?open=${A}`, '/claims'], 2, null])
    expect(moved).toHaveBeenCalledTimes(1)
  })
  it('another page’s address, on the way there, says nothing here', () => {
    const { moved } = draw()
    link(`/marketing?open=${B}`)
    expect(moved).not.toHaveBeenCalled()
  })
  // An answer that came after one had gone on wrote this page's address over the next one's, or went back out of it.
  it('once the page is left, nothing of it moves the browser: no address, no step back, nor what was waiting for one', () => {
    const { put: to, back, unmount } = draw()
    to({ open: A }, true)
    back()
    to({ open: B }, true)
    unmount()
    const way = step!
    link('/marketing/calendar')
    const { pushState, replaceState, back: home } = window.history
    for (const x of [pushState, replaceState, home]) vi.mocked(x).mockClear()
    to({ month: '2026-11' }, false)
    to({ open: B }, true)
    back()
    way()
    vi.advanceTimersByTime(700)
    expect([pushState, replaceState, home].map(x => vi.mocked(x).mock.calls.length)).toEqual([0, 0, 0])
  })
})
