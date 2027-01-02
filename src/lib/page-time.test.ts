import { beforeEach, describe, expect, it, vi } from 'vitest'

// System Health › which page is slow: how long somebody waited for a page, kept for the row the next one writes. Each rule here was seen in
// a real browser first (2027-01-02, an independent read of it): what a skeleton in a streamed page is to React, and what a save goes on to.
let clock: number
let frames: (() => void)[]
let nav: typeof import('./nav-progress')
let time: typeof import('./page-time')
const frame = () => { const now = frames; frames = []; now.forEach(f => f()) }
const look = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}
const coming = (state: 'loading' | 'interactive' | 'complete') => Object.defineProperty(document, 'readyState', { value: state, configurable: true })
const openedWith = (path: string) => vi.spyOn(performance, 'getEntriesByType').mockImplementation(type => (type === 'navigation' ? [{ name: `${window.location.origin}${path}` } as PerformanceEntry] : []))
const press = (url: string) => nav.navigationStarted({ url, how: 'push' })

beforeEach(async () => {
  clock = 0
  frames = []
  window.sessionStorage.clear()
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f))
  openedWith('/fund-in')
  look('visible')
  coming('complete')
  vi.resetModules()
  nav = await import('./nav-progress')
  time = await import('./page-time')
})

describe('how long a page took to open', () => {
  it('from the press until nothing of it is on its way, and it is drawn; told once', () => {
    clock = 1000
    press('/payments?status=paid')
    clock = 1100
    nav.skeletonShown()
    time.timePage('/payments')
    frame()
    expect(time.takePageTime()).toBeNull()
    clock = 2400
    nav.skeletonHidden()
    clock = 2416
    frame()
    expect(time.takePageTime()).toEqual({ path: '/payments', ms: 1416, first: false })
    expect(time.takePageTime()).toBeNull()
  })

  it('a second skeleton in the same opening is waited for too', () => {
    clock = 10
    press('/payments')
    nav.skeletonShown()
    time.timePage('/payments')
    nav.skeletonHidden()
    nav.skeletonShown()
    frame()
    expect(time.takePageTime()).toBeNull()
    clock = 910
    nav.skeletonHidden()
    frame()
    expect(time.takePageTime()).toMatchObject({ ms: 900 })
  })

  // Nine seconds of a page were written as 131 ms: React takes over the frame while the rest still comes, and never sees its skeletons.
  it('the first page of a window from its address being asked for until the whole of it has come', () => {
    coming('loading')
    clock = 130
    time.timePage('/fund-in')
    frame()
    expect(time.takePageTime()).toBeNull()
    clock = 9100
    coming('interactive')
    document.dispatchEvent(new Event('DOMContentLoaded'))
    frame()
    expect(time.takePageTime()).toEqual({ path: '/fund-in', ms: 9100, first: true })
  })
  it('the Revenue app’s too, whatever is asked of it', () => {
    openedWith('/member?page=quote')
    clock = 1800
    time.timePage('/member?page=quote')
    frame()
    expect(time.takePageTime()).toEqual({ path: '/member?page=quote', ms: 1800, first: true })
  })

  it('is settled once, and nothing of it stays behind', () => {
    const on = vi.spyOn(document, 'addEventListener'), off = vi.spyOn(document, 'removeEventListener')
    clock = 50
    const leave = time.timePage('/fund-in')
    frame()
    expect(off.mock.calls).toEqual(on.mock.calls)
    clock = 9000
    leave()
    look('hidden')
    nav.skeletonShown()
    nav.skeletonHidden()
    expect(frames).toEqual([])
    expect(time.takePageTime()).toMatchObject({ ms: 50 })
  })
})

describe('who was not waiting says no time', () => {
  // The portal's sign-in is an action that goes on to the Overview: forty seconds of typing were its "first page".
  it('a page a sign-in goes on to', () => {
    openedWith('/login')
    clock = 40_000
    time.timePage('/dashboard')
    frame()
    expect(time.takePageTime()).toBeNull()
  })

  // A filter pressed, twelve seconds of a form, Save: the page it goes on to had taken twelve seconds.
  it('a page a save goes on to, whatever was pressed before', () => {
    clock = 100
    press('/payments/new?mode=loan_repayment')
    clock = 12_243
    time.timePage('/fund-out/3f0e8a52')
    frame()
    expect(time.takePageTime()).toBeNull()
    nav.navigationStarted()
    time.timePage('/fund-out/3f0e8a52')
    frame()
    expect(time.takePageTime()).toBeNull()
  })

  it('an address that changes again without a press', () => {
    clock = 100
    press('/payments')
    time.timePage('/payments')
    frame()
    time.takePageTime()
    clock = 50_000
    time.timePage('/payments')
    frame()
    expect(time.takePageTime()).toBeNull()
  })

  it('a tab nobody looks at', () => {
    look('hidden')
    time.timePage('/fund-in')
    clock = 9000
    look('visible')
    frame()
    expect(time.takePageTime()).toBeNull()
  })

  it('a computer that slept', () => {
    clock = 1
    press('/payments')
    nav.skeletonShown()
    time.timePage('/payments')
    clock = 60_002
    nav.skeletonHidden()
    frame()
    expect(time.takePageTime()).toBeNull()
  })
})

describe('left before it was there', () => {
  const wait = (ms: number, gone: (leave: () => void) => void) => {
    clock = 10
    press('/payments')
    nav.skeletonShown()
    const leave = time.timePage('/payments')
    clock = 10 + ms
    gone(leave)
    return time.takePageTime()
  }
  it('within three seconds says nothing', () => expect(wait(2999, leave => leave())).toBeNull())
  it('after three it took as long as that at the least: for another page,', () => expect(wait(3000, leave => leave())).toEqual({ path: '/payments', ms: 3000, first: false }))
  // The browser hides the page it reloads; what was waited for is there for the next one to tell.
  it('and by the F5 a slow page gets', () => expect(wait(4200, () => look('hidden'))).toEqual({ path: '/payments', ms: 4200, first: false }))
})

it('a browser that keeps nothing says nothing, and nothing breaks', () => {
  const none = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new DOMException('no', 'SecurityError') })
  time.timePage('/fund-in')
  expect(() => frame()).not.toThrow()
  expect(time.takePageTime()).toBeNull()
  none.mockRestore()
})
