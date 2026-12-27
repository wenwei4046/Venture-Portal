import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageRoute } from '@/lib/page-tabs'

// Performance's pages (2026-12-27 — Marketing View v2, note 13): everybody's in Marketing, each until its own box is unticked; an
// address of before leads to the page that has it now; what is closed is not read, on the Overview neither.

const ALL = ['mkt.perf_overview.view', 'mkt.perf_ads.view', 'mkt.perf_products.view', 'mkt.perf_social.view']
const viewer = vi.hoisted(() => ({ tabs: [] as string[] }))
const read = vi.hoisted(() => ({
  outlets: vi.fn(async (..._: unknown[]) => ({ ok: false, reason: '' })), ads: vi.fn(async (..._: unknown[]) => ({ ads: [], refused: [], readAt: null })),
  social: vi.fn(async (..._: unknown[]) => ({ posts: [], crowds: [], refused: [], readAt: null })), goods: vi.fn(async (..._: unknown[]) => ({ ok: true, readAt: 7 })),
}))
const asked = vi.hoisted(() => [] as string[])
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) } }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/auth', async () => {
  const { opensPage } = await import('@/lib/page-tabs')
  return {
    requirePage: async (route: PageRoute) => { asked.push(route); if (!opensPage(viewer.tabs, route)) throw new Error('to /dashboard') },
    requireAuth: async () => viewer,
  }
})
vi.mock('@/lib/marketing/outlets-server', () => ({ readOutlets: read.outlets }))
vi.mock('@/lib/marketing/ads-server', () => ({ readAdsFeed: read.ads }))
vi.mock('@/lib/marketing/social-server', () => ({ readSocial: read.social }))
vi.mock('@/lib/marketing/goods-server', () => ({ readGoods: read.goods }))
vi.mock('@/lib/marketing/performance-actions', () => ({ readAdsAgain: async () => undefined, readGoodsAgain: async () => undefined, readPostsAgain: async () => undefined }))
for (const page of ['Overview', 'Ads', 'Products', 'SocialMedia']) vi.doMock(`@/components/mkt/perf/${page}`, () => ({ default: () => null }))

/** The page as it is drawn: what it hands its client part. */
const drawn = async (page: string, q: Record<string, string> = {}) => {
  const { default: Page } = await ({ '': () => import('./page'), ads: () => import('./ads/page'), products: () => import('./products/page'), social: () => import('./social/page'), analysis: () => import('../analysis/page') })[page]!() as { default: (p: { searchParams: Promise<Record<string, string>> }) => Promise<{ props: Record<string, unknown> }> }
  return Page({ searchParams: Promise.resolve(q) })
}
const open = (page: string, q: Record<string, string> = {}) => drawn(page, q).then(() => 'drawn', (e: Error) => e.message)

beforeEach(() => {
  vi.useRealTimers()
  viewer.tabs = ALL
  asked.length = 0
  Object.values(read).forEach(f => f.mockClear())
})

describe('who sees what', () => {
  it('everybody in Marketing all four of them, each asked by its own route', async () => {
    expect([await open(''), await open('ads'), await open('products'), await open('social')]).toEqual(['drawn', 'drawn', 'drawn', 'drawn'])
    expect(asked).toEqual(['/marketing/performance', '/marketing/performance/ads', '/marketing/performance/products', '/marketing/performance/social'])
  })
  it('a page whose box is off is not opened, and nothing of it is read', async () => {
    viewer.tabs = ['mkt.projects.view', 'mkt.tracking.view']
    expect(await Promise.all(['', 'ads', 'products', 'social', 'analysis'].map(p => open(p)))).toEqual(Array(5).fill('to /dashboard'))
    expect(Object.values(read).map(f => f.mock.calls.length)).toEqual([0, 0, 0, 0])
  })
  it('the Overview has no card of a page that is closed, and does not read it', async () => {
    const got = { ok: true, outlets: [], sellers: [], noOrders: null, readAt: 5, goods: { own: 'what 2990 sold', carres: null } } as never
    read.outlets.mockResolvedValue(got)
    viewer.tabs = ['mkt.perf_overview.view']
    const { props } = await drawn('')
    expect([props.ads, props.social, props.products, props.near]).toEqual([null, null, false, null])
    expect(await props.outlets).toMatchObject({ ok: true, goods: null })
    expect([await props.read, read.ads.mock.calls.length, read.social.mock.calls.length]).toEqual([{ at: 5, missing: false }, 0, 0])
    viewer.tabs = ['mkt.perf_overview.view', 'mkt.perf_products.view', 'mkt.perf_social.view']
    const more = (await drawn('')).props
    expect([more.ads, more.products, (await more.social as { posts: unknown[] }).posts, (await more.outlets as { goods: unknown }).goods]).toEqual([null, true, [], { own: 'what 2990 sold', carres: null }])
    read.outlets.mockResolvedValue({ ok: false, reason: '' })
  })
})

describe('what is read', () => {
  const today = (day: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${day}T04:00:00Z`)) }
  it('is the days’ own months, with those they are held against and drawn beside — none after them', async () => {
    today('2026-12-28')
    await open('social')
    await open('ads', { days: '2026-09-01~2026-09-30' })
    expect(read.social).toHaveBeenCalledExactlyOnceWith('2026-11-01', '2026-12-28', '2026-12-28')
    // Its ad accounts from the outlets' own rows (the last: from which day on those are read), not asked for again.
    expect(read.ads).toHaveBeenCalledExactlyOnceWith('2026-08-01', '2026-12-28', '2026-09-30', '2026-08-01')
    expect(read.outlets).toHaveBeenCalledExactlyOnceWith('2026-08-01', '2026-09-30')
  })
  it('of the ads and the posts the Overview’s cards show, the days’ alone; no further back than their own pages', async () => {
    today('2026-12-28')
    await open('')
    expect(read.outlets).toHaveBeenLastCalledWith('2026-11-01', '2026-12-28')
    expect(read.ads).toHaveBeenLastCalledWith('2026-12-01', '2026-12-28', '2026-12-28', '2026-11-01')
    expect(read.social).toHaveBeenLastCalledWith('2026-12-01', '2026-12-28', '2026-12-28')
    await open('', { days: '2026-05-10~2026-12-28' })
    expect(read.social).toHaveBeenLastCalledWith('2026-07-01', '2026-12-28', '2026-12-28')
  })
})

describe('when it was read', () => {
  it('Products says of its rows, which are kept some minutes', async () => {
    expect(await (await drawn('products')).props.read).toEqual({ at: 7, missing: false })
  })
})

describe('an address of before', () => {
  it('leads to the page that has it now', async () => {
    expect(await open('', { show: 'ads' })).toBe('to /marketing/performance/ads')
    expect(await open('', { m: '2026-11' })).toBe('to /marketing/performance/social?days=2026-11-01~2026-11-30')
    expect(await open('analysis')).toBe('to /marketing/performance/products')
  })
  it('and, the Overview closed, to a page that is open — before anybody is sent away', async () => {
    viewer.tabs = ['mkt.perf_social.view']
    expect(await open('', { m: '2026-11' })).toBe('to /marketing/performance/social?days=2026-11-01~2026-11-30')
    expect(await open('')).toBe('to /marketing/performance/social')
    viewer.tabs = []
    expect(await open('', { m: '2026-11' })).toBe('to /dashboard')
    expect(Object.values(read).map(f => f.mock.calls.length)).toEqual([0, 0, 0, 0])
  })
})
