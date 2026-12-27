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

  it('are this month so far, read with the eight weeks up to today', async () => {
    expect(await open()).toEqual({ days: { from: '2026-12-01', to: '2026-12-28' }, today: '2026-12-28', first: '2026-07-01', span: { from: '2026-11-01', to: '2026-12-28' }, gone: null })
  })
  it('are those of the address, read with what they are held against and none of the months after them', async () => {
    expect(await open('2026-11-01~2026-11-30')).toMatchObject({ days: { from: '2026-11-01', to: '2026-11-30' }, span: { from: '2026-10-01', to: '2026-11-30' } })
    // Never further back than the page goes.
    expect(await open('2026-01-01~2026-12-28')).toMatchObject({ days: { from: '2026-07-01', to: '2026-12-28' }, span: { from: '2026-07-01', to: '2026-12-28' }, gone: null })
    expect((await open('nonsense')).days.from).toBe('2026-12-01')
  })
  it('that are no longer read are said, whether an address asks for them or the page before had them', async () => {
    expect(await open('2026-05-01~2026-05-31')).toMatchObject({ days: { from: '2026-12-01', to: '2026-12-28' }, gone: '1 – 31 May' })
    // A page that goes back a year has them.
    expect(await open('2026-05-01~2026-05-31', 12)).toMatchObject({ days: { from: '2026-05-01', to: '2026-05-31' }, gone: null })
    jar.set('vp-mkt-days', encodeURIComponent('2026-12-28|2026-05-01~2026-05-31'))
    expect((await open()).gone).toBe('1 – 31 May')
    expect((await open('2026-11-01~2026-11-30')).gone).toBeNull()
    jar.set('vp-mkt-days', encodeURIComponent('2026-12-27|2026-05-01~2026-05-31'))
    expect((await open()).gone).toBeNull()
  })
  it('say when their numbers were read: as long ago as the oldest of them', async () => {
    const { markOf } = await import('./performance-days')
    expect(markOf({ readAt: 30, refused: [] }, { readAt: 20 }, { readAt: null })).toEqual({ at: 20, missing: false })
    expect(markOf({ readAt: null, refused: ['Carres: no'] })).toEqual({ at: Date.now(), missing: true })
    expect(markOf()).toEqual({ at: Date.now(), missing: false })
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
    const { leadsTo } = await import('./performance-days')
    const to = (q: Parameters<typeof leadsTo>[0]) => leadsTo(q, '2026-12-28', () => true)
    expect(to({ show: 'ads', m: '2026-11' })).toBe('/marketing/performance/ads?days=2026-11-01~2026-11-30')
    expect(to({ show: 'ads' })).toBe('/marketing/performance/ads')
    expect(to({ m: '2026-12' })).toBe('/marketing/performance/social?days=2026-12-01~2026-12-28')
    expect(to({ m: 'x', show: 'posts' })).toBe('/marketing/performance/social?days=2026-12-01~2026-12-28')
    expect([to({}), to({ days: '2026-12-01' })]).toEqual([null, null])
  })
  it('leads to the first page that is open where that one is closed, never round in a circle', async () => {
    const { leadsTo } = await import('./performance-days')
    const to = (q: Parameters<typeof leadsTo>[0], ...open: string[]) => leadsTo(q, '2026-12-28', r => open.includes(r.split('/')[3] ?? 'overview'))
    expect([to({}, 'products', 'social'), to({ days: '2026-12-01~2026-12-05' }, 'social')]).toEqual(['/marketing/performance/products', '/marketing/performance/social?days=2026-12-01~2026-12-05'])
    expect(to({ m: '2026-11' }, 'overview', 'ads')).toBe('/marketing/performance?days=2026-11-01~2026-11-30')
    expect(to({ show: 'ads' }, 'overview')).toBe('/marketing/performance')
    expect([to({ m: '2026-11' }), to({})]).toEqual([null, null])
  })
})
