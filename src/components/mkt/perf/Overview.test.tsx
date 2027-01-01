import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { slimFeed } from '@/lib/marketing/ads-feed'
import type { Goods } from '@/lib/marketing/goods'
import type { Outlet, Seller } from '@/lib/marketing/outlets'
import type { Social, SocialPost } from '@/lib/marketing/social'
import { SAMPLE_ADS } from '@/test/mkt-sample-performance'
import { DropHost } from '../frame/Drop'
import Overview, { type OverviewProps } from './Overview'

// Performance › Overview (2026-12-27 — note 13): the path from money to sales, one figure of it over time, the best of the
// three pages, every outlet and every salesperson. The formulas are lib/marketing/outlets.test.ts. "Today" is 10 December.

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))

const TODAY = '2026-12-10'
const CAR = { code: 'CAR', name: 'Carres' }
const HOME = { code: '2990', name: '2990 Home' }
const outlet = (id: string, name: string, brand: Outlet['brand'], days: Outlet['days'], also: string[] = []): Outlet => ({ id, name, brand, also, days, unsaid: [], unspent: [], late: null })
const OUTLETS = [
  // [day, spend, of it for inquiries, inquiries, of them from ads, visits, orders, sales, orders of no amount, inquiries from Facebook and Instagram, visits from them, organic visits]
  outlet('kj', 'Kelana Jaya', CAR, [['2026-10-15', 50, 50, 5, 5, 1, 1, 700, 0, 5, 1, 0], ['2026-11-03', 200, 200, 20, 20, 4, 2, 4000, 0, 20, 3, 1], ['2026-12-02', 300, 270, 15, 15, 6, 3, 9000, 0, 15, 5, 1]], ['The Sofa Barn']),
  outlet('pj', 'Petaling Jaya', HOME, [['2026-12-05', 700, 700, 20, 20, 4, 2, 0, 2, 20, 2, 1]]),
]
const SELLERS: Seller[] = [
  { outlet: 'kj', name: '', days: [['2026-12-02', 2, 1, 2000]] },
  { outlet: 'kj', name: 'Ana Lim', days: [['2026-11-03', 4, 2, 4000], ['2026-12-02', 4, 2, 7000]] },
]
const OWN: Goods = {
  own: true, first: '2026-11-20', staff: false, missing: 0, products: [{ kind: 'Sofa', name: 'Kittu' }, { kind: 'Mattress', name: 'Nimbo' }], places: [{ name: 'Petaling Jaya', room: true }, { name: 'Harbour Hall', room: false }],
  orders: [
    { d: '2026-12-05', at: 0, rm: 0, st: 'Johor', items: [{ p: 0, u: 1, rm: 0, lay: '2A + L' }], mods: [['2A', 2, 1], ['L', 1, 1]] },
    { d: '2026-12-05', at: 1, rm: 0, st: 'Johor', items: [{ p: 0, u: 2, rm: 0 }, { p: 1, u: 1, rm: 0 }] },
  ],
}
const CARRES: Goods = {
  own: false, first: '2026-11-03', staff: false, missing: 0, products: [{ kind: 'Bed frame', name: 'Bed frame' }, { kind: 'Mattress', name: 'A1201F' }], places: [{ name: 'Kelana Jaya', room: true }],
  orders: [{ d: '2026-12-02', at: 0, rm: 3000, items: [{ p: 0, u: 1, rm: 0 }, { p: 1, u: 1, rm: 0 }] }, { d: '2026-12-02', at: 0, rm: 6000, items: [{ p: 0, u: 1, rm: 0 }] }],
}
const post = (id: string, over: Partial<SocialPost> = {}): SocialPost => ({ id, day: '2026-12-04', title: `Post ${id}`, kind: 'photo', brand: CAR, photo: null, track: null, code: null, link: null, on: {}, ...over })
const on = (views: number | null, likes: number | null) => ({ id: 'x', page: '', url: '', views, reach: null, likes, comments: 0, shares: 0, saves: 0 })
const SOCIAL: Social = { from: '2026-11-01', crowds: [], refused: [], gaps: [], asked: [], tasksMissing: false, readAt: null, posts: [post('a', { on: { facebook: on(100, 5) } }), post('b', { brand: HOME, kind: 'reel', on: { facebook: on(300, 10), instagram: on(600, 25) } }), post('old', { day: '2026-11-04', on: { facebook: on(9000, 1) } })] }

