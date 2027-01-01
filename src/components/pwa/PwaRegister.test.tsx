import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The outage alerts' hello on every open (2027-01-01): only from a phone that carries them, later than anything the page does,
// and a watch that is broken is nobody's trouble but its own.
const set = vi.hoisted(() => ({ WATCH_IS_SET: true, WATCH_MARK: 'vp-watch-phone' }))
vi.mock('@/lib/watch/config', () => set)
const watch = vi.hoisted(() => ({ watchPhone: vi.fn() }))
vi.mock('./watch-phone', () => watch)
import PwaRegister from './PwaRegister'

beforeEach(() => {
  vi.useFakeTimers()
  set.WATCH_IS_SET = true
  watch.watchPhone.mockReset().mockResolvedValue({ state: 'on' })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  window.localStorage.clear()
})
const open = async (ms = 5000) => {
  const view = render(<PwaRegister />)
  await vi.advanceTimersByTimeAsync(ms)
  return view
}

describe('the app opens', () => {
  it('on one of the watch’s phones: it says hello, once, after the page is up', async () => {
    window.localStorage.setItem('vp-watch-phone', '{}')
    await open(3000)
    expect(watch.watchPhone).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    await vi.waitFor(() => expect(watch.watchPhone).toHaveBeenCalledTimes(1))
  })

  it('on anybody else’s, or with no watch set: nothing', async () => {
    await open()
    cleanup()
    window.localStorage.setItem('vp-watch-phone', '{}')
    set.WATCH_IS_SET = false
    await open()
    expect(watch.watchPhone).not.toHaveBeenCalled()
  })

  it('left before then: nothing', async () => {
    window.localStorage.setItem('vp-watch-phone', '{}')
    const { unmount } = await open(1000)
    unmount()
    await vi.advanceTimersByTimeAsync(5000)
    expect(watch.watchPhone).not.toHaveBeenCalled()
  })

  it('a watch that fails is not heard of', async () => {
    window.localStorage.setItem('vp-watch-phone', '{}')
    watch.watchPhone.mockRejectedValue(new Error('the watch is down'))
    await open()
    await vi.waitFor(() => expect(watch.watchPhone).toHaveBeenCalled())
  })
})
