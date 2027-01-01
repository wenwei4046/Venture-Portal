import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { AdsFeed } from '@/lib/marketing/ads-feed'
import type { Outlet } from '@/lib/marketing/outlets'
import { SAMPLE_ADS } from '@/test/mkt-sample-performance'
import { DropHost } from '../frame/Drop'
import Ads, { type AdsProps } from './Ads'

// Performance › Ads (2026-12-27 — note 13): from ad to sale for one outlet or all of them, a step at a time; the ads as cards
// and as a table; one of them in a window. What the figures are is lib/marketing/ads-table.test.ts. "Today" is 10 December.

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))

const TODAY = '2026-12-10'
const outlet = (id: string, name: string, code: string, brand: string, days: Outlet['days']): Outlet => ({ id, name, brand: { code, name: brand }, also: [], days, unsaid: [], unspent: [], late: null })
const OUTLETS = [
  // [day, spend, of it for inquiries, inquiries, of them from ads, visits, orders, sales, orders of no amount, inquiries from Facebook and Instagram, visits from them, organic visits]
  outlet('kj', 'Kelana Jaya', 'CAR', 'Carres', [['2026-11-03', 200, 200, 20, 20, 4, 2, 4000, 0, 20, 3, 1], ['2026-12-02', 300, 270, 15, 15, 6, 3, 9000, 0, 15, 6, 0]]),
  outlet('pj', 'Petaling Jaya', '2990', '2990 Home', [['2026-12-05', 700, 700, 20, 20, 5, 2, 0, 2, 20, 2, 3]]),
  outlet('ct', 'The Conts', 'CONTS', 'The Conts', []),
]
const again = vi.fn(async (_: { posts: boolean; past: boolean }) => undefined)
const draw = async (at = '', over: Partial<AdsProps> = {}, feed: AdsFeed = SAMPLE_ADS) => {
  window.history.replaceState(null, '', `/marketing/performance/ads${at}`)
  const props: AdsProps = {
    days: { from: '2026-12-01', to: TODAY }, today: TODAY, first: '2026-07-01', span: { from: '2026-10-01', to: TODAY }, gone: null, ad: '', cols: '', onAgain: again,
    read: Promise.resolve({ at: Date.parse('2026-12-10T11:10:00Z'), missing: false }), outlets: Promise.resolve({ ok: true, outlets: OUTLETS, sellers: [], noOrders: null, readAt: null }), ads: Promise.resolve(feed), ...over,
  }
  await act(async () => { render(<DropHost><Ads {...props} /></DropHost>) })
}
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const flow = () => within(screen.getByRole('group', { name: 'From ad to sale' }))
const cards = () => [...document.querySelectorAll<HTMLElement>('[id^="ad-"]')]
const table = () => [...document.querySelectorAll<HTMLElement>('tbody tr')].map(r => [...r.querySelectorAll('td')].map(c => c.textContent))
const chip = () => screen.getByTitle('Outlet')