const again = vi.fn(async (_: { posts: boolean; past: boolean }) => undefined)
const READ = { ok: true as const, outlets: OUTLETS, sellers: SELLERS, noOrders: null as string | null, readAt: null, goods: { own: OWN as Goods | null, carres: CARRES as Goods | null } }
const draw = async (over: Partial<OverviewProps> = {}, at = '') => {
  window.history.replaceState(null, '', `/marketing/performance${at}`)
  const props: OverviewProps = {
    days: { from: '2026-12-01', to: TODAY }, today: TODAY, first: '2026-07-01', span: { from: '2026-10-01', to: TODAY }, gone: null, near: '2026-11-01', onAgain: again,
    read: Promise.resolve({ at: Date.parse('2026-12-10T11:10:00Z'), missing: false }), outlets: Promise.resolve(READ), ads: Promise.resolve(slimFeed(SAMPLE_ADS)), social: Promise.resolve(SOCIAL), products: true, ...over,
  }
  await act(async () => { render(<DropHost><Overview {...props} /></DropHost>) })
}
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el, { detail: 1 }) }) }
const tiles = () => within(screen.getByRole('group', { name: 'What to look at' })).getAllByRole('button')
const brand = async (name: string) => {
  await press(screen.getByTitle('Brand'))
  await press(within(screen.getByRole('listbox')).getByRole('option', { name: new RegExp(name) }))
}
const rows = () => screen.getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell').map(c => c.textContent))

beforeEach(() => {
  again.mockClear()
  Object.values(router).forEach(f => f.mockReset())
  document.cookie = 'vp-mkt-days=; max-age=0; path=/'
})
afterEach(cleanup)

describe('the path from money to sales', () => {
  it('is said for every outlet together, each figure with how it was worked out', async () => {
    await draw()
    expect(tiles().map(t => [...t.querySelectorAll('span > span:first-child, b')].map(x => x.textContent).join(' '))).toEqual([
      'Sales RM 9,000', 'AOV RM 1,800', 'Ad spend RM 1,000', 'ROAS 9.0×', 'Inquiries 35', 'CPL RM 27.71', 'Visits 10', 'Visit rate 20.0%', 'Orders 5', 'Conversion 50.0%',
    ])
    expect(tiles()[5].title).toBe('What one of the 35 inquiries cost, SST included\n1 – 10 Nov: RM 10.00')
    // The owner, 2027-01-01: everybody who came stays the sum; beside it where they came from, and the rate is the ads' alone.
    expect(tiles()[6].querySelector('small')).toHaveTextContent('Ads 7 Organic 2 Other 1')
    expect(tiles()[7].title).toBe('7 visits from ads ÷ 35 inquiries from ads\n1 – 10 Nov: 15.0%')
    expect(tiles().filter(t => t.querySelector('small'))).toHaveLength(1)
    const costs = within(screen.getByRole('group', { name: 'What it costs' })).getAllByRole('button')
    expect(costs.map(c => c.querySelector('b')?.textContent)).toEqual(['RM 100', 'RM 200', '11.1%', 'RM 100'])
  })
  it('is held against the same days of the month before: better or worse, and neither for the money spent', async () => {
    await draw()
    const moved = (i: number) => tiles()[i].querySelector('span > span + span')
    expect([moved(0)?.textContent, moved(5)?.textContent, moved(9)?.textContent]).toEqual(['up 125%', 'up 177%', undefined])
    expect(moved(0)?.className).not.toBe(moved(5)?.className)
    expect(moved(2)?.className).not.toBe(moved(0)?.className)
  })
  it('draws the figure that is pressed over time', async () => {
    await draw()
    expect(screen.getByRole('img', { name: /^Sales by day: .*2 Dec RM 9,000,/ })).toBeInTheDocument()
    await press(screen.getByRole('button', { name: /^CPL/ }))
    expect(screen.getByRole('img', { name: /^CPL by day: .*1 Dec not known, 2 Dec RM 18\.00,/ })).toBeInTheDocument()
    await press(screen.getByRole('button', { name: /^Ad cost, of sales/ }))
    expect(screen.getByRole('region', { name: 'Ad cost by day' })).toBeInTheDocument()
  })
  it('is one brand’s when that is asked, on every part of the page', async () => {
    await draw()
    await brand('2990 Home')
    expect(tiles()[2]).toHaveTextContent('RM 700')
    expect(rows()).toHaveLength(1)
    expect(within(screen.getByRole('region', { name: 'Ads' })).getByText('Too few inquiries to compare')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Products' })).queryByText('A1201F')).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Social Media' })).queryByText('Post a')).toBeNull()
  })
})

