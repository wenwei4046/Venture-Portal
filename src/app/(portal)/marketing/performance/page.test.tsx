import { beforeEach, describe, expect, it, vi } from 'vitest'

// Performance's pages (2026-12-27 — Marketing View v2, note 13): what is spent and sold is the managers', the posts are
// everybody's in Marketing; an address of before leads to the page that has it now; nothing is read for somebody led away.

const may = vi.hoisted(() => ({ manage: true }))
const read = vi.hoisted(() => ({
  outlets: vi.fn(async (..._: unknown[]) => ({ ok: false, reason: '' })), ads: vi.fn(async (..._: unknown[]) => ({ ads: [], refused: [], readAt: null })),
  social: vi.fn(async (..._: unknown[]) => ({ posts: [], crowds: [], refused: [], readAt: null })), goods: vi.fn(async (..._: unknown[]) => ({ ok: false, reason: '' })),
}))
const asked = vi.hoisted(() => [] as string[])
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to ${to}`) } }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/auth', () => ({
  requirePage: async (route: string) => { asked.push(route) },
  mayActOn: async () => may.manage,
  requireActionOn: async (page: string, fn: string, action: string) => { asked.push(`${page} ${fn}.${action}`); if (!may.manage) throw new Error('to /dashboard') },
}))
vi.mock('@/lib/marketing/outlets-server', () => ({ readOutlets: read.outlets }))
vi.mock('@/lib/marketing/ads-server', () => ({ readAdsFeed: read.ads }))
vi.mock('@/lib/marketing/social-server', () => ({ readSocial: read.social }))
vi.mock('@/lib/marketing/goods-server', () => ({ readGoods: read.goods }))
vi.mock('@/lib/marketing/performance-actions', () => ({ readAdsAgain: async () => undefined, readPostsAgain: async () => undefined }))
for (const page of ['Overview', 'Ads', 'Products', 'SocialMedia']) vi.doMock(`@/components/mkt/perf/${page}`, () => ({ default: () => null }))

const open = async (page: string, q: Record<string, string> = {}) => {
  const { default: Page } = await ({ '': () => import('./page'), ads: () => import('./ads/page'), products: () => import('./products/page'), social: () => import('./social/page'), analysis: () => import('../analysis/page') })[page]!() as { default: (p: { searchParams: Promise<Record<string, string>> }) => Promise<unknown> }
  return Page({ searchParams: Promise.resolve(q) }).then(() => 'drawn', (e: Error) => e.message)
}

beforeEach(() => {
  vi.useRealTimers()
  may.manage = true
  asked.length = 0
  Object.values(read).forEach(f => f.mockClear())
})

describe('who sees what', () => {
  it('a manager all four of them, each asked by its own route', async () => {
    expect([await open(''), await open('ads'), await open('products'), await open('social')]).toEqual(['drawn', 'drawn', 'drawn', 'drawn'])
    expect(asked).toEqual([
      '/marketing/performance', '/marketing/performance/ads', '/marketing/performance/ads marketing.manage', '/marketing/performance/products', '/marketing/performance/products marketing.manage', '/marketing/performance/social',
    ])
  })
  it('anybody else the posts: the Overview leads there, and no money is read on the way', async () => {
    may.manage = false
    expect(await open('')).toBe('to /marketing/performance/social')
    expect(await open('ads')).not.toBe('drawn')
    expect(await open('products')).not.toBe('drawn')
    expect([read.outlets, read.ads, read.goods].map(f => f.mock.calls.length)).toEqual([0, 0, 0])
    expect(await open('social')).toBe('drawn')
  })
})

describe('what is read', () => {
  const today = (day: string) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(`${day}T04:00:00Z`)) }
  it('is the days’ own months, with those they are held against and drawn beside — none after them', async () => {
    today('2026-12-28')
    await open('social')
    await open('ads', { days: '2026-09-01~2026-09-30' })
    expect(read.social).toHaveBeenCalledExactlyOnceWith('2026-11-01', '2026-12-28', '2026-12-28')
    expect(read.ads).toHaveBeenCalledExactlyOnceWith('2026-08-01', '2026-12-28', '2026-09-30')
    expect(read.outlets).toHaveBeenCalledExactlyOnceWith('2026-08-01', '2026-09-30')
  })
  it('of the ads and the posts the Overview’s cards show, the days’ alone; no further back than their own pages', async () => {
    today('2026-12-28')
    await open('')
    expect(read.outlets).toHaveBeenLastCalledWith('2026-11-01', '2026-12-28')
    expect(read.ads).toHaveBeenLastCalledWith('2026-12-01', '2026-12-28', '2026-12-28')
    expect(read.social).toHaveBeenLastCalledWith('2026-12-01', '2026-12-28', '2026-12-28')
    await open('', { days: '2026-05-10~2026-12-28' })
    expect(read.social).toHaveBeenLastCalledWith('2026-07-01', '2026-12-28', '2026-12-28')
  })
})

describe('an address of before', () => {
  it('leads to the page that has it now', async () => {
    expect(await open('', { show: 'ads' })).toBe('to /marketing/performance/ads')
    expect(await open('', { m: '2026-11' })).toBe('to /marketing/performance/social?days=2026-11-01~2026-11-30')
    expect(await open('analysis')).toBe('to /marketing/performance/products')
  })
  it('Analysis stays the managers’ even as it leads away', async () => {
    may.manage = false
    expect(await open('analysis')).not.toBe('to /marketing/performance/products')
  })
})