beforeEach(() => {
  again.mockClear()
  Object.values(router).forEach(f => f.mockReset())
  for (const kept of ['vp-mkt-ads-cols', 'vp-mkt-days']) document.cookie = `${kept}=; max-age=0; path=/`
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('from ad to sale', () => {
  it('is all of the outlets, then the one that is opened — Back leads out of it again', async () => {
    await draw()
    expect(flow().getAllByRole('button').map(b => b.textContent)).toEqual(['SpentRM 1,00011.1% of sales', 'Inquiries35RM 27.71 each', 'Visits118 from ads, 22.9%', 'Orders545.5%', 'SalesRM 9,000RM 1,800 each'])
    expect(chip()).toHaveTextContent('All outletsRM 27.71')
    await press(chip())
    const list = screen.getByRole('dialog', { name: 'Outlet' })
    // What its ads may spend a day comes from Meta, the tax in as in all of an outlet's money; one that spent nothing says so.
    expect(within(list).getAllByRole('button').map(b => b.textContent)).toEqual(['AllRM 27.71RM 135 a dayper inquiry', 'Kelana JayaRM 18.00RM 119 a day', 'Petaling JayaRM 35.00RM 16 a day', 'The Conts–RM 0 a day'])
    await press(within(list).getByRole('button', { name: /Kelana Jaya/ }))
    expect(window.location.search).toBe('?outlet=kj')
    expect(chip()).toHaveTextContent('Kelana JayaRM 18.00')
    expect(flow().getAllByRole('button')[0]).toHaveTextContent('RM 300')
    await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 30)) })
    expect(chip()).toHaveTextContent('All outlets')
  })
  it('draws the step that is pressed, how much and what it cost', async () => {
    await draw('?outlet=kj')
    expect(screen.getByRole('img', { name: /^Inquiries a day: .*2 Dec 15,/ })).toBeInTheDocument()
    await press(flow().getByRole('button', { name: /^Orders/ }))
    expect(screen.getByRole('img', { name: /^Orders a day/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Closing rate: .*2 Dec 50.0%,/ })).toBeInTheDocument()
  })
  it('sets the outlets side by side, a press opening one; every number of it beside the days before', async () => {
    await draw()
    expect(table().slice(0, 2)).toEqual([['Petaling Jaya', 'RM 700', 'RM 35.00', 'RM 140', 'RM 350', '–', '–'], ['Kelana Jaya', 'RM 300', 'RM 18.00', 'RM 50', 'RM 100', '3.3%', 'RM 9,000']])
    await press(screen.getAllByRole('row').find(r => r.textContent?.startsWith('Kelana Jaya')) as HTMLElement)
    expect(window.location.search).toBe('?outlet=kj')
    const cost = within(screen.getByRole('region', { name: 'Cost' }))
    expect(cost.getByText('Per inquiry').closest('p')).toHaveTextContent('Per inquiryRM 18.00↑ 80%')
    expect(cost.getByText('1 – 10 Nov')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'Closing rate' }).closest('tr')).toHaveTextContent('Closing rate50.0%50.0%–')
  })
  it('says where one outlet’s money went, by the sort in the ads’ names or by what they are', async () => {
    await draw('?outlet=kj')
    const split = within(screen.getByRole('region', { name: 'Where the money goes' }))
    expect(split.getByText('Promotion').closest('p')).toHaveTextContent('Promotion44%23%RM 21.60')
    await press(split.getByTitle('Split by'))
    await press(screen.getByRole('option', { name: 'By format' }))
    expect(split.getAllByText(/^(Photo|Video|Carousel)$/).map(x => x.textContent)).toEqual(['Photo', 'Video', 'Carousel'])
  })
  it('says what cannot be known, and why the figures are not here', async () => {
    await draw('', { days: { from: TODAY, to: TODAY } })
    expect(flow().getAllByRole('button').map(b => b.textContent)).toEqual(['SpentRM 0–', 'Inquiries0–', 'Visits0–', 'Orders0–', 'SalesRM 0–'])
    expect(screen.getByText('No ad figures for 10 Dec yet')).toBeInTheDocument()
    cleanup()
    await draw('', { outlets: Promise.resolve({ ok: false, reason: 'The report’s branches are not open to your account.' }) })
    expect(screen.getByText('The report’s branches are not open to your account.')).toBeInTheDocument()
  })
  it('an outlet’s ads may spend nobody knows what, when one of their budgets is not by the day', async () => {
    await draw('', {}, { ...SAMPLE_ADS, sets: { ...SAMPLE_ADS.sets, s1: { ...SAMPLE_ADS.sets.s1, budget: null } } })
    await press(chip())
    const [all, kj, pj] = within(screen.getByRole('dialog', { name: 'Outlet' })).getAllByRole('button')
    expect([all, kj, pj].map(b => b.textContent)).toEqual(['AllRM 27.71–per inquiry', 'Kelana JayaRM 18.00–', 'Petaling JayaRM 35.00RM 16 a day'])
    expect(within(kj).getByTitle('Sofa: its budget is for the whole run, not by the day')).toBeInTheDocument()
  })
  it('says what was not read: an outlet’s inquiries, 2990’s orders, the days an address asked for', async () => {
    const outlets = OUTLETS.map(o => (o.id === 'pj' ? { ...o, unsaid: [{ from: '2026-12-05', to: '2026-12-05' }] } : o))
    await draw('', { gone: '1 – 31 May', outlets: Promise.resolve({ ok: true, outlets, sellers: [], noOrders: '2990’s orders could not be read. Try again in a moment.', readAt: null }) })
    for (const name of ['1 – 31 May is no longer read', 'Inquiries of 5 Dec are missing', '2990’s orders are missing']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    // Kelana Jaya's RM 270 over its 15, not all of the money over them.
    expect(chip()).toHaveTextContent('RM 18.00')
    // The visits are all there; their rate is of the others alone, and says so where it stands.
    expect(flow().getAllByRole('button').slice(1, 3).map(b => b.textContent)).toEqual(['Inquiries15without 5 Dec', 'Visits118 from ads, 40.0%, without 5 Dec'])
    expect(flow().getAllByRole('button')[2].title).toBe('6 visits from ads ÷ 15 inquiries from ads\nwithout 5 Dec')
  })
  it('has Meta asked again, for the ads and the outlets’ spend', async () => {
    await draw()
    await press(screen.getByRole('button', { name: 'Read at 7:10 pm. Read the numbers again' }))
    expect(again).toHaveBeenCalledExactlyOnceWith({ posts: false, past: false })
  })
  it('says which orders are without their amount, when it is pressed', async () => {
    await draw()
    const ask = screen.getByRole('button', { name: '2 orders without an amount' })
    await press(ask)
    expect(screen.getByRole('status')).toHaveTextContent('Petaling Jaya 2: sales, and what is worked out from them, read too low until the amounts are in')
  })
})

