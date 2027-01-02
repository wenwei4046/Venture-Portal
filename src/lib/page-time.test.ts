import { beforeEach, describe, expect, it, vi } from 'vitest'

const logPageView = vi.hoisted(() => vi.fn())
vi.mock('./page-view', () => ({ logPageView }))

// System Health › which page is slow: one row for each opening, as before, and with it how long it took — where somebody saw it come.
let clock: number
let frames: (() => void)[]
let nav: typeof import('./nav-progress')
let logPageOpened: typeof import('./page-time').logPageOpened
const frame = () => { const now = frames; frames = []; now.forEach(f => f()) }
const openedWith = (path: string) => vi.spyOn(performance, 'getEntriesByType').mockImplementation(type => (type === 'navigation' ? [{ name: `https://portal.example${path}` } as PerformanceEntry] : []))
const look = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(async () => {
  logPageView.mockReset()
  clock = 0
  frames = []
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f))
  openedWith('/fund-in')
  look('visible')
  vi.resetModules()
  nav = await import('./nav-progress')
  ;({ logPageOpened } = await import('./page-time'))
})

describe('how long a page took to open', () => {
  it('from the press until nothing of it is on its way, and it is drawn', () => {
    clock = 1000
    nav.navigationStarted()
    clock = 1100
    nav.skeletonShown()
    logPageOpened('/fund-in')
    frame()
    expect(logPageView).not.toHaveBeenCalled()
    clock = 2400
    nav.skeletonHidden()
    clock = 2416
    frame()
    expect(logPageView.mock.calls).toEqual([['/fund-in', { ms: 1416, first: false }]])
  })

  it('the first page of a window from its address being asked for', () => {
    clock = 2345.6
    logPageOpened('/fund-in')
    frame()
    expect(logPageView.mock.calls).toEqual([['/fund-in', { ms: 2346, first: true }]])
  })

  it('the Revenue app’s too, whatever is asked of it', () => {
    openedWith('/member?page=quote')
    clock = 1800
    logPageOpened('/member?page=quote')
    frame()
    expect(logPageView.mock.calls).toEqual([['/member?page=quote', { ms: 1800, first: true }]])
  })

  // The portal's sign-in is an action that goes on to the Overview: forty seconds of typing were its "first page".
  it('a page a sign-in goes on to was not waited for since the window opened, nor one the first page is come back to', () => {
    openedWith('/login')
    clock = 40_000
    logPageOpened('/dashboard')
    openedWith('/dashboard')
    frame()
    expect(logPageView.mock.calls).toEqual([['/dashboard']])
  })
  it('the window’s own first page is that once', () => {
    clock = 900
    logPageOpened('/fund-in')
    frame()
    clock = 30_000
    logPageOpened('/fund-in')
    frame()
    expect(logPageView.mock.calls).toEqual([['/fund-in', { ms: 900, first: true }], ['/fund-in']])
  })

  it('a second skeleton in the same opening is waited for too', () => {
    nav.navigationStarted()
    nav.skeletonShown()
    logPageOpened('/fund-in')
    nav.skeletonHidden()
    nav.skeletonShown()
    frame()
    expect(logPageView).not.toHaveBeenCalled()
    clock = 900
    nav.skeletonHidden()
    frame()
    expect(logPageView.mock.calls).toEqual([['/fund-in', { ms: 900, first: false }]])
  })

  it('is written once, whatever comes after', () => {
    const on = vi.spyOn(document, 'addEventListener'), off = vi.spyOn(document, 'removeEventListener')
    const leave = logPageOpened('/fund-in')
    frame()
    // And nothing of it stays behind, however many pages a day.
    expect(off.mock.calls).toEqual(on.mock.calls)
    leave()
    look('hidden')
    nav.skeletonShown()
    nav.skeletonHidden()
    frame()
    expect(logPageView).toHaveBeenCalledTimes(1)
  })

  it('left before it was there says no time; left after three seconds it took as long as that at the least', () => {
    const open = (ms: number) => {
      clock = 0
      nav.navigationStarted()
      nav.skeletonShown()
      // Each press is another.
      const leave = logPageOpened('/fund-in')
      clock = ms
      leave()
      nav.skeletonHidden()
      frame()
    }
    open(2999)
    clock = 5
    nav.navigationStarted()
    nav.skeletonShown()
    const leave = logPageOpened('/fund-out')
    clock = 3005
    leave()
    expect(logPageView.mock.calls).toEqual([['/fund-in', null], ['/fund-out', { ms: 3000, first: false }]])
  })

  it('what nobody looked at says no time, and is written at once: opened in another tab, or left for one', () => {
    look('hidden')
    logPageOpened('/fund-in')
    expect(logPageView.mock.calls).toEqual([['/fund-in']])
    look('visible')
    clock = 1
    nav.navigationStarted()
    logPageOpened('/fund-out')
    look('hidden')
    expect(logPageView).toHaveBeenLastCalledWith('/fund-out', null)
    look('visible')
    frame()
    expect(logPageView).toHaveBeenCalledTimes(2)
  })

  it('an address that changes without a press is not counted from the last one', () => {
    clock = 100
    nav.navigationStarted()
    logPageOpened('/fund-in')
    frame()
    clock = 50_000
    logPageOpened('/fund-in/edit')
    expect(logPageView).toHaveBeenLastCalledWith('/fund-in/edit')
  })

  it('over a minute is a computer that slept', () => {
    nav.navigationStarted()
    nav.skeletonShown()
    logPageOpened('/fund-in')
    clock = 60_001
    nav.skeletonHidden()
    frame()
    expect(logPageView.mock.calls).toEqual([['/fund-in', null]])
  })
})
