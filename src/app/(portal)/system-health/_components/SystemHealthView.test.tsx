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
const WELL: Said = { ...said, problems: said.problems.slice(1), places: said.places.map(p => ({ ...p, now: 'up' })) }
const MIN = 60_000
const PAGE = 'https://watch.example/status'

/** Each test's reading is its own: the page remembers by its time when this browser first had one. */
let tests = 0
let at = AT
const well = (over: Partial<Said> = {}): Reading => ({ at, state: 'said', said: { ...WELL, ...over } })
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
    expect(card('Venture now')).toBe('Venture nowUpAt 11:18')
    expect(card('Times stopped')).toBe('Times stopped14 minutes, since 2 Jan 2027')
    expect(card('Last new version')).toBe('Last new version10:512 since 2 Jan 2027')
    expect(card('Phones that ring')).toBe('Phones that ring1If Venture stops')
    expect(screen.getByText('Nothing to fix')).toHaveAttribute('data-good', 'true')
    tab(/Status/)
    expect(rows('Status')).toEqual(['PortalUp132 ms11:17', 'Sign-inUp132 ms11:17', 'DatabaseUp132 ms11:10', 'The watchChecking—11:17'])
  })

  // 不可以显示旧的绿色: a page left open asks nothing, so its green must go by itself.
  it('says so for three minutes, and then only when it was: no green is left, and nothing was asked', () => {
    show(well())
    later(3 * MIN)
    expect(card('Venture now')).toContain('Up')
    later(10_000)
    expect(card('Venture now')).toBe('Venture nowUnknownLast known 11:18')
    expect(screen.getByText('Nothing to fix at 11:18')).not.toHaveAttribute('data-good')
    expect(screen.getByText('As of 11:18')).toHaveAttribute('data-old', 'true')
    tab(/Status/)
    expect(rows('Status')).toEqual(['PortalUnknown—11:17', 'Sign-inUnknown—11:17', 'DatabaseUnknown—11:10', 'The watchUnknown—11:17'])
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

  it('Check again asks anew, and the new reading is green again', () => {
    const { rerender } = show(well())
    later(5 * MIN)
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(m.refresh).toHaveBeenCalledTimes(1)
    at += 5 * MIN
    rerender(<SystemHealthView reading={well()} watchPage={PAGE} />)
    expect(card('Venture now')).toBe('Venture nowUpAt 11:23')
  })
})

describe('when something is down', () => {
  it('Problems says where, since when, why, whom it touches, what to do and what it rests on, and copies the prompt', async () => {
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show({ at, state: 'said', said })
    expect(card('Venture now')).toBe('Venture nowDownDatabase')
    expect(screen.getByRole('tab', { name: /Problems/ })).toHaveTextContent('1')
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
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' })) })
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
    expect(rows('Status')).toEqual(['PortalUnknown——', 'Sign-inUnknown——', 'DatabaseUnknown——', 'The watchNo answer——'])
    tab(/History/)
    expect(rows('Stopped')).toEqual([])
    expect(screen.getAllByText('No reading').length).toBeGreaterThan(1)
  })

  it('the watch itself stopped: nothing of Venture is known, though it answers', () => {
    show(well({ watch: { quiet: true, looked: AT - 9 * MIN, phones: 1 }, places: WELL.places.map(p => ({ ...p, now: 'unknown' })) }))
    expect(card('Venture now')).toBe('Venture nowUnknownLast known 11:09')
    expect(screen.getByRole('article', { name: 'The watch has stopped checking' })).toHaveTextContent('Stopped 9 minutesSince11:09')
    tab(/Status/)
    expect(rows('Status').map(r => r?.replace(/—.*$/, ''))).toEqual(['PortalUnknown', 'Sign-inUnknown', 'DatabaseUnknown', 'The watchStopped'])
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

  it('says when there may be older ones, and counts two at once as one while', () => {
    show(well({ problems: Array.from({ length: 50 }, (_, i) => ({ ...said.problems[1], id: i + 1 })), more: true }))
    expect(card('Times stopped')).toBe('Times stopped50+4 minutes, since 2 Jan 2027')
    tab(/History/)
    expect(screen.getByText(/^The latest 50/)).toBeInTheDocument()
  })
})
