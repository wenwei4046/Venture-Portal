import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The days Performance's pages open with, and the addresses it had before 2026-12-27.

vi.mock('server-only', () => ({}))
const jar = new Map<string, string>()
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined) }) }))

describe('the days a page opens with', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // 01:30 on the 28th at the office, still the 27th in UTC.
    vi.setSystemTime(new Date('2026-12-27T17:30:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    jar.clear()
  })
  const open = async (asked?: string, months = 5) => (await import('./performance-days')).pageDays(asked, months)

  it('are this month so far, read from two months back', async () => {
    expect(await open()).toEqual({ days: { from: '2026-12-01', to: '2026-12-28' }, today: '2026-12-28', first: '2026-07-01', from: '2026-10-01', read: '1:30 am' })
  })
  it('are those of the address, and what they are held against is read too', async () => {
    expect(await open('2026-09-01~2026-09-30')).toMatchObject({ days: { from: '2026-09-01', to: '2026-09-30' }, from: '2026-08-01' })
    // Never further back than the page goes.
    expect(await open('2026-01-01~2026-12-28')).toMatchObject({ days: { from: '2026-07-01', to: '2026-12-28' }, from: '2026-07-01' })
    expect((await open('nonsense')).days.from).toBe('2026-12-01')
  })
  it('are those chosen on the page before, today — and tomorrow this month again', async () => {
    jar.set('vp-mkt-days', encodeURIComponent('2026-12-28|2026-12-22~2026-12-28'))
    expect((await open()).days).toEqual({ from: '2026-12-22', to: '2026-12-28' })
    // Decoded already, as Next hands it over.
    jar.set('vp-mkt-days', '2026-12-28|2026-12-22~2026-12-28')
    expect((await open()).days.from).toBe('2026-12-22')
    for (const old of [encodeURIComponent('2026-12-27|2026-12-22~2026-12-27'), '%', '']) {
      jar.set('vp-mkt-days', old)
      expect((await open()).days.from).toBe('2026-12-01')
    }
  })
})

describe('an address of before', () => {
  it('leads to the page that has it now, with its month', async () => {
    const { oldAddress } = await import('./performance-days')
    expect(oldAddress({ show: 'ads', m: '2026-11' }, '2026-12-28')).toBe('/marketing/performance/ads?days=2026-11-01~2026-11-30')
    expect(oldAddress({ show: 'ads' }, '2026-12-28')).toBe('/marketing/performance/ads')
    expect(oldAddress({ m: '2026-12' }, '2026-12-28')).toBe('/marketing/performance/social?days=2026-12-01~2026-12-28')
    expect(oldAddress({ m: 'x', show: 'posts' }, '2026-12-28')).toBe('/marketing/performance/social?days=2026-12-01~2026-12-28')
    expect(oldAddress({}, '2026-12-28')).toBeNull()
  })
})
