import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ refresh: vi.fn(), heard: new Set<() => void>() }))
// Next syncs useSearchParams with the browser's own history; here the test does.
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useRouter: () => ({ refresh: m.refresh }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(l => { m.heard.add(l); return () => m.heard.delete(l) }, () => window.location.search)),
  }
})

import { resetToast, ToastHost } from '@/components/hrv/toast'
import { readSaid, type Reading, type Said } from '@/lib/system-health/reading'
import SystemHealthView from './SystemHealthView'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const AT = (JSON.parse(SAMPLE) as { now: number }).now
const said = readSaid(SAMPLE, AT) as Said
const WELL: Said = {
  ...said, problems: said.problems.slice(1), places: said.places.map(p => ({ ...p, now: 'up' })),
  jobs: said.jobs.map(j => ({ ...j, wrong: j.wrong === null ? null : 0, links: j.links.map(l => (l.how === 'slow' ? { ...l, how: 'ok' } : l)) })), troubles: said.troubles.filter(t => t.to !== null),
  load: { now: { ...said.load!.now!, high: false }, strains: said.load!.strains.filter(s => s.to !== null) }, faults: said.faults.filter(f => f.to !== null),
}
const MIN = 60_000
const PAGE = 'https://watch.example/status'

/** Each test's reading is its own: the page remembers by its time when this browser first had one. */
let tests = 0
let at = AT
/** The watch looked a minute before it was asked. */
const well = (over: Partial<Said> = {}): Reading => ({ at, state: 'said', said: { ...WELL, watch: { ...WELL.watch, looked: at - MIN }, ...over } })
const show = (reading: Reading, page = PAGE) => render(<><SystemHealthView reading={reading} watchPage={page} /><ToastHost /></>)
const tab = (name: RegExp) => { fireEvent.click(screen.getByRole('tab', { name })); act(() => m.heard.forEach(l => l())) }
const card = (name: string) => screen.getByRole('group', { name }).textContent
const rows = (label: string) => within(screen.getByRole('table', { name: label })).getAllByRole('row').slice(1).map(r => r.textContent)
const later = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(AT)
  at = AT + ++tests
  m.refresh.mockReset()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/system-health')
})
afterEach(() => {
  resetToast()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('when all is well', () => {
  it('says so, as of when, and that there is nothing to fix', () => {
    show(well())
    expect(screen.getByText('As of 11:18')).toBeInTheDocument()
    expect(card('Venture now')).toBe('Venture nowUpAt 11:17')
    expect(card('Times stopped')).toBe('Times stopped14 minutes, since 2 Jan 2027')
    expect(card('Last new version')).toBe('Last new version10:512 since 2 Jan 2027')
    expect(card('Phones that ring')).toBe('Phones that ring1If Venture stops')
    expect(screen.getByText('Nothing to fix')).toHaveAttribute('data-good', 'true')
    tab(/Status/)
    expect(rows('Status')).toEqual(['PortalUp132 ms11:17', 'Sign-inUp132 ms11:17', 'DatabaseUp132 ms11:10', 'Database loadAt ease70 of 90 in use11:17', 'The watchChecking—11:17'])
  })

  // 不可以显示旧的绿色: a page left open asks nothing, so its green must go by itself.
  it('says so until the watch’s look is three minutes old, and then only when that was: no green is left, and nothing was asked', () => {
    show(well())
    later(2 * MIN)
    expect(card('Venture now')).toContain('Up')
    later(10_000)
    expect(card('Venture now')).toBe('Venture nowUnknownLast known 11:17')
    expect(screen.getByText('Nothing to fix at 11:17')).not.toHaveAttribute('data-good')
    expect(screen.getByText('As of 11:18')).toHaveAttribute('data-old', 'true')
    tab(/Status/)
    expect(rows('Status')).toEqual(['PortalUnknown—11:17', 'Sign-inUnknown—11:17', 'DatabaseUnknown—11:10', 'Database loadUnknown—11:17', 'The watchUnknown—11:17'])
    later(60 * MIN)
    expect(m.refresh).not.toHaveBeenCalled()
  })

  it('a computer that slept, and a page shown again from memory, are as old as they are from the first look', () => {
    const reading = well()
    const first = show(reading)
    vi.setSystemTime(AT + 8 * 60 * MIN)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(card('Venture now')).toContain('Unknown')
    first.unmount()
    show(reading)
    expect(card('Venture now')).toContain('Unknown')
  })

  // Left before its answer came, the page was opened again from the router's memory: a reading hours old, and "Up".
  it('a reading that was kept and never drawn is as old as it is, from its first paint', () => {
    vi.setSystemTime(AT + 2 * MIN + 1000)
    show(well())
    expect(card('Venture now')).toContain('Unknown')
    expect(screen.queryByText('Nothing to fix')).toBeNull()
  })

  it('a computer whose clock is behind, or is set back, keeps no green for it', () => {
    vi.setSystemTime(AT - 60 * MIN)
    show(well())
    expect(card('Venture now')).toContain('Up')
    later(2 * MIN)
    vi.setSystemTime(AT - 120 * MIN)
    later(MIN + 10_000)
    expect(card('Venture now')).toContain('Unknown')
  })

  it('left open overnight, its times say which day they are of', () => {
    show(well({ releases: [AT - 27 * MIN] }))
    later(22 * 60 * MIN)
    expect(screen.getByText('As of 1 Jan, 11:18')).toBeInTheDocument()
    expect(card('Venture now')).toBe('Venture nowUnknownLast known 1 Jan, 11:17')
    expect(card('Last new version')).toContain('1 Jan, 10:51')
    expect(screen.getByText('Nothing to fix at 1 Jan, 11:17')).toBeInTheDocument()
    tab(/History/)
    expect(rows('Stopped')[0]).toMatch(/^1 Jan, 10:47/)
  })

  it('Check again asks anew, and the new reading is green again', () => {
    const { rerender } = show(well())
    later(5 * MIN)
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(m.refresh).toHaveBeenCalledTimes(1)
    at += 5 * MIN
    rerender(<SystemHealthView reading={well()} watchPage={PAGE} />)
    expect(card('Venture now')).toBe('Venture nowUpAt 11:22')
  })
})

describe('when something is down', () => {
  it('Problems says where, since when, why, whom it touches, what to do and what it rests on, and copies the prompt', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show({ at, state: 'said', said })
    expect(card('Venture now')).toBe('Venture nowDownDatabase')
    // Beside it, a Page that is cut off, orders that do not come, a page that does not open and one that is slow, the database too busy
    // before it stopped, and a job of the portal's own that failed.
    expect(screen.getByRole('tab', { name: /Problems/ })).toHaveTextContent('7')
    const it = within(screen.getByRole('article', { name: 'Database is down' }))
    for (const words of ['Down 7 minutes', '11:11', 'Every connection to the database is taken (PGRST003)', 'Everybody. No page works, and orders and customers’ messages do not come in.']) expect(it.getByText(words)).toBeInTheDocument()
    expect(it.getByRole('link', { name: /Restart project/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/supabase\.com\//))
    expect(it.getByRole('link', { name: /Restart project/ })).toHaveAttribute('rel', 'noopener noreferrer')
    expect(it.getByText(/11:11 HTTP 504 PGRST003/)).toBeInTheDocument()
    await act(async () => { fireEvent.click(it.getByRole('button', { name: 'Copy prompt' })) })
    expect(copied).toHaveBeenCalledWith(said.problems[0].prompt)
    expect(screen.getByRole('status')).toHaveTextContent('Prompt copied')
  })

  it('a browser that will not copy shows the prompt, to be copied by hand', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('No', 'NotAllowedError'))
    show({ at, state: 'said', said })
    await act(async () => { fireEvent.click(within(screen.getByRole('article', { name: 'Database is down' })).getByRole('button', { name: 'Copy prompt' })) })
    expect(screen.getByRole('textbox', { name: 'Prompt' })).toHaveValue(said.problems[0].prompt)
  })
})

describe('without an answer, it never looks well', () => {
  const none = (state: 'unset' | 'refused' | 'silent') => {
    show({ at, state })
    expect(card('Venture now')).toBe('Venture nowUnknownNo reading')
    expect(screen.queryByText(/^Nothing to fix/)).toBeNull()
    expect(screen.getByRole('link', { name: /Open the watch/ })).toHaveAttribute('href', PAGE)
  }

  it('not connected yet', () => {
    none('unset')
    expect(screen.getByRole('article', { name: 'Not connected to the watch yet' })).toHaveTextContent('watch/README.md')
    expect(screen.queryByText(/^As of/)).toBeNull()
  })

  it('the key refused', () => {
    none('refused')
    expect(screen.getByRole('article', { name: 'The watch refused this page’s key' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy prompt' })).toBeNull()
  })

  it('no answer: since the last time it answered this browser — and the last reading is not shown in its place', () => {
    show(well()).unmount()
    at += 75 * MIN
    none('silent')
    expect(screen.getByRole('article', { name: 'No answer from the watch' })).toHaveTextContent('Last answer 11:18')
    tab(/Status/)
    expect(rows('Status')).toEqual(['PortalUnknown——', 'Sign-inUnknown——', 'DatabaseUnknown——', 'Database loadUnknown——', 'The watchNo answer——'])
    tab(/History/)
    expect(rows('Stopped')).toEqual([])
    expect(screen.getAllByText('No reading').length).toBeGreaterThan(1)
  })

  it('an older reading, shown again by Back, does not take the last answer back', () => {
    const older = well()
    show(older).unmount()
    at += 75 * MIN
    show(well()).unmount()
    show(older).unmount()
    at += MIN
    none('silent')
    expect(screen.getByRole('article', { name: 'No answer from the watch' })).toHaveTextContent('Last answer 12:33')
  })

  it('the watch itself stopped: nothing of Venture is known, though it answers', () => {
    show(well({ watch: { quiet: true, looked: AT - 9 * MIN, phones: 1 } }))
    expect(card('Venture now')).toBe('Venture nowUnknownLast known 11:09')
    expect(screen.getByRole('article', { name: 'The watch has stopped checking' })).toHaveTextContent('Stopped 9 minutesSince11:09')
    tab(/Status/)
    expect(rows('Status').map(r => r?.replace(/—.*$/, ''))).toEqual(['PortalUnknown', 'Sign-inUnknown', 'DatabaseUnknown', 'Database loadUnknown', 'The watchStopped'])
    // It was asked just now, and that it has stopped is as new as that.
    expect(screen.getByText('As of 11:18')).not.toHaveAttribute('data-old')
    later(3 * MIN + 10_000)
    expect(rows('Status').at(-1)).toMatch(/^The watchUnknown/)
  })
})

describe('the portal’s own jobs', () => {
  const JOBS = ['Phone notifications', 'Showroom sheets', 'Lead View messages', 'Lead follow-ups', 'The Conts orders', 'Hourly work']

  it('Status says of each how often it runs, how it went, how long it took, when, and when it is next due', () => {
    show({ at, state: 'said', said })
    tab(/Status/)
    expect(rows('Jobs')).toEqual([
      'Phone notificationsevery 5 minutesWell0.4 s11:0911:14',
      // At 11:18: two that should have run again are not well by their last.
      'Showroom sheetsevery 5 minutesOverdue3.2 s11:06—',
      'Lead View messagesevery 5 minutesFailing31 s11:07—',
      'Lead follow-upsevery 5 minutesOverdue0.3 s11:05—',
      'The Conts ordersevery 5 minutesFailed last time1.9 s11:0811:13',
      'Hourly workevery hourWell41 s11:0012:00',
    ])
  })

  it('once the reading has had its time nothing of them is well, and without one nothing of them is known', () => {
    show(well()).rerender(<SystemHealthView reading={well()} watchPage={PAGE} />)
    tab(/Status/)
    later(3 * MIN + 10_000)
    expect(rows('Jobs')[0]).toBe('Phone notificationsevery 5 minutesUnknown0.4 s11:09—')
    expect(rows('Jobs').every(r => r!.includes('Unknown'))).toBe(true)
  })

  it.each(['unset', 'refused', 'silent'] as const)('%s: each is there, and unknown', state => {
    show({ at, state })
    tab(/Status/)
    expect(rows('Jobs')).toEqual(JOBS.map(name => `${name}every ${name === 'Hourly work' ? 'hour' : '5 minutes'}Unknown———`))
  })

  it('Problems says which one nothing is heard of and which keeps failing, and copies a prompt of its own', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show(well({ jobs: WELL.jobs.map(j => (j.job === 'push' ? { ...j, late: AT - 30 * MIN } : j)), troubles: said.troubles.filter(t => !['connections', 'pages'].includes(t.job)) }))
    expect(card('Venture now')).toContain('Up')
    expect(screen.getAllByRole('article').map(a => a.getAttribute('aria-label'))).toEqual(['Phone notifications: no report', 'Messenger and Instagram chats: failing'])
    const it = within(screen.getByRole('article', { name: 'Messenger and Instagram chats: failing' }))
    for (const words of ['3 times in a row', '10:57', 'Meta gave nothing it could use, for any of them.', 'Customer Service. A message Meta did not hand over by itself stays missing.', 'Copy the prompt and paste it into the terminal']) expect(it.getByText(words)).toBeInTheDocument()
    await act(async () => { fireEvent.click(it.getByRole('button', { name: 'Copy prompt' })) })
    expect(copied).toHaveBeenCalledWith(expect.stringContaining('Venture 的定时工作坏了'))
  })

  it('History says which failed before, and for how long', () => {
    show(well())
    tab(/History/)
    expect(rows('Jobs that failed')).toEqual(['10:54Phone notifications15 minutesThe database had no connection free.'])
  })
})

describe('what Venture is connected to', () => {
  it('Status says of each whose it is, how it is now and when that was seen, what is wrong first', () => {
    show({ at, state: 'said', said })
    tab(/Status/)
    expect(rows('Connections')).toEqual([
      'Carres · MessengerMetaCut off11:00',
      '2990 ordersHouzs ERPNothing came11:00',
      'The Conts · ordersThe Conts ERPFailed last time11:08',
      // It gave no answer this hour.
      '@carres · InstagramMetaNot known11:00',
      'The Conts · Facebook formsMetaConnected11:00', 'The Conts · WhatsAppMetaConnected11:00', 'Messenger · what comes inMetaConnected11:00', 'WhatsApp · what comes inMetaConnected11:00',
      'Houzs ordersHouzs ERPConnected11:00', 'Products, prices, Sales AttendingHouzs ERPConnected11:00', 'Product stories2990 POSConnected11:00',
      'The Conts · products and pricesThe Conts ERPConnected11:00',
      // At 11:18 the job that reads them should have run again.
      'Showroom sheetsGoogleNot known11:06',
      'Ads, and which still runMetaConnected11:00', 'Voice notes in wordsElevenLabsNot known11:07', 'Phone notificationsApple and GoogleConnected11:09',
    ])
  })

  it('once the reading has had its time nothing of them is known, nor without one', () => {
    show(well()).rerender(<SystemHealthView reading={well()} watchPage={PAGE} />)
    tab(/Status/)
    later(3 * MIN + 10_000)
    expect(rows('Connections').every(r => r!.includes('Not known'))).toBe(true)
  })
  it.each(['unset', 'refused', 'silent'] as const)('%s: none is known', state => {
    show({ at, state })
    tab(/Status/)
    expect(rows('Connections')).toHaveLength(7)
    expect(rows('Connections').every(r => r!.endsWith('Not known—'))).toBe(true)
  })

  it('Problems says which is cut off, and where to press: with a prompt only where the code may be at fault', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show(well({ troubles: said.troubles.filter(t => t.job !== 'pages') }))
    expect(screen.getAllByRole('article').map(a => a.getAttribute('aria-label'))).toEqual(['Carres · Messenger: cut off', '2990 orders: nothing came', 'Messenger and Instagram chats: failing'])
    const it = within(screen.getByRole('article', { name: 'Carres · Messenger: cut off' }))
    for (const words of ['Last check 11:00', 'Customer Service. Nobody can answer its customers from Lead View, and what they write may not come in.']) expect(it.getByText(words)).toBeInTheDocument()
    expect(it.getByRole('link', { name: /^Meta Business Settings › Accounts/ })).toHaveAttribute('href', 'https://business.facebook.com/settings')
    expect(it.queryByRole('button', { name: 'Copy prompt' })).toBeNull()
    await act(async () => { fireEvent.click(within(screen.getByRole('article', { name: '2990 orders: nothing came' })).getByRole('button', { name: 'Copy prompt' })) })
    expect(copied).toHaveBeenCalledWith(expect.stringContaining('Venture 跟 Houzs ERP 的连接有问题：2990 orders'))
  })

  it('History says what the portal put right by itself, and that it was off for no longer than an hour', () => {
    show(well({ troubles: [...WELL.troubles, { id: 90, job: 'connections', step: 'pos', from: AT - 300 * MIN, to: AT - 180 * MIN, times: 2, code: 'quiet', name: 'Product stories', rang: false }] }))
    tab(/History/)
    expect(rows('Connections that failed')).toEqual(['10:00The Conts · Facebook formsAt most 1 hourMeta had stopped handing over what comes in. The portal switched that on again by itself.',
      // Looked at once an hour, it was off for as long at least.
      '06:18Product storiesAt least 2 hoursThe POS has not asked for two hours or more. It asks every 30 seconds.'])
  })
})

describe('the database’s load, the pages, and what broke', () => {
  const PAYROLL = 'Payroll · /hr-costing/payroll/[period]'
  it('Status says how full the database is, and of every page together, what is wrong and the slowest how long people wait', () => {
    show({ at, state: 'said', said })
    tab(/Status/)
    expect(rows('Status')[3]).toBe('Database loadToo busy70 of 90 in use11:17')
    expect(rows('Pages')).toEqual([
      'Every pageWellusually 0.8 s · 1 in 10 over 2.1 s · opened 1,704 times in 24 hours', `${PAYROLL}Slowusually 4.2 s · 1 in 10 over 9.8 s · opened 31 times in 24 hours`, 'Payments · /paymentsWell—',
    ])
  })

  it('once the reading has had its time none of it is well, and without one there is nothing to show', () => {
    show(well()).rerender(<SystemHealthView reading={well()} watchPage={PAGE} />)
    tab(/Status/)
    expect(rows('Pages')[1]).toContain('Well')
    later(3 * MIN + 10_000)
    expect(rows('Pages').every(r => r!.includes('Not known'))).toBe(true)
  })
  it.each([['unset', 'No reading'], ['silent', 'No reading']] as const)('%s: %s', (state, words) => {
    show({ at, state })
    tab(/Status/)
    expect(within(screen.getByRole('table', { name: 'Pages' })).getByText(words)).toBeInTheDocument()
  })
  it('a watch that was never told of them says so', () => {
    show(well({ jobs: WELL.jobs.filter(j => j.job !== 'pages') }))
    tab(/Status/)
    expect(within(screen.getByRole('table', { name: 'Pages' })).getByText('Not counted yet')).toBeInTheDocument()
  })

  it('Problems has a card with a prompt for each: a database that is too busy, a page that does not open, one that is slow', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show(well({ troubles: said.troubles.filter(t => t.job === 'pages'), load: said.load, faults: said.faults }))
    const titles = ['Payments · /payments/[id]: does not open', 'Database is too busy', `${PAYROLL}: slow`]
    expect(screen.getAllByRole('article').map(a => a.getAttribute('aria-label'))).toEqual(titles)
    for (const name of titles) await act(async () => { fireEvent.click(within(screen.getByRole('article', { name })).getByRole('button', { name: 'Copy prompt' })) })
    expect(copied.mock.calls.map(([text]) => text.split('\n')[0].replace(/：.*$/, ''))).toEqual(['Venture 有一页打不开', 'Venture 的资料库很忙', 'Venture 有一页很慢'])
  })

  it('History says when each was before, and for how long', () => {
    show(well({ troubles: [{ ...said.troubles.find(t => t.job === 'pages')!, to: AT - 18 * MIN }] }))
    tab(/History/)
    expect(rows('Database too busy')).toEqual(['10:51Database6 minutesIt was answering 27 of the 30 questions the portal can ask at once. Its longest read took 4.2 seconds.'])
    expect(rows('Broke on the server')).toEqual(['30 Dec 2026, 08:43/t/[code]/f/[key]25 minutesIt failed: At least 3 times: what it asked did not answer in time'])
    expect(rows('Pages slow, or broke in the browser')).toEqual([expect.stringMatching(/^10:01Payroll · \/hr-costing\/payroll\/\[period\]At least 59 minutesMore than half/)])
  })
})

describe('History', () => {
  it('lists what stopped, how long and why, and each day’s new versions', () => {
    show({ at, state: 'said', said })
    tab(/History/)
    // What still goes on is Problems'.
    expect(rows('Stopped')).toEqual(['10:47Portal4 minutesPossibly the new version is broken'])
    expect(rows('New versions')).toEqual(['Fri 1 Jan210:51  10:46'])
    fireEvent.click(within(screen.getByRole('table', { name: 'Stopped' })).getAllByRole('row')[1])
    const drawer = within(screen.getByRole('dialog', { name: /Portal/ }))
    for (const words of ['10:47 to 10:51 · 4 minutes', 'Everybody. No page worked, and orders and customers’ messages did not come in.', 'Not recorded']) expect(drawer.getByText(words)).toBeInTheDocument()
    expect(drawer.getByRole('button', { name: 'Copy prompt' })).toBeInTheDocument()
    fireEvent.click(drawer.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says since when it has counted: what stopped before the watch was there is not nothing', () => {
    show(well({ problems: [], releases: [] }))
    tab(/History/)
    expect(screen.getByText('Nothing has stopped')).toBeInTheDocument()
    expect(screen.getAllByText('SINCE 2 JAN 2027')).toHaveLength(2)
    expect(card('Times stopped')).toBe('Times stopped0Since 2 Jan 2027')
  })

  // "Nothing has stopped" stood under "Times stopped 1".
  it('with the first still going on, says that nothing else has', () => {
    show({ at, state: 'said', said: { ...said, problems: said.problems.slice(0, 1) } })
    tab(/History/)
    expect(card('Times stopped')).toContain('Times stopped1')
    expect(screen.getByText('Nothing else has stopped')).toBeInTheDocument()
  })

  it('says when there may be older ones, and counts two at once as one while', () => {
    show(well({ problems: Array.from({ length: 50 }, (_, i) => ({ ...said.problems[1], id: i + 1 })), more: true }))
    expect(card('Times stopped')).toBe('Times stopped50+4 minutes, the latest 50')
    tab(/History/)
    expect(screen.getByText(/^The latest 50/)).toBeInTheDocument()
  })
})
