import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawnByWrite, pageIsOld, readingAgain } from './fresh'
import { forgetReads, markRead } from './route-freshen'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('what is read again by itself (27 Dec 2026)', () => {
  it('the page on the screen is old a minute after it was read', () => {
    forgetReads('/elsewhere', performance.now())
    expect(pageIsOld()).toBe(true)
    markRead(window.location.pathname, performance.now())
    expect(pageIsOld()).toBe(false)
    vi.advanceTimersByTime(59_999)
    expect(pageIsOld()).toBe(false)
    vi.advanceTimersByTime(1)
    expect(pageIsOld()).toBe(true)
  })

  it('the shell drawn again: by a write, unless the page was to be read again by itself — the same answer for whoever asks', () => {
    const [write, itself, next] = [{}, {}, {}]
    expect(drawnByWrite(write)).toBe(true)
    readingAgain()
    expect([drawnByWrite(itself), drawnByWrite(itself), drawnByWrite(write)]).toEqual([false, false, true])
    expect(drawnByWrite(next)).toBe(true)
  })

  it('a refresh that never came does not hide the write after it', () => {
    readingAgain()
    vi.advanceTimersByTime(30_000)
    expect(drawnByWrite({})).toBe(true)
  })
})
