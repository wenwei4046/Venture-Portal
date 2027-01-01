import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  INTENT_MS,
  RAIL_SETTLE_MS,
  canWarm,
  cancelWarmIntent,
  isAuditedRoute,
  prefetchOf,
  railEntered,
  usualPages,
  warmOnIntent,
  warmRoute,
} from './nav-warm'

// Vitest runs from the repository root.
const APP_DIR = resolve(process.cwd(), 'src/app')

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return pageFiles(path)
    return name === 'page.tsx' ? [path] : []
  })
}

/** src/app/(portal)/director-salary/[directorId]/page.tsx → /director-salary/x1 */
function sampleRoute(file: string): string {
  const segments = relative(APP_DIR, file)
    .split(/[\\/]/)
    .slice(0, -1)
    .filter((segment) => !/^\(.*\)$/.test(segment))
    .map((segment) => (/^\[.*\]$/.test(segment) ? 'x1' : segment))
  return '/' + segments.join('/')
}

describe('audited routes are never warmed', () => {
  // A warm is a full prefetch, and the server cannot tell it from a visit. A
  // page that writes access_log while it renders would record a view every
  // time somebody's pointer rested on its link. Every such page must be on
  // AUDITED_ROUTES — this fails the day one is added without it.
  const audited = pageFiles(APP_DIR).filter((file) => readFileSync(file, 'utf8').includes('log_data_access'))

  it('finds the pages that log on render (the scan itself works)', () => {
    expect(audited.map(sampleRoute).sort()).toEqual(
      ['/director-salary/x1', '/director-salary/x1/print', '/team/people'].sort(),
    )
  })

  it.each(audited.map((file) => [sampleRoute(file)]))('%s is on AUDITED_ROUTES', (route) => {
    expect(isAuditedRoute(route)).toBe(true)
  })

  it('does not over-reach onto the pages around them', () => {
    expect(isAuditedRoute('/team/hierarchy')).toBe(false)
    expect(isAuditedRoute('/team/people/new')).toBe(false)
    expect(isAuditedRoute('/director-salary')).toBe(false)
    expect(isAuditedRoute('/fund-in')).toBe(false)
  })
})

// 2027-01-02 — System Health asks the watch outside Venture each time it is drawn (the owner: 新的 menu link 不 prefetch).
describe('a page that waits for the press', () => {
  const here = 'https://portal.example/dashboard'
  it('is never fetched ahead: not by the pointer, not while idle, not by its own link', () => {
    expect(canWarm('/system-health', here)).toBe(false)
    expect(canWarm('/system-health?tab=history', here)).toBe(false)
    const often = { getItem: () => JSON.stringify({ '/system-health': 50, '/fund-in': 3 }), setItem: () => undefined }
    expect(usualPages(['/system-health', '/fund-in'], '/dashboard', often)).toEqual(['/fund-in'])
    expect([prefetchOf('/system-health'), prefetchOf('/system-health?tab=status'), prefetchOf('/fund-in'), prefetchOf('/system-healthy')]).toEqual([false, false, undefined, undefined])
  })
  it('but is read again when shown from memory, as an audited page is not', () => {
    expect(isAuditedRoute('/system-health')).toBe(false)
  })
  // Each of these draws a link for every row of a menu.
  it('is so in every menu that lists it', () => {
    for (const file of ['src/components/layout/ViewSidebar.tsx', 'src/components/layout/Sidebar.tsx', 'src/components/layout/MoreSheet.tsx', 'src/app/(portal)/dashboard/_components/FinanceOverview.tsx']) {
      expect(readFileSync(resolve(process.cwd(), file), 'utf8'), file).toMatch(/prefetch=\{prefetchOf\((item\.)?href\)\}/)
    }
  })
})

describe('canWarm', () => {
  const here = 'https://portal.example/hr-costing/payroll'

  it('warms another page of the portal', () => {
    expect(canWarm('/fund-in', here)).toBe(true)
    expect(canWarm('/settings?tab=banks', here)).toBe(true)
  })

  it('never warms the page being read, another origin, or an audited page', () => {
    expect(canWarm('/hr-costing/payroll', here)).toBe(false)
    expect(canWarm('https://elsewhere.example/fund-in', here)).toBe(false)
    expect(canWarm('/team/people', here)).toBe(false)
  })

  it('respects a data-saver connection', () => {
    const nav = navigator as Navigator & { connection?: unknown }
    const had = Object.getOwnPropertyDescriptor(nav, 'connection')
    Object.defineProperty(nav, 'connection', { value: { saveData: true }, configurable: true })
    try {
      expect(canWarm('/fund-in', here)).toBe(false)
    } finally {
      if (had) Object.defineProperty(nav, 'connection', had)
      else delete (nav as { connection?: unknown }).connection
    }
  })
})

const FULL = { kind: 'full' }

