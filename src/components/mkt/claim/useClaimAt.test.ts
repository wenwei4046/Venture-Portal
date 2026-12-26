import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { readAt, useClaimAt, writeAt } from './useClaimAt'

// 2026-12-27 — where one is on the Claim page stands in its address (Marketing View v2, note 12): a link, ✕, Esc and the
// browser's Back all say the same, and nothing of ours is taken back that was not put there by us.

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
  const put = window.history.replaceState.bind(window.history)
  const pop = () => window.dispatchEvent(new PopStateEvent('popstate'))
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
  const draw = () => { const moved = vi.fn(); return { moved, ...renderHook(() => useClaimAt(moved)).result.current } }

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
})
