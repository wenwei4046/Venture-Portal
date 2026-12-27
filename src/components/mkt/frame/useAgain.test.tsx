import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

// 2026-12-27 — an open page read again: asked for, and when the window comes back to one read a minute ago or longer; never while
// something is under way.

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { drawnByWrite } from '@/lib/fresh'
import { forgetReads, markRead } from '@/lib/route-freshen'
import { useAgain } from './useAgain'

const back = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
beforeEach(() => { router.refresh.mockReset(); forgetReads('/elsewhere', 0) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('read again', () => {
  it('asked for, or the window back: once each; hidden it is not back', async () => {
    const { result, rerender } = renderHook(() => useAgain(() => false))
    expect(router.refresh).not.toHaveBeenCalled()
    await act(async () => { result.current() })
    rerender()
    expect(router.refresh).toHaveBeenCalledTimes(1)
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(2)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await back()
    expect(router.refresh).toHaveBeenCalledTimes(2)
  })

  it('a page read less than a minute ago is left as it is when the window comes back — asked for, it is read all the same', async () => {
    // Whatever was said before this test is over.
    drawnByWrite({})
    markRead(window.location.pathname, performance.now())
    const { result } = renderHook(() => useAgain(() => false))
    await back()
    expect(router.refresh).not.toHaveBeenCalled()
    await act(async () => { result.current() })
    expect(router.refresh).toHaveBeenCalledTimes(1)
    // What the shell hands over next came with no write only where the page was read by itself.
    expect(drawnByWrite({})).toBe(true)
    markRead(window.location.pathname, performance.now() - 60_000)
    await back()
    expect([router.refresh.mock.calls.length, drawnByWrite({})]).toEqual([2, false])
  })

  it('waits for what is under way, then does it once, however often it was asked for', async () => {
    const { rerender } = renderHook(({ busy }) => useAgain(() => busy), { initialProps: { busy: true } })
    await back()
    await back()
    expect(router.refresh).not.toHaveBeenCalled()
    rerender({ busy: false })
    rerender({ busy: false })
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it('a page that does not come from the server reads itself — a task inside a campaign', async () => {
    const read = vi.fn()
    renderHook(() => useAgain(() => false, read))
    await back()
    expect([read.mock.calls.length, router.refresh.mock.calls.length]).toEqual([1, 0])
  })
})