describe('the ads', () => {
  it('stand under it, the most spent first; See all is every one of them, in any order', async () => {
    await draw()
    expect(screen.getByText('3 ads running')).toBeInTheDocument()
    expect(cards().map(c => c.id)).toEqual(['ad-1', 'ad-3', 'ad-4'])
    expect(cards()[0]).toHaveTextContent('Corner sofaRM 10.00per chatKJ4 chatsRM 40')
    await press(screen.getByRole('button', { name: 'See all' }))
    expect(window.location.search).toBe('?view=cards')
    await press(screen.getByTitle('Order'))
    await press(screen.getByRole('option', { name: 'Cheapest' }))
    expect(cards().map(c => c.id)).toEqual(['ad-3', 'ad-1', 'ad-4'])
  })
  it('are searched for by what they are, with what those cost together', async () => {
    await draw()
    await act(async () => { fireEvent.change(screen.getAllByLabelText('Search ads')[0], { target: { value: 'carousel' } }) })
    expect(cards().map(c => c.id)).toEqual(['ad-3'])
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
    expect(document.body).toHaveTextContent('RM 5.00 per lead6 leadsRM 30 spent')
  })
  it('open one in a window beside it: what it is, what it may spend, what an inquiry cost week by week', async () => {
    await draw('?view=cards')
    await press(cards()[0])
    const box = screen.getByRole('dialog', { name: '[产品USP] Corner sofa' })
    expect(box).toHaveTextContent('Kelana JayaCorner sofa产品 USP · Video · since 1 NovDeliveryRunningDaily budgetRM 30RM 10.00per chat4chatsRM 40spent')
    expect(cards()[0]).toHaveAttribute('aria-expanded', 'true')
    expect(within(box).getByRole('img', { name: /^Cost per chat by week: .*30 Nov – 6 Dec RM 10.00, 7 – 10 Dec not running$/ })).toBeInTheDocument()
    // Read-only: nothing in it changes the ad.
    expect(within(box).queryAllByRole('button')).toEqual([])
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(cards()[0])
  })
  it('opens the one an address asks for, once', async () => {
    await draw('?ad=3', { ad: '3' })
    expect(screen.getByRole('dialog', { name: 'Ad 3' })).toBeInTheDocument()
    expect(window.location.search).toBe('')
    cleanup()
    // One that no longer runs has no card: it opens by itself.
    await draw('?ad=2', { ad: '2' })
    expect(screen.getByRole('dialog', { name: '[Promotion] Two for one' })).toHaveTextContent('Off')
    expect(window.location.search).toBe('?view=cards')
  })
  it('says one whose days are over is completed', async () => {
    const feed = { ...SAMPLE_ADS, sets: { ...SAMPLE_ADS.sets, s1: { ...SAMPLE_ADS.sets.s1, on: false, over: true } }, ads: SAMPLE_ADS.ads.map(a => (a.set === 's1' ? { ...a, on: false } : a)) }
    await draw('?ad=1', { ad: '1' }, feed)
    expect(screen.getByRole('dialog', { name: '[产品USP] Corner sofa' })).toHaveTextContent('DeliveryCompleted')
  })
  it('comes up from below on a phone, with a way to shut it', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
    await draw('?outlet=all&view=cards')
    await press(cards()[0])
    await press(within(screen.getByRole('dialog', { name: '[产品USP] Corner sofa' })).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('an outlet whose ads did not come is not one without ads', async () => {
    const feed: AdsFeed = { ...SAMPLE_ADS, refused: ['Home PJ · figures: busy'], ads: SAMPLE_ADS.ads.filter(a => a.outlet !== 'pj'), unlisted: [{ outlet: 'pj', account: 'Home PJ' }], gaps: [{ of: 'a2', outlet: 'pj', from: '2026-12-01', to: TODAY, what: [] }] }
    await draw('?outlet=pj', {}, feed)
    expect(screen.getAllByText('Meta gave no ads').length).toBeGreaterThan(0)
    expect(screen.queryByText(/No ads|^0 ads/)).toBeNull()
    cleanup()
    await draw('?outlet=pj&view=list', {}, feed)
    expect(screen.getByText('Meta gave no ads')).toBeInTheDocument()
    expect(screen.queryByText(/Nothing matches/)).toBeNull()
  })
  // The third look at #1375 (17): the days came and the list of what runs did not, and the count said nothing of it.
  it('whose list of what runs did not come is not in the count, and is named beside it', async () => {
    const feed: AdsFeed = { ...SAMPLE_ADS, refused: ['Home PJ · ads: busy'], ads: SAMPLE_ADS.ads.map(a => (a.outlet === 'pj' ? { ...a, on: null } : a)), unlisted: [{ outlet: 'pj', account: 'Home PJ' }] }
    await draw('?outlet=all&view=cards', {}, feed)
    expect(screen.getByText(/^\d+ running, without Petaling Jaya$/)).toBeInTheDocument()
    cleanup()
    await draw('?outlet=kj&view=cards', {}, feed)
    expect(screen.queryByText(/without Petaling Jaya/)).toBeNull()
  })
  it('marks what is not whole outlet by outlet', async () => {
    const outlets = OUTLETS.map(o => (o.id === 'pj' ? { ...o, unspent: [{ from: TODAY, to: TODAY }] } : o))
    await draw('', { outlets: Promise.resolve({ ok: true, outlets, sellers: [], noOrders: null, readAt: null }) })
    const row = (name: string) => within(screen.getAllByRole('row').find(r => r.textContent?.includes(name)) as HTMLElement).getAllByRole('cell').slice(1).map(c => c.title.split('\n').at(-1)?.startsWith('without ') ?? false)
    expect([row('Petaling Jaya').slice(0, 4), row('Kelana Jaya').some(Boolean)]).toEqual([[true, true, true, true], false])
  })
  it('says what Meta did not give, in its own words', async () => {
    await draw('', {}, { ...SAMPLE_ADS, ads: [], refused: ['Carres KJ · figures: Meta did not answer in time.'] })
    expect(screen.getByText('Meta gave no ads')).toBeInTheDocument()
    await press(screen.getByRole('button', { name: 'Not everything came from Meta' }))
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('Carres KJ · figures: Meta did not answer in time.')
  })
})

describe('the table', () => {
  const names = () => [...document.querySelectorAll('[id^="row-"]')].map(x => x.textContent)
  it('opens on what runs for inquiries; a name opens what is inside it, down to the ad', async () => {
    await draw('?view=list')
    expect(names()).toEqual(['Sofa', 'Beds'])
    expect(table()[0]).toEqual(['', 'Active', 'SofaCarres KJ', 'Lead Gen', 'RM 30.00Ad set budgets', '2', '7Conversations', 'RM 14.29', 'RM 100.00', '5,000', '2.20%'])
    expect(document.querySelector('tfoot')).toHaveTextContent('Results from 2 campaignsRM 110.00Total daily13Leads + chatsRM 10.38Per lead or chatRM 135.00Total spent')
    await press(screen.getByRole('button', { name: 'Sofa' }))
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Ad sets for 1 campaign')
    expect(names()).toEqual(['Broad'])
    await press(screen.getByRole('button', { name: 'Broad' }))
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Ads for 1 ad set')
    await press(screen.getByRole('button', { name: '[产品USP] Corner sofa' }))
    expect(screen.getByRole('dialog', { name: '[产品USP] Corner sofa' })).toBeInTheDocument()
  })
  // 27 Dec 2026, the user: Meta busy — an account whose days did not come is named, and held against nothing.
  it('names an account whose days did not come, and says no rise or fall of it', async () => {
    const gaps = [{ of: 'a1', outlet: 'kj', from: '2026-12-08', to: TODAY, what: [] }]
    await draw('?view=list', {}, { ...SAMPLE_ADS, refused: ['Carres KJ · figures: Meta says it is busy — try again in a few minutes.'], gaps })
    await press(screen.getByRole('button', { name: 'Compare' }))
    expect(screen.getByRole('button', { name: 'Ads of Kelana Jaya are missing, 8 – 10 Dec' })).toBeInTheDocument()
    const [first] = table()
    expect(first[2]).toContain('without 8 – 10 Dec')
    expect(document.querySelectorAll('tbody [class*="good"], tbody [class*="bad"], tfoot [class*="good"], tfoot [class*="bad"]')).toHaveLength(0)
    expect(document.querySelector('tfoot')).toHaveTextContent('without Kelana Jaya, 8 – 10 Dec')
    cleanup()
    await draw('?view=list')
    await press(screen.getByRole('button', { name: 'Compare' }))
    expect(document.querySelectorAll('tfoot [class*="good"], tfoot [class*="bad"]').length).toBeGreaterThan(0)
  })
  it('is narrowed by its filters, each a word in the search field that comes off with one press', async () => {
    await draw('?view=list')
    const tags = () => screen.getAllByTitle('Remove').map(x => x.textContent)
    expect(tags()).toEqual(expect.arrayContaining(['Active now', 'Lead Gen']))
    await press(screen.getByRole('button', { name: 'Filters, 2 on' }))
    const box = screen.getByRole('dialog', { name: 'Filters' })
    await press(within(box).getByRole('button', { name: 'Show everything' }))
    expect(names()).toEqual(['Sofa PNG', 'Sofa', '[BA] Likes', 'Beds', 'Old'])
    // The one excluded is listed, and in no total.
    expect(document.querySelector('tfoot')).toHaveTextContent('Results from 4 campaigns1 excluded, not counted')
    await press(within(box).getByRole('button', { name: 'Video' }))
    expect(names()).toEqual(['Sofa'])
    // A press on the page closes the window, as every list.
    const tag = screen.getAllByTitle('Remove').find(x => x.textContent === 'Video') as HTMLElement
    await act(async () => { fireEvent.pointerDown(tag) })
    await press(tag)
    expect(screen.queryByRole('dialog')).toBeNull()
    await press(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.change(screen.getByLabelText('Cost per result from'), { target: { value: 'RM 50x' } })
    expect(names()).toEqual(['Sofa PNG'])
  })
  it('ticks what the levels under it are narrowed to', async () => {
    await draw('?view=list')
    await press(screen.getByRole('checkbox', { name: 'Select Beds' }))
    expect(screen.getByRole('tab', { name: 'Ads for 1 campaign' })).toBeInTheDocument()
    await press(screen.getByRole('tab', { name: 'Ads for 1 campaign' }))
    expect(names()).toEqual(['Ad 3', 'Ad 4'])
    await press(screen.getByRole('button', { name: 'Clear selection, 1 campaign' }))
    expect(names()).toEqual(['[产品USP] Corner sofa', 'Ad 3', 'Ad 4'])
    await press(screen.getByRole('checkbox', { name: 'Select all rows' }))
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(4)
  })
  it('sorts by a press on a head, once more the other way', async () => {
    await draw('?view=list')
    await press(screen.getByRole('button', { name: 'Cost per result' }))
    expect(names()).toEqual(['Sofa', 'Beds'])
    await press(screen.getByRole('button', { name: 'Cost per result' }))
    expect(names()).toEqual(['Beds', 'Sofa'])
    expect(screen.getByRole('columnheader', { name: /Cost per result/ })).toHaveAttribute('aria-sort', 'ascending')
  })
  it('cuts the days, and holds every figure against those before', async () => {
    await draw('?view=list&outlet=kj')
    await press(screen.getByRole('button', { name: 'Breakdown' }))
    await press(screen.getByRole('option', { name: 'Week' }))
    expect(table().slice(0, 3).map(r => r[2])).toEqual(['SofaCarres KJ', '7 – 10 Dec', '1 – 6 Dec'])
    await press(screen.getByRole('button', { name: 'Compare' }))
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('columnheader', { name: /^Results/ })).toHaveTextContent('Results1 – 10 Dec1 – 10 NovChange')
    expect(table()[0].slice(6, 9)).toEqual(['7Conversations', '1', '↑ 600%'])
  })
  it('keeps the columns somebody chose on this computer', async () => {
    await draw('?view=list')
    await press(screen.getByRole('button', { name: 'Columns' }))
    const box = screen.getByRole('dialog', { name: 'Columns' })
    await press(within(box).getByRole('checkbox', { name: 'CPM' }))
    await press(within(box).getByRole('checkbox', { name: 'Budget' }))
    expect(screen.queryByRole('button', { name: 'Budget' })).toBeNull()
    expect(screen.getByRole('button', { name: 'CPM' })).toBeInTheDocument()
    expect(document.cookie).toContain('vp-mkt-ads-cols=as.days.got.each.rm.shown.ctr.cpm')
    cleanup()
    await draw('?view=list', { cols: 'rm' })
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['', 'Delivery', 'Campaign', 'Amount spent'])
  })
  it('offers everything when nothing fits', async () => {
    await draw('?view=list')
    await act(async () => { fireEvent.change(screen.getAllByLabelText('Search ads')[0], { target: { value: 'zzz' } }) })
    expect(screen.getByText('Nothing matches the filter')).toBeInTheDocument()
    await press(screen.getByRole('button', { name: 'Show all' }))
    expect(names()).toHaveLength(5)
  })
})

describe('the days', () => {
  it('those already read are counted at once, and go along to the next page', async () => {
    await draw('?outlet=kj')
    await press(screen.getAllByTitle('Dates')[0])
    await press(screen.getByRole('button', { name: 'Last month' }))
    expect(flow().getAllByRole('button')[0]).toHaveTextContent('RM 200')
    expect(window.location.search).toBe('?outlet=kj&days=2026-11-01~2026-11-30')
    expect(document.cookie).toContain('vp-mkt-days=')
    expect(router.replace).not.toHaveBeenCalled()
  })
  it('those further back are read, the figures there staying until they are in', async () => {
    await draw('?outlet=kj')
    await press(screen.getAllByTitle('Dates')[0])
    await press(screen.getByRole('button', { name: 'Since 1 Jul' }))
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/marketing/performance/ads?outlet=kj&days=2026-07-01~2026-12-10', { scroll: false })
    expect(flow().getAllByRole('button')[0]).toHaveTextContent('RM 300')
  })
})