describe('what is not known', () => {
  it('is a dash with its reason, never nought: orders of no amount', async () => {
    await draw()
    const ask = screen.getByRole('button', { name: /2 orders without an amount/ })
    expect(ask).toHaveAttribute('aria-expanded', 'false')
    await press(ask)
    expect(screen.getByRole('status')).toHaveTextContent('Petaling Jaya 2: sales, and what is worked out from them, read too low until the amounts are in')
    await brand('2990 Home')
    expect(tiles()[0]).toHaveTextContent('–')
    expect(tiles()[0].title).toContain('Not known for these days')
  })
  it('says so when today’s ad figures are not in yet', async () => {
    await draw({ days: { from: TODAY, to: TODAY } })
    expect(screen.getByText('No ad figures for 10 Dec yet')).toBeInTheDocument()
    expect(tiles()[5].title).toBe('No inquiry from an ad in these days')
  })
  it('says why where nothing could be read', async () => {
    await draw({ outlets: Promise.resolve({ ok: false as const, reason: 'Your account opens no outlet of the report.' }), ads: Promise.resolve({ ...slimFeed(SAMPLE_ADS), ads: [], refused: ['Carres KJ: the token is over'] }), social: Promise.resolve({ ...SOCIAL, posts: [], refused: ['Carres: no'] }) })
    expect(screen.getAllByText('Your account opens no outlet of the report.').length).toBeGreaterThan(0)
    expect(screen.getByText('Meta gave no ads').title).toBe('Carres KJ: the token is over')
    expect(screen.getByText('Meta gave no posts').title).toBe('Carres: no')
  })
  it('says what Meta left out of the ads and the posts, though some of each came', async () => {
    await draw({ ads: Promise.resolve({ ...slimFeed(SAMPLE_ADS), refused: ['Home PJ · figures: no'] }), social: Promise.resolve({ ...SOCIAL, refused: ['Carres · comments: no'] }) })
    await press(screen.getByRole('button', { name: 'Not everything came from Meta' }))
    expect(screen.getByRole('status')).toHaveTextContent('Home PJ · figures: no Carres · comments: no')
    cleanup()
    await draw()
    expect(screen.queryByRole('button', { name: 'Not everything came from Meta' })).toBeNull()
  })
  it('says which days nobody counted the inquiries of, and works no rate out of their money', async () => {
    const outlets = OUTLETS.map(o => (o.id === 'pj' ? { ...o, unsaid: [{ from: '2026-12-01', to: '2026-12-06' }] } : o))
    await draw({ outlets: Promise.resolve({ ...READ, outlets }) })
    await press(screen.getByRole('button', { name: 'Inquiries of 1 – 6 Dec are missing' }))
    expect(screen.getByRole('status')).toHaveTextContent('Petaling Jaya 1 – 6 Dec: Meta gave no figures.')
    // RM 270 over Kelana Jaya's 15; RM 700 of money nobody's inquiries stand against would have said RM 64.67.
    expect([tiles()[2], tiles()[4], tiles()[5]].map(t => t.querySelector('b')?.textContent)).toEqual(['RM 1,000', '15', 'RM 18.00'])
    // …and they are not held against the days before, which are whole: beside the sum stand the days it is without.
    for (const i of [4, 5, 7]) expect(tiles()[i].querySelector('span > span + span')).toHaveTextContent('without 1 – 6 Dec')
    await brand('2990 Home')
    expect([tiles()[4], tiles()[5]].map(t => [t.querySelector('b')?.textContent, t.title.split('\n')[0]])).toEqual([['–', 'Meta did not say how many asked in these days'], ['–', 'Meta did not say how many asked in these days']])
    await brand('Carres')
    expect(screen.queryByRole('button', { name: /Inquiries of/ })).toBeNull()
  })
  // 27 Dec 2026, the user: Meta busy — what did not come is named beside the sum, and no rise or fall is said.
  it('says which days nobody has the ad spend of, beside every figure that stands on it', async () => {
    const outlets = OUTLETS.map(o => (o.id === 'pj' ? { ...o, unspent: [{ from: TODAY, to: TODAY }] } : o))
    await draw({ outlets: Promise.resolve({ ...READ, outlets }) })
    expect(screen.getByRole('button', { name: 'No ad figures for 10 Dec' }).title).toBe('Petaling Jaya: 10 Dec\nMeta did not answer')
    const beside = () => tiles().map(t => t.querySelector('span > span + span')?.textContent ?? '')
    expect([beside()[2], beside()[3], beside()[5]]).toEqual(['without 10 Dec', 'without 10 Dec', 'without 10 Dec'])
    expect([beside()[0], beside()[4]].every(x => /%$/.test(x))).toBe(true)
    // Carres' are whole.
    await brand('Carres')
    expect(beside()[2]).toMatch(/up 50%/)
    expect(screen.queryByRole('button', { name: /No ad figures/ })).toBeNull()
  })
  it('says of which hour the ad figures are, where Meta did not say them just now', async () => {
    const outlets = OUTLETS.map(o => (o.id === 'kj' ? { ...o, late: Date.parse('2026-12-10T08:50:00Z') } : o))
    await draw({ outlets: Promise.resolve({ ...READ, outlets }) })
    expect(screen.getByRole('button', { name: 'Ad figures as of 4:50 pm' }).title).toBe('Kelana Jaya: 4:50 pm\nMeta did not answer just now')
    expect(tiles()[2].querySelector('span > span + span')).toHaveTextContent('up 400%')
  })
  it('names a platform and an outlet whose posts and ads did not come, on their cards too', async () => {
    const DEC = { from: '2026-12-01', to: TODAY }
    const gaps = [CAR, HOME].map(brand => ({ net: 'instagram' as const, brand, of: brand.name, ...DEC, what: [] }))
    const social: Social = { ...SOCIAL, refused: ['@carres: busy'], gaps, crowds: gaps.map(g => ({ net: g.net, brand: g.brand, n: 1 })), posts: SOCIAL.posts.map(p => ({ ...p, on: p.on.facebook ? { facebook: p.on.facebook } : {} })) }
    await draw({ social: Promise.resolve(social), ads: Promise.resolve({ ...slimFeed(SAMPLE_ADS), refused: ['Home PJ · figures: busy'], gaps: [{ of: 'a2', outlet: 'pj', ...DEC, what: [] }] }) })
    expect(screen.getByRole('button', { name: 'Instagram is missing' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ads of Petaling Jaya are missing' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Social Media' })).getByText('without Instagram')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ads' })).getByText('without Petaling Jaya')).toBeInTheDocument()
  })
  const lost = (of: Outlet['brand'][], outlets: string[]) => {
    const DEC = { from: '2026-12-01', to: TODAY }
    const base = slimFeed(SAMPLE_ADS)
    return {
      social: Promise.resolve({ ...SOCIAL, refused: ['busy'], crowds: [CAR, HOME].flatMap(b => (['facebook', 'instagram'] as const).map(net => ({ net, brand: b, n: 1 }))), posts: SOCIAL.posts.filter(p => !of.includes(p.brand)),
        gaps: of.flatMap(b => (['facebook', 'instagram'] as const).map(net => ({ net, brand: b, of: b.name + net, ...DEC, what: [] }))) }),
      ads: Promise.resolve({ ...base, refused: ['busy'], ads: base.ads.map(a => (a.id === '1' ? { ...a, outlet: 'pj' } : a)).filter(a => !outlets.includes(a.outlet)), unlisted: outlets.map(outlet => ({ outlet, account: outlet })), gaps: outlets.map(outlet => ({ of: outlet, outlet, ...DEC, what: [] })) }),
    }
  }
  const lines = (name: string) => [...screen.getByRole('region', { name }).querySelectorAll('p')].map(x => x.textContent)
  it('never says none of a brand whose posts and ads did not come: a dash, and whose they are', async () => {
    await draw(lost([CAR], ['kj']))
    await brand('Carres')
    expect(lines('Social Media')).toEqual(['–views', '–engagement', '–posts', 'without Facebook and Instagram', 'Meta gave no posts'])
    expect(lines('Ads')).toEqual(['–ads running', 'without Kelana Jaya', 'Meta gave no ads'])
    // All brands together: what runs is what the others said, and it says so.
    await brand('All brands')
    expect(lines('Social Media').slice(2, 4)).toEqual(['1post', 'without Carres on Facebook and Carres on Instagram'])
    expect(lines('Ads')[0]).toBe('1ad running, without Kelana Jaya')
  })
  it('nor of everybody, on a first day with nothing kept', async () => {
    await draw(lost([CAR, HOME], Object.keys(SAMPLE_ADS.outlets)))
    expect(lines('Social Media')).toEqual(['–views', '–engagement', '–posts', 'without Facebook and Instagram', 'Meta gave no posts'])
    expect([lines('Ads')[0], lines('Ads')[1].startsWith('without '), lines('Ads').at(-1)]).toEqual(['–ads running', true, 'Meta gave no ads'])
  })
  it('marks what is not whole outlet by outlet, and in their sum', async () => {
    const outlets = OUTLETS.map(o => (o.id === 'pj' ? { ...o, unspent: [{ from: TODAY, to: TODAY }], unsaid: [{ from: '2026-12-08', to: '2026-12-08' }] } : o))
    await draw({ outlets: Promise.resolve({ ...READ, outlets }) })
    const row = (name: string) => within(screen.getAllByRole('row').find(r => r.querySelector('td b')?.textContent === name) as HTMLElement).getAllByRole('cell').slice(1)
    const marked = (name: string) => row(name).flatMap(c => { const t = c.title.split('\n').at(-1)!; return t.startsWith('without ') ? [`${c.dataset.name}: ${t}`] : [] })
    const less = ['Ad spend: without 10 Dec', 'ROAS: without 10 Dec', 'Inquiries: without 8 Dec', 'CPL: without 8 – 10 Dec', 'Visit rate: without 8 Dec']
    expect(marked('Petaling Jaya')).toEqual(less.filter(x => !x.startsWith('ROAS')))
    expect(marked('All')).toEqual(less)
    expect(marked('Kelana Jaya')).toEqual([])
    expect([row('All')[2], row('Kelana Jaya')[2]].map(c => c.querySelector('span')?.className ?? '')).toEqual([expect.stringMatching(/pfLess/), ''])
  })
  it('says that 2990’s orders were not read, there and on its products', async () => {
    const why = '2990’s orders could not be read. Try again in a moment.'
    await draw({ outlets: Promise.resolve({ ...READ, noOrders: why, goods: { own: null, carres: CARRES } }) })
    await press(screen.getByRole('button', { name: '2990’s orders are missing' }))
    expect(screen.getByRole('status')).toHaveTextContent(`${why} Petaling Jaya: the sales are the visit log’s`)
    const box = within(screen.getByRole('region', { name: 'Products' }))
    expect(box.getByText(why)).toBeInTheDocument()
    expect(box.getByText('A1201F')).toBeInTheDocument()
    await brand('Carres')
    expect(within(screen.getByRole('region', { name: 'Products' })).queryByText(why)).toBeNull()
  })
  it('says that the days an address asked for are no longer read, until others are chosen', async () => {
    await draw({ gone: '1 – 31 May' })
    await press(screen.getByRole('button', { name: '1 – 31 May is no longer read' }))
    expect(screen.getByRole('status')).toHaveTextContent('This page goes back to 1 Jul')
    await press(screen.getByTitle('Dates'))
    await press(screen.getByRole('button', { name: 'Last month' }))
    expect(screen.queryByRole('button', { name: /no longer read/ })).toBeNull()
  })
})