describe('warmOnIntent', () => {
  const prefetch = vi.fn()
  const router = { prefetch }

  beforeEach(() => {
    vi.useFakeTimers()
    prefetch.mockReset()
    window.history.replaceState(null, '', '/hr-costing/payroll')
    railEntered(0)
  })
  afterEach(() => {
    cancelWarmIntent()
    vi.useRealTimers()
  })

  it('warms the link once the pointer has rested on it', () => {
    warmOnIntent(router, '/fund-in')
    vi.advanceTimersByTime(INTENT_MS - 1)
    expect(prefetch).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(prefetch).toHaveBeenCalledWith('/fund-in', FULL)
  })

  it('warms nothing when the pointer moves on first', () => {
    warmOnIntent(router, '/fund-in')
    vi.advanceTimersByTime(INTENT_MS / 2)
    cancelWarmIntent()
    vi.advanceTimersByTime(INTENT_MS * 4)
    expect(prefetch).not.toHaveBeenCalled()
  })

  it('resolves a sweep to the link it stops on', () => {
    warmOnIntent(router, '/fund-in')
    vi.advanceTimersByTime(40)
    warmOnIntent(router, '/fund-out')
    vi.advanceTimersByTime(40)
    warmOnIntent(router, '/repayment-schedule')
    vi.advanceTimersByTime(INTENT_MS)
    expect(prefetch.mock.calls).toEqual([['/repayment-schedule', FULL]])
  })

  it('waits for a rail that is still sliding open', () => {
    const now = Date.now()
    railEntered(now)
    warmOnIntent(router, '/fund-in', now)
    vi.advanceTimersByTime(INTENT_MS)
    expect(prefetch).not.toHaveBeenCalled()
    vi.advanceTimersByTime(RAIL_SETTLE_MS - INTENT_MS)
    expect(prefetch).toHaveBeenCalledWith('/fund-in', FULL)
  })

  it('never warms an audited page, however long the pointer rests', () => {
    warmOnIntent(router, '/team/people')
    vi.advanceTimersByTime(INTENT_MS * 10)
    expect(prefetch).not.toHaveBeenCalled()
  })

  // Next 16 (2026-10-21): router.prefetch(href) defaults to AUTO, which for a page with no PPR fetches only its
  // loading boundary — the warmed click still waited for the server. The warm asks for the page, data included.
  it('asks for a FULL prefetch, not the AUTO that Next 16 defaults to', () => {
    warmRoute(router, '/fund-in')
    expect(prefetch).toHaveBeenCalledTimes(1)
    expect(prefetch.mock.calls[0][1]).toEqual({ kind: 'full' })
  })

  it('swallows a prefetch that throws', () => {
    prefetch.mockImplementation(() => {
      throw new Error('Invalid href')
    })
    expect(() => warmRoute(router, '/fund-in')).not.toThrow()
  })
})

describe('the pages somebody opens most are warmed while the portal sits idle (2026-10-08)', () => {
  const store = () => {
    const data = new Map<string, string>()
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
  }
  const NAV = ['/dashboard', '/payments', '/receipts', '/statements', '/reports/ledger', '/team/people', '/settings?tab=accounts']

  it('only pages opened at least twice, the most-visited first, never the one on screen or an audited one', async () => {
    const { recordVisit, usualPages } = await import('./nav-warm')
    const s = store()
    for (const [path, n] of [['/payments', 5], ['/reports/ledger', 3], ['/receipts', 1], ['/team/people', 9], ['/dashboard', 4]] as const) {
      for (let i = 0; i < n; i++) recordVisit(path, s)
    }
    expect(usualPages(NAV, '/dashboard', s, 9)).toEqual(['/payments', '/reports/ledger'])
    expect(usualPages(NAV, '/payments', s, 9)).toEqual(['/dashboard', '/reports/ledger'])
    // One, unless told otherwise (2027-01-02): each is a whole page worked out for somebody who may never open it.
    expect(usualPages(NAV, '/payments', s)).toEqual(['/dashboard'])
  })

  it('only links this person can see in the nav, matched without their query', async () => {
    const { recordVisit, usualPages } = await import('./nav-warm')
    const s = store()
    for (let i = 0; i < 3; i++) { recordVisit('/settings', s); recordVisit('/fund-in', s) }
    expect(usualPages(NAV, '/dashboard', s)).toEqual(['/settings?tab=accounts'])
  })

  it('a broken or empty store warms nothing', async () => {
    const { usualPages } = await import('./nav-warm')
    expect(usualPages(NAV, '/dashboard', null)).toEqual([])
    const s = store()
    s.setItem('vp-nav-visits', 'not json')
    expect(usualPages(NAV, '/dashboard', s)).toEqual([])
  })

  it('warms one at a time after a quiet spell, and a navigation first cancels the rest', async () => {
    vi.useFakeTimers()
    try {
      const { IDLE_WARM_AFTER_MS, IDLE_WARM_GAP_MS, warmWhenIdle } = await import('./nav-warm')
      window.history.replaceState({}, '', '/dashboard')
      const router = { prefetch: vi.fn() }
      const cancel = warmWhenIdle(router, ['/payments', '/reports/ledger', '/receipts'])
      vi.advanceTimersByTime(IDLE_WARM_AFTER_MS - 1)
      expect(router.prefetch).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(router.prefetch).toHaveBeenCalledTimes(1)
      expect(router.prefetch).toHaveBeenLastCalledWith('/payments', FULL)
      vi.advanceTimersByTime(IDLE_WARM_GAP_MS)
      expect(router.prefetch).toHaveBeenCalledTimes(2)
      cancel()
      vi.advanceTimersByTime(IDLE_WARM_GAP_MS * 5)
      expect(router.prefetch).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
