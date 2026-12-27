import { describe, expect, it } from 'vitest'
import type { TodayCard } from '@/lib/me/today'
import { appTabAt, appTabOf, appTabs, moreRows, punchWord, underOf } from './tabs'

// The Marketing app's five tabs (2026-12-27, Marketing View v2 — note 18): each is a page at that page's own address, every other
// page is opened over them.

const STAFF = ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', 'mkt.my_claims.view']
const at = (href: string) => appTabAt(href)

describe('the tabs', () => {
  it('are My Space, the Work List, the buddies’ Home and More, at the pages’ own addresses', () => {
    expect(appTabs(STAFF).map(t => [t.label, t.href])).toEqual([['Tasks', '/marketing'], ['Projects', '/marketing/projects'], ['Space', '/marketing?home=1'], ['More', '/marketing/more']])
  })
  it('a page that is closed has no tab', () => {
    expect(appTabs(['mkt.overview.view']).map(t => t.key)).toEqual(['tasks', 'space', 'more'])
  })
  it('an address says which one is on', () => {
    expect(['/marketing', '/marketing?month=2026-12', '/marketing/projects', '/marketing/projects?q=reels', '/marketing/more'].map(at)).toEqual(['tasks', 'tasks', 'projects', 'projects', 'more'])
    // Home, a teammate's and a chat there are Space.
    expect(['/marketing?home=1', '/marketing?visit=s1', '/marketing?chat=s1'].map(at)).toEqual(['space', 'space', 'space'])
    // What is made new stands over the Work List.
    expect(['/marketing/new', '/marketing/campaigns/new'].map(at)).toEqual(['projects', 'projects'])
  })
  it('none is on where a page is opened over them', () => {
    expect(['/marketing/projects/TSK-CAR-2612-014', '/marketing/campaigns/CMP-CAR-2612-001', '/marketing/tracking', '/marketing/library?co=CAR', '/claims', '/it-support'].map(at)).toEqual([null, null, null, null, null, null])
    expect([appTabAt(null), appTabOf('/marketing/calendar', null)]).toEqual([null, null])
  })
  it('a place on the page is no other page', () => {
    expect([at('/marketing/projects#talk'), at('/marketing?home=1#x')]).toEqual(['projects', 'space'])
  })
})

describe('what stands under More', () => {
  it('is the menu without the two a tab is, each where its page opens', () => {
    const keys = moreRows(STAFF).map(r => r.key)
    expect(keys).toEqual(expect.arrayContaining(['calendar', 'library']))
    expect(keys).not.toContain('myspace')
    expect(keys).not.toContain('work')
    // The managers' tools are the managers'.
    expect(keys).not.toContain('tracking')
    expect(moreRows([...STAFF, 'mkt.tracking.view']).map(r => r.key)).toContain('tracking')
  })
  it('has Performance’s pages as their boxes stand', () => {
    const perf = (...tabs: string[]) => moreRows([...STAFF, ...tabs]).find(r => r.key === 'performance')?.subs?.map(r => r.label)
    expect(perf('mkt.perf_overview.view', 'mkt.perf_ads.view', 'mkt.perf_products.view', 'mkt.perf_social.view')).toEqual(['Overview', 'Ads', 'Products', 'Social Media'])
    expect(perf('mkt.perf_products.view')).toEqual(['Products'])
    expect(perf()).toBeUndefined()
  })
})

describe('the punch in a word', () => {
  const card = (over: Partial<TodayCard>) => ({ line: '', chip: null, punch: null, in: null, out: null, ...over }) as TodayCard
  it('what a press does, else when they came or went; nothing on a day without one', () => {
    expect([card({ punch: 'in' }), card({ in: '09:41', punch: 'out' }), card({ in: '09:41', out: '18:02' }), card({}), null].map(punchWord)).toEqual(['Clock in', 'In 09:41', 'Out 18:02', null, null])
  })
})

describe('what lies under a page the app was opened on', () => {
  const says = (href: string) => underOf(href).map(u => `${u.href}${u.same ? ' =' : ''}`)
  it('Tasks under every page, nothing under Tasks', () => {
    expect(['/marketing', '/marketing?open=me:r1', '/marketing/projects', '/marketing?home=1', '/marketing/projects/TSK-1?x=1#c2', '/claims'].map(says))
      .toEqual([[], [], ['/marketing'], ['/marketing'], ['/marketing'], ['/marketing']])
  })
  it('and the page itself without what is open on it; what it is filtered by stays', () => {
    expect(says('/claims?open=c1')).toEqual(['/marketing', '/claims ='])
    expect(says('/marketing/tracking?days=a~b&who=mei&show=time')).toEqual(['/marketing', '/marketing/tracking?days=a~b ='.replace('~', '%7E')])
    expect(says('/marketing/product?brand=2990&model=2392')).toEqual(['/marketing', '/marketing/product ='])
    expect(says('/marketing/library?folder=x')).toEqual(['/marketing', '/marketing/library ='])
    // Builder › Product › Sold, on one product: the products lie under it.
    expect(says('/marketing/products?tab=sold&m=2026-11&co=CAR&of=p1')).toEqual(['/marketing', '/marketing/products ='])
    // A line of a company's bill, open on the month one came for.
    expect(says('/marketing/billing?m=2026-11&co=CAR&line=l1')).toEqual(['/marketing', '/marketing/billing?m=2026-11 ='])
    // The price list and the quotations stand at `tab` too: pages of their own, one Back from Tasks.
    expect([says('/marketing/products?tab=catalog'), says('/marketing/products?tab=quotes&q=1')]).toEqual([['/marketing'], ['/marketing']])
  })
})
