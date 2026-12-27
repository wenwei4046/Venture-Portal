import { beforeEach, describe, expect, it, vi } from 'vitest'

// Performance's *Read again* (2026-12-27): it lets go of what Meta said, so the page asks anew — once in five minutes for
// everybody together; in between the page is only drawn again. It writes nothing.

const said = vi.hoisted(() => [] as string[])
const stamps = vi.hoisted(() => new Map<string, number>())
vi.mock('next/cache', () => ({
  updateTag: (t: string) => { said.push(t) },
  refresh: () => { said.push('drawn again') },
  // As Next keeps one: fresh, it is handed out; over its time, it is handed out once more and made anew behind it.
  unstable_cache: (f: () => Promise<number>, key: string[], { revalidate }: { revalidate: number }) => async () => {
    const k = key.join()
    const had = stamps.get(k)
    if (had === undefined || Date.now() - had >= revalidate * 1000) stamps.set(k, await f())
    return had ?? stamps.get(k)
  },
}))
const open = vi.hoisted(() => ({ tabs: [] as string[] }))
vi.mock('@/lib/auth', () => ({ requireActionOn: async (pages: string | string[], fn: string, action: string) => { said.push(`${[pages].flat().join(' ')} ${fn}.${action}`); return { tabs: open.tabs } } }))
vi.mock('@/lib/report/live-spend', () => ({ SPEND_TAGS: { recent: 'spend', old: 'spend before' } }))
vi.mock('./ads-server', () => ({ ADS_TAGS: { recent: 'ads', old: 'ads before' } }))
vi.mock('./performance-server', () => ({ POSTS_TAGS: { now: 'posts', past: 'posts before' } }))
vi.mock('./performance-kept', () => ({ letGoOfRows: () => { said.push('rows') } }))

const at = (time: string) => vi.setSystemTime(new Date(`2026-12-20T${time}Z`))
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  at('07:00:00')
  said.length = 0
  open.tabs = ['mkt.perf_overview.view', 'mkt.perf_social.view']
  stamps.clear()
  return () => { vi.useRealTimers() }
})

describe('Read again', () => {
  it('has Meta asked again for what can still change; for what is over too, when that is looked at or was not given', async () => {
    const { readAdsAgain, readPostsAgain } = await import('./performance-actions')
    await readAdsAgain({ posts: false, past: false })
    expect(said).toEqual(['/marketing/performance /marketing/performance/ads marketing.view', 'rows', 'spend', 'ads'])
    said.length = 0
    await readPostsAgain({ past: true })
    expect(said).toEqual(['/marketing/performance/social marketing.view', 'rows', 'posts', 'posts before'])
  })
  it('has the database asked again on Products, and Meta not at all: nothing there is Meta’s', async () => {
    const { readGoodsAgain } = await import('./performance-actions')
    open.tabs = ['mkt.perf_products.view']
    await readGoodsAgain()
    expect(said).toEqual(['/marketing/performance/products marketing.view', 'rows', 'drawn again'])
  })
  it('does nothing for whoever that page is closed to: it has no such button', async () => {
    const { readAdsAgain, readGoodsAgain, readPostsAgain } = await import('./performance-actions')
    open.tabs = ['mkt.perf_products.view']
    await readAdsAgain({ posts: true, past: true })
    await readPostsAgain({ past: true })
    open.tabs = ['mkt.perf_ads.view']
    await readGoodsAgain()
    expect(said.filter(x => !x.startsWith('/'))).toEqual([])
    await readAdsAgain({ posts: false, past: false })
    expect(said.filter(x => !x.startsWith('/'))).toEqual(['rows', 'spend', 'ads'])
  })
  it('asks for each of them once in five minutes, whoever presses and on whichever page', async () => {
    const { readAdsAgain, readPostsAgain } = await import('./performance-actions')
    await readPostsAgain({ past: false })
    at('07:02:00')
    await readPostsAgain({ past: false })
    expect(said.slice(1)).toEqual(['rows', 'posts', '/marketing/performance/social marketing.view', 'rows', 'drawn again'])
    said.length = 0
    // Overview has the ads asked for; the posts were, two minutes ago.
    await readAdsAgain({ posts: true, past: false })
    expect(said.slice(1)).toEqual(['rows', 'spend', 'ads'])
    said.length = 0
    at('07:05:01')
    await readPostsAgain({ past: false })
    at('07:06:00')
    await readPostsAgain({ past: false })
    expect(said.filter(x => !x.startsWith('/') && x !== 'rows')).toEqual(['posts', 'drawn again'])
  })
})
