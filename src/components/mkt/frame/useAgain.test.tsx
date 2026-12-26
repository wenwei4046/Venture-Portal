import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

// 2026-12-27 — an open page read again: asked for, and when the window comes back; never while something is under way.

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { useAgain } from './useAgain'

const back = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
beforeEach(() => { router.refresh.mockReset() })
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
