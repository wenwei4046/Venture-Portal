import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whenIdle } from './idle'

// 27 Dec 2026, the review of the Marketing app: a megabyte of figures and their engine came with the first page one opens.

const ready = (state: DocumentReadyState) => vi.spyOn(document, 'readyState', 'get').mockReturnValue(state)
let idle: (() => void) | null
beforeEach(() => {
  vi.useFakeTimers()
  idle = null
  vi.stubGlobal('requestIdleCallback', vi.fn((f: () => void) => { idle = f; return 7 }))
  vi.stubGlobal('cancelIdleCallback', vi.fn(() => { idle = null }))
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('something heavy nobody waits for', () => {
  it('waits for the page, a moment, then for the browser to have nothing better to do', () => {
    ready('loading')
    const then = vi.fn()
    whenIdle(then)
    vi.advanceTimersByTime(9000)
    window.dispatchEvent(new Event('load'))
    vi.advanceTimersByTime(1400)
    expect(idle).toBeNull()
    vi.advanceTimersByTime(200)
    expect(vi.mocked(window.requestIdleCallback).mock.calls[0][1]).toEqual({ timeout: 4000 })
    expect(then).not.toHaveBeenCalled()
    idle!()
    expect(then).toHaveBeenCalledOnce()
  })
  it('a browser that cannot say it is idle is given the moment alone', () => {
    vi.stubGlobal('requestIdleCallback', undefined)
    ready('complete')
    const then = vi.fn()
    whenIdle(then)
    vi.advanceTimersByTime(1400)
    expect(then).not.toHaveBeenCalled()
    vi.advanceTimersByTime(200)
    expect(then).toHaveBeenCalledOnce()
  })
  it('called off, it never comes: before the page is there, in its moment, or asked for already', () => {
    const then = vi.fn()
    ready('loading')
    whenIdle(then)()
    window.dispatchEvent(new Event('load'))
    ready('complete')
    whenIdle(then)()
    vi.advanceTimersByTime(9000)
    expect(idle).toBeNull()
    const off = whenIdle(then)
    vi.advanceTimersByTime(1600)
    expect(idle).not.toBeNull()
    off()
    expect([idle, then.mock.calls.length]).toEqual([null, 0])
  })
})
