import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readingAgain } from '@/lib/fresh'

const db = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: null, error: null })) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))

import { useMktShell } from './useMktShell'
import { ONCE_MS, useNews } from './useNews'

// 27 Dec 2026 — the menu's counts and the buddies' work were read with every page and every look at the window, some of them twice.

const USER = { id: 'a' }
const draw = () => renderHook(({ user, page }) => useNews(user, page), { initialProps: { user: USER, page: '/marketing?' } })
const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const back = () => act(() => { document.dispatchEvent(new Event('visibilitychange')) })
beforeEach(() => { vi.useFakeTimers(); db.rpc.mockClear() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('when it is due again', () => {
  it('with another page once it is a minute old, not before', () => {
    const { result, rerender } = draw()
    rerender({ user: USER, page: '/marketing/projects?' })
    later(59_000)
    rerender({ user: USER, page: '/marketing/calendar?' })
    expect(result.current).toBe(0)
    later(1000)
    rerender({ user: USER, page: '/marketing/billing?' })
    expect(result.current).toBe(1)
    rerender({ user: USER, page: '/marketing?' })
    expect(result.current).toBe(1)
  })

  it('after a write, whatever its age; the page read again by itself is none', () => {
    const { result, rerender } = draw()
    later(1000)
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    later(ONCE_MS)
    expect(result.current).toBe(1)
    readingAgain()
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    later(ONCE_MS)
    expect(result.current).toBe(1)
  })

  // The review of #1389: the second was taken for the first one's echo, and what it changed was not in the counts for a minute.
  it('two writes one right after the other: what the second one changed is read as well', () => {
    const { result, rerender } = draw()
    later(5000)
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    later(300)
    expect(result.current).toBe(1)
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    later(300)
    expect(result.current).toBe(2)
  })

  it('when a page says it changed what is counted — once with the shell the same write drew again', () => {
    const { result, rerender } = draw()
    later(5000)
    act(() => { window.dispatchEvent(new Event('mkt:shell-reload')) })
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    later(1000)
    expect(result.current).toBe(1)
    // The next one is another's.
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    later(ONCE_MS)
    expect(result.current).toBe(2)
  })

  it('as the window is looked at again: once for it, though the page is drawn again a moment later — and not within the minute', () => {
    const { result, rerender } = draw()
    back()
    expect(result.current).toBe(0)
    later(60_000)
    const eye = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    back()
    expect(result.current).toBe(0)
    eye.mockReturnValue('visible')
    back()
    readingAgain()
    rerender({ user: { id: 'a' }, page: '/marketing?' })
    expect(result.current).toBe(1)
  })
})

it('the menu’s counts are read as it mounts and when they are due', async () => {
  const { rerender } = renderHook(({ n }) => useMktShell(n), { initialProps: { n: 0 } })
  expect(db.rpc).toHaveBeenCalledTimes(1)
  rerender({ n: 0 })
  back()
  expect(db.rpc).toHaveBeenCalledTimes(1)
  rerender({ n: 1 })
  expect(db.rpc).toHaveBeenCalledTimes(2)
  await act(async () => {})
})