describe('the best of the three pages', () => {
  it('leads there with the same days, and to the very thing', async () => {
    await draw()
    const days = 'days=2026-12-01~2026-12-10'
    expect(screen.getByRole('link', { name: 'Open Ads Performance' })).toHaveAttribute('href', `/marketing/performance/ads?${days}`)
    expect(screen.getByRole('link', { name: 'Open Products Performance' })).toHaveAttribute('href', `/marketing/performance/products?${days}`)
    expect(screen.getByRole('link', { name: 'Open Social Media Performance' })).toHaveAttribute('href', `/marketing/performance/social?${days}`)
    const top = within(screen.getByRole('region', { name: 'Social Media' })).getAllByRole('link')
    expect(top.slice(1).map(l => [l.title, l.getAttribute('href')])).toEqual([['Post b', `/marketing/performance/social?${days}&post=b`], ['Post a', `/marketing/performance/social?${days}&post=a`]])
  })
  // 27 Dec 2026: each page of Performance has a box of its own in People › Permissions.
  it('has no card of a page that is closed to the viewer, and leads to none', async () => {
    const cards = () => ['Ads', 'Products', 'Social Media'].filter(name => screen.queryByRole('region', { name }))
    await draw({ ads: null })
    expect([cards(), screen.queryAllByRole('link').filter(l => l.getAttribute('href')?.includes('/ads'))]).toEqual([['Products', 'Social Media'], []])
    // What Meta left out of the posts is still said; the ads' own is nobody's here.
    await press(screen.getByTitle('Read the numbers again'))
    expect(again).toHaveBeenLastCalledWith({ posts: true, past: false })
    cleanup()
    await draw({ social: null, products: false, outlets: Promise.resolve({ ...READ, goods: null }) })
    expect(cards()).toEqual(['Ads'])
    await press(screen.getByTitle('Read the numbers again'))
    expect(again).toHaveBeenLastCalledWith({ posts: false, past: false })
    cleanup()
    await draw({ ads: null, social: null, products: false, outlets: Promise.resolve({ ...READ, goods: null }) })
    expect([cards(), screen.queryAllByRole('link')]).toEqual([[], []])
    // The Overview's own is whole.
    expect(tiles()).toHaveLength(10)
    expect(screen.getByRole('table')).toBeInTheDocument()
  })
  it('says what sold: 2990 by pieces, Carres by orders — a bed frame there is no best seller', async () => {
    await draw()
    const box = within(screen.getByRole('region', { name: 'Products' }))
    expect(box.getAllByRole('link').slice(1).map(l => l.textContent)).toEqual([
      'Best sellerKittu3 sold', 'Best component2A2 pieces', 'Top buyersJohor2 orders', 'Best sellerA1201F1 order', 'Best componentFirm100% of mattresses', 'Top buyersNot recordedNo race or age',
    ])
    expect(box.getByRole('link', { name: /Best componentFirm|Firm/ })).toHaveAttribute('href', '/marketing/performance/products?days=2026-12-01~2026-12-10&brand=carres&tab=parts')
  })
  it('says from which day its ads and its posts are, where they go less far back than the days', async () => {
    await draw({ days: { from: '2026-10-01', to: TODAY }, first: '2026-01-01', span: { from: '2026-07-01', to: TODAY }, near: null })
    expect(within(screen.getByRole('region', { name: 'Social Media' })).getByText('Most viewed since 1 Nov')).toBeInTheDocument()
    cleanup()
    await draw({ days: { from: '2026-10-01', to: '2026-10-31' }, first: '2026-01-01', span: { from: '2026-07-01', to: TODAY }, near: null })
    expect(within(screen.getByRole('region', { name: 'Social Media' })).getByText('Posts are read from 1 Nov on')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ads' })).getByText('Ads are read from 1 Nov on')).toBeInTheDocument()
    cleanup()
    await draw()
    expect(within(screen.getByRole('region', { name: 'Social Media' })).getByText('Most viewed')).toBeInTheDocument()
  })
  it('counts the posts of these days alone', async () => {
    await draw()
    expect(screen.getByRole('region', { name: 'Social Media' })).toHaveTextContent('1,000views')
    expect(screen.getByRole('region', { name: 'Social Media' })).toHaveTextContent('4.0%engagement')
  })
})

describe('outlet by outlet, person by person', () => {
  it('the most sold first, all of them under it', async () => {
    await draw()
    expect(rows().map(r => [r[0], r[1], r[3], r[9]])).toEqual([['Kelana Jayawith The Sofa Barn', 'RM 9,000', 'RM 300', '3'], ['Petaling Jaya', '–', 'RM 700', '2'], ['All', 'RM 9,000', 'RM 1,000', '5']])
  })
  it('opens a showroom of several brands into each, and closes it again', async () => {
    const kj = OUTLETS[0]
    const parts = [outlet('kj|barn', 'The Sofa Barn', { code: 'barn', name: 'The Sofa Barn' }, [['2026-12-02', 100, 70, 5, 5, 2, 1, 2500, 0, 5, 1, 1]]), outlet('kj|CAR', 'Carres', CAR, [['2026-12-02', 200, 200, 10, 10, 4, 2, 6500, 0, 10, 4, 0]])]
    await draw({ outlets: Promise.resolve({ ...READ, outlets: [{ ...kj, parts }, OUTLETS[1]] }) })
    const open = screen.getByRole('button', { name: 'Kelana Jaya, by brand' })
    expect(rows()).toHaveLength(3)
    await press(open)
    expect(rows().map(r => [r[0], r[1], r[9]])).toEqual([['Kelana Jayawith The Sofa Barn', 'RM 9,000', '3'], ['Carres', 'RM 6,500', '2'], ['The Sofa Barn', 'RM 2,500', '1'], ['Petaling Jaya', '–', '2'], ['All', 'RM 9,000', '5']])
    await press(open)
    expect(rows()).toHaveLength(3)
  })
  it('the salespeople of the visit log, whoever it does not name last', async () => {
    await draw()
    await press(screen.getByRole('button', { name: 'Salespeople' }))
    expect(rows().map(r => [r[0], r[2], r[6]])).toEqual([['Ana Lim', 'RM 7,000', '50.0%'], ['Not named', 'RM 2,000', '50.0%']])
  })
})

describe('the days', () => {
  it('those already read are counted at once; those further back are read, the figures there staying', async () => {
    await draw()
    await press(screen.getByTitle('Dates'))
    await press(screen.getByRole('button', { name: 'Last month' }))
    expect(tiles()[2]).toHaveTextContent('RM 200')
    expect(window.location.search).toBe('?days=2026-11-01~2026-11-30')
    expect(router.replace).not.toHaveBeenCalled()
    await press(screen.getByTitle('Dates'))
    await press(screen.getByRole('button', { name: 'Since 1 Jul' }))
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/marketing/performance?days=2026-07-01~2026-12-10', { scroll: false })
    expect(tiles()[2]).toHaveTextContent('RM 200')
  })
  it('those chosen on the page before stand here too, unless the address says others', async () => {
    document.cookie = `vp-mkt-days=${encodeURIComponent('2026-12-10|2026-11-01~2026-11-30')}; path=/`
    await draw()
    expect(tiles()[2]).toHaveTextContent('RM 200')
    cleanup()
    await draw({}, '?days=2026-12-01~2026-12-10')
    expect(tiles()[2]).toHaveTextContent('RM 1,000')
  })
  it('are read again when that is asked: Meta anew, not only the page', async () => {
    await draw()
    await press(screen.getByRole('button', { name: 'Read at 7:10 pm. Read the numbers again' }))
    expect(again).toHaveBeenCalledExactlyOnceWith({ posts: true, past: false })
    // What is over is asked for too, when something was not given or when it is what is looked at.
    cleanup()
    await draw({ read: Promise.resolve({ at: Date.parse('2026-12-09T11:10:00Z'), missing: true }) })
    await press(screen.getByRole('button', { name: 'Read on 9 Dec. Read the numbers again' }))
    expect(again).toHaveBeenLastCalledWith({ posts: true, past: true })
    cleanup()
    await draw({ days: { from: '2026-11-01', to: '2026-11-30' } })
    await press(screen.getByRole('button', { name: /Read the numbers again/ }))
    expect(again).toHaveBeenLastCalledWith({ posts: true, past: true })
  })
  it('its ads and posts were not read for are read, though the outlets’ were', async () => {
    await draw({ near: '2026-12-01' })
    await press(screen.getByTitle('Dates'))
    await press(screen.getByRole('button', { name: 'Last 7 days' }))
    expect(router.replace).not.toHaveBeenCalled()
    await press(screen.getByTitle('Dates'))
    await press(screen.getByRole('button', { name: 'Last month' }))
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/marketing/performance?days=2026-11-01~2026-11-30', { scroll: false })
  })
})
