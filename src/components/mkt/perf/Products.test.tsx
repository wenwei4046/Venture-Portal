import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Goods, GoodsOrder } from '@/lib/marketing/goods'
import { WithLink } from '@/test/next-link'
import { DropHost } from '../frame/Drop'
import Products, { type ProductsProps } from './Products'

// Performance › Products (2026-12-27 — note 13): which brand, then what sells, what it is made of, who buys it and what it
// brings in. That its figures are the Sales & Marketing Report's own is lib/marketing/goods.test.ts. "Today" is 10 December.

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))

const TODAY = '2026-12-10'
const order = (d: string, items: GoodsOrder['items'], over: Partial<GoodsOrder> = {}): GoodsOrder => ({ d, at: 0, rm: items.reduce((t, x) => t + x.rm, 0), items, ...over })
const OWN: Goods = {
  own: true, first: '2026-10-05', staff: true, missing: 0,
  products: [{ kind: 'Sofa', name: 'Kittu', photo: 'https://pos.example/kittu.jpg', page: 'KITTU' }, { kind: 'Mattress', name: 'Nimbo' }, { kind: 'Bed frame', name: 'Pillar' }],
  places: [{ name: 'Petaling Jaya', room: true }, { name: 'Harbour Hall', room: false }],
  orders: [
    order('2026-10-05', [{ p: 1, u: 1, rm: 1000, size: '6FT', sizes: [['6FT', 1]] }], { st: 'Perak', by: 'Ben' }),
    order('2026-11-03', [{ p: 0, u: 1, rm: 3000, lay: '2A + L', fabs: ['AA-01 Sand'], seats: ['28'] }], { st: 'Johor', by: 'Ana', mods: [['2A', 1, 1], ['L', 1, 0]] }),
    order('2026-12-02', [{ p: 0, u: 2, rm: 6000, lay: '2A + L', fabs: ['AA-01 Sand'], seats: ['28'] }, { p: 2, u: 1, rm: 900 }], { st: 'Johor', by: 'Ana', mods: [['2A', 2, 1], ['L', 2, 0]], ups: ['Latex Seat'], fees: [['Delivery', 250]] }),
    order('2026-12-05', [{ p: 1, u: 4, rm: 9000, size: '5FT', sizes: [['5FT', 4]] }], { at: 1, st: 'Selangor', by: 'Ben' }),
  ],
}
const CARRES: Goods = {
  own: false, first: '2026-11-01', staff: true, missing: 0, products: [{ kind: 'Bed frame', name: 'Bed frame' }, { kind: 'Mattress', name: 'A1201F' }, { kind: 'Mattress', name: 'A1001S' }], places: [{ name: 'Kelana Jaya', room: true }],
  orders: [
    order('2026-11-04', [{ p: 1, u: 1, rm: 0 }], { rm: 2000, src: 'Facebook', by: 'Cara' }), order('2026-12-01', [{ p: 1, u: 1, rm: 0 }, { p: 0, u: 1, rm: 0 }], { rm: 3000, src: 'Facebook', by: 'Cara' }),
    order('2026-12-03', [{ p: 2, u: 1, rm: 0 }, { p: 0, u: 1, rm: 0 }], { rm: 4000, src: 'Xiaohongshu', by: 'Cara' }),
  ],
}
const BOTH = { ok: true as const, own: OWN as Goods | null, noOrders: null as string | null, carres: CARRES as Goods | null, readAt: 0 }
const again = vi.fn(async () => undefined)
const draw = async (at = '', goods: Awaited<ProductsProps['goods']> = BOTH) => {
  window.history.replaceState(null, '', `/marketing/performance/products${at}`)
  await act(async () => { render(<DropHost><Products goods={Promise.resolve(goods)} today={TODAY} read={Promise.resolve({ at: Date.parse('2026-12-10T11:10:00Z'), missing: false })} onAgain={again} /></DropHost>) })
}
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el, { detail: 1 }) }) }
const tiles = () => within(screen.getByRole('group', { name: 'What to look at' })).getAllByRole('button')
const open = (label: string) => press(within(screen.getByRole('group', { name: 'What to look at' })).getByRole('button', { name: new RegExp(label) }))
const rows = () => screen.getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell').map(c => c.textContent))
const box = (name: string) => within(screen.getByRole('region', { name }))
const lines = (name: string) => [...screen.getByRole('region', { name }).querySelectorAll('p')].map(p => p.textContent)
const place = async (name: string) => {
  await press(screen.getByTitle('Where it was sold'))
  await press(within(screen.getByRole('listbox')).getByRole('option', { name: new RegExp(name) }))
}
const back = async () => { await act(async () => { window.history.back(); await new Promise(r => setTimeout(r, 30)) }) }

beforeEach(() => { document.cookie = 'vp-mkt-days=; max-age=0; path=/' })
afterEach(cleanup)

describe('when it was read', () => {
  it('stands in the bar; pressed, the rows are asked for again — the page stays', async () => {
    await draw('?brand=2990')
    const button = screen.getByRole('button', { name: 'Read at 7:10 pm. Read the numbers again' })
    await press(button)
    expect(again).toHaveBeenCalledOnce()
    expect(tiles()).toHaveLength(4)
  })
  // His point 10, 27 Dec 2026: while the database did not answer, no link moved.
  it('holds no link back while it waits', async () => {
    window.history.replaceState(null, '', '/marketing/performance/products?brand=2990')
    const slow = () => new Promise<void>(() => undefined)
    await act(async () => { render(<WithLink to="/marketing/performance"><DropHost><Products goods={Promise.resolve(BOTH)} today={TODAY} read={Promise.resolve({ at: 0, missing: false })} onAgain={slow} /></DropHost></WithLink>) })
    await press(screen.getByTitle('Read the numbers again'))
    await press(screen.getByRole('button', { name: 'Another page' }))
    expect(screen.getByLabelText('Address')).toHaveTextContent('/marketing/performance')
  })
})

describe('which brand', () => {
  it('is asked first, each with its orders; Back leads to the question again', async () => {
    await draw()
    expect(box('Brand').getAllByRole('button').map(b => b.textContent)).toEqual([expect.stringContaining('4 orders'), expect.stringContaining('3 orders')])
    await press(box('Brand').getAllByRole('button')[0])
    expect(window.location.search).toBe('?brand=2990')
    expect(tiles()).toHaveLength(4)
    await back()
    expect(screen.getByRole('region', { name: 'Brand' })).toBeInTheDocument()
  })
  it('keeps the days on the way in and out, and counts its orders in them', async () => {
    const foot = () => box('Brand').getAllByRole('button').map(b => b.textContent)
    await draw()
    expect(foot()).toEqual([expect.stringContaining('4 orderssince 5 Oct'), expect.stringContaining('3 orderssince 1 Nov')])
    cleanup()
    // From Overview, with its days.
    await draw('?days=2026-12-01~2026-12-10')
    expect(foot()).toEqual([expect.stringContaining('2 orders1 – 10 Dec'), expect.stringContaining('2 orders1 – 10 Dec')])
    await press(box('Brand').getAllByRole('button')[0])
    expect(window.location.search).toBe('?brand=2990&days=2026-12-01~2026-12-10')
    expect(screen.getByTitle('Dates')).toHaveTextContent('1 – 10 Dec')
    expect(rows()[0][1]).toBe('NimboMattress')
    await press(screen.getByRole('link', { name: /brands/ }))
    expect(window.location.search).toBe('?days=2026-12-01~2026-12-10')
    cleanup()
    // Those chosen on the page before, where the address says none.
    document.cookie = `vp-mkt-days=${encodeURIComponent('2026-12-10|2026-11-01~2026-11-30')}; path=/`
    await draw()
    expect(foot()).toEqual([expect.stringContaining('1 order1 – 30 Nov'), expect.stringContaining('1 order1 – 30 Nov')])
  })
  it('says so when the days asked for are over before its first order', async () => {
    await draw('?brand=2990&days=2026-05-01~2026-05-31')
    await press(screen.getByRole('button', { name: '1 – 31 May is no longer read' }))
    expect(screen.getByRole('status')).toHaveTextContent('This page goes back to 5 Oct')
  })
  it('that is not open to the reader says so, and one that was not read says that', async () => {
    await draw('?brand=2990', { ...BOTH, own: null, noOrders: '2990’s orders are not open to your account.' })
    expect(screen.getByText('2990’s orders are not open to your account.')).toBeInTheDocument()
    cleanup()
    await draw('?brand=2990', { ...BOTH, own: null, noOrders: '2990’s orders could not be read. Try again in a moment.' })
    expect(screen.getByText('2990’s orders could not be read. Try again in a moment.')).toBeInTheDocument()
    cleanup()
    await draw('', { ...BOTH, own: null, noOrders: '2990’s orders could not be read. Try again in a moment.' })
    expect(box('Brand').getByTitle('2990’s orders could not be read. Try again in a moment.')).toHaveTextContent('–')
    cleanup()
    await draw('?brand=carres', { ok: false, reason: 'The orders could not be read.' })
    expect(screen.getByText('The orders could not be read.')).toBeInTheDocument()
  })
})

describe('2990', () => {
  it('opens on everything since its first order: what sells, its best component, its buyers, its sales', async () => {
    await draw('?brand=2990')
    expect(screen.getByTitle('Dates')).toHaveTextContent('5 Oct – 10 Dec')
    expect(tiles().map(t => [...t.querySelectorAll('span > span, b, small')].map(x => x.textContent).filter(Boolean).join(' '))).toEqual([
      'Best seller Nimbo 5 sold', 'Best component 2A 2 seats, 1 arm · 3 pieces', 'Top buyers Johor 2 orders · 50%', 'Sales RM 19,900 4 orders',
    ])
    expect(rows().map(r => [r[1], r[2], r[3]])).toEqual([['NimboMattress', '5', 'RM 10,000'], ['KittuSofa', '3', 'RM 9,000'], ['PillarBed frame', '1', 'RM 900']])
  })
  it('against the days before, by pieces or by sales', async () => {
    await draw('?brand=2990&days=2026-12-01~2026-12-10')
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Rank', 'Product', 'Sold', 'Sales', 'Change', 'Since Oct'])
    expect(rows().map(r => [r[1], r[4]])).toEqual([['NimboMattress', '4'], ['KittuSofa', '1'], ['PillarBed frame', '1']])
    expect(screen.getByRole('img', { name: 'Oct 0, Nov 1, Dec 2' })).toBeInTheDocument()
    cleanup()
    await draw('?brand=2990')
    await press(screen.getByRole('button', { name: 'Sales' }))
    expect(screen.getByRole('columnheader', { name: 'Sales' })).toHaveAttribute('aria-sort', 'descending')
  })
  it('of one place, or of the fairs alone; the list says how many orders each has', async () => {
    await draw('?brand=2990')
    await press(screen.getByTitle('Where it was sold'))
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map(o => o.textContent)).toEqual(['All places4', 'Petaling Jaya3', 'Fairs1'])
    await press(within(screen.getByRole('listbox')).getByRole('option', { name: /Fairs/ }))
    expect(rows().map(r => r[1])).toEqual(['NimboMattress'])
    await place('Petaling Jaya')
    expect(rows()[0][1]).toBe('KittuSofa')
  })
  it('one category, and one product beside it: how it is built, who buys it, from two orders on', async () => {
    await draw('?brand=2990')
    await press(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Sofa' }))
    expect(rows().map(r => r[1])).toEqual(['Kittu'])
    const one = within(screen.getByRole('complementary', { name: 'Kittu' }))
    expect(one.getByText('Who buys it').nextSibling).toHaveTextContent('Johor100%Showroom100%')
    expect(one.getByText('Built as').nextSibling).toHaveTextContent('2A+L100%')
    expect(one.getByText('Fabric').nextSibling).toHaveTextContent('Sand')
    expect(one.getByText('Seat').nextSibling).toHaveTextContent('28″ 100%')
    // Its spec and story, where Marketing's Product page has it.
    expect(one.getByRole('link', { name: 'Product' })).toHaveAttribute('href', '/marketing/product?brand=2990&model=KITTU')
    await press(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Bed frame' }))
    expect(within(screen.getByRole('complementary', { name: 'Pillar' })).queryByText('Who buys it')).toBeNull()
    expect(within(screen.getByRole('complementary', { name: 'Pillar' })).queryByRole('link')).toBeNull()
  })
  it('one that stands over the page goes with Esc, and its row has the focus again', async () => {
    await draw('?brand=2990')
    await press(screen.getAllByRole('row').slice(1)[1])
    const one = within(screen.getByRole('complementary', { name: 'Kittu' }))
    one.getByRole('button', { name: 'Close' }).focus()
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
    expect(screen.getByRole('button', { name: /^Kittu/ })).toHaveFocus()
  })
  it('a photo that does not come gives way to the drawing', async () => {
    await draw('?brand=2990')
    const one = screen.getByRole('button', { name: /KittuSofa|Kittu/ })
    const pic = one.querySelector('img') as HTMLElement
    expect(pic).toHaveAttribute('src', 'https://pos.example/kittu.jpg')
    await act(async () => { fireEvent.error(pic) })
    expect(one.querySelector('img')).toBeNull()
    expect(one.querySelector('svg')).not.toBeNull()
  })
  it('what a sofa is made of', async () => {
    await draw('?brand=2990')
    await open('Best component')
    expect(lines('Sofa modules')).toEqual(['2A2 seats, 1 arm3L 2 · R 1', 'LChaise3'])
    expect(lines('Layouts')).toEqual(['100%2A + L'])
    expect(lines('Fabric')).toEqual(['SandAA-012'])
    expect(box('Seat size').getByRole('img', { name: '28″ 2' })).toBeInTheDocument()
    expect(box('Mattress and bed size').getByRole('img', { name: 'Queen 1, King 1' })).toBeInTheDocument()
    expect(lines('Upgrades')).toEqual(['Latex Seat1'])
  })
  it('who buys: where they live, and what the ERP does not say', async () => {
    await draw('?brand=2990')
    await open('Top buyers')
    expect(lines('Where they live')).toEqual(['Johor2', 'Selangor1', 'Perak1'])
    expect(box('Race and age').getByText('The ERP does not send a buyer’s race or age')).toHaveTextContent('–')
    // From two orders on: what the only order from Selangor took home is what one customer did.
    expect(box('What each state buys').getAllByText(/^[A-Z][a-z]+$/).map(x => x.textContent)).toEqual(['Johor', 'Kittu', 'Pillar'])
    await press(box('What each state buys').getAllByTitle('See Kittu')[0])
    expect(tiles()[0]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('complementary', { name: 'Kittu' })).toBeInTheDocument()
  })
  it('what it brings in: over time, by category, place, salesperson', async () => {
    await draw('?brand=2990')
    await open('Sales RM')
    expect(box('Sales over time').getByRole('img').getAttribute('aria-label')).toContain('30 Nov 16K')
    await press(box('Sales over time').getByRole('button', { name: 'Orders' }))
    expect(box('Sales over time').getByRole('img').getAttribute('aria-label')).toContain('30 Nov 2')
    expect(lines('Category')).toEqual(['Mattress2RM 10,000', 'Sofa2RM 9,000', 'Bed frame1RM 900'])
    expect(lines('Where it was sold')).toEqual(['Petaling Jaya3RM 10,900', 'Harbour Hall1RM 9,000'])
    expect(lines('Salespeople')).toEqual(['Ben2RM 10,000', 'Ana2RM 9,900'])
    expect(lines('Delivery and other fees')).toEqual(['Delivery1RM 250'])
  })
  it('says how many orders are not in yet, and why', async () => {
    await draw('?brand=2990', { ...BOTH, own: { ...OWN, missing: 12 } })
    await press(screen.getByRole('button', { name: '12 orders not in yet' }))
    expect(screen.getByRole('status')).toHaveTextContent('they count once they are sent again')
  })
  it('a long ranking shows its first twelve, then all', async () => {
    const names = Array.from({ length: 15 }, (_, i) => `Model ${i}`)
    await draw('?brand=2990', { ...BOTH, own: { ...OWN, products: names.map(name => ({ kind: 'Sofa', name })), orders: names.map((_, p) => order('2026-12-02', [{ p, u: 20 - p, rm: 100 }])) }, carres: null })
    expect(rows()).toHaveLength(12)
    await press(screen.getByRole('button', { name: 'Show all 15' }))
    expect(rows()).toHaveLength(15)
    await press(screen.getByRole('button', { name: 'Show less' }))
    expect(rows()).toHaveLength(12)
  })
  it('the days chosen narrow it, stand in the address and go along; none sold says so', async () => {
    await draw('?brand=2990')
    await press(screen.getByTitle('Dates'))
    await press(screen.getByRole('button', { name: 'Last month' }))
    expect(rows().map(r => r[1])).toEqual(['KittuSofa'])
    expect(window.location.search).toBe('?brand=2990&days=2026-11-01~2026-11-30')
    expect(document.cookie).toContain('vp-mkt-days=')
    cleanup()
    await draw('?brand=2990')
    expect(rows().map(r => r[1])).toEqual(['KittuSofa'])
    cleanup()
    await draw('?brand=2990&days=2026-12-09~2026-12-10')
    expect(screen.getByText('Nothing sold in these days')).toBeInTheDocument()
  })
})

describe('Carres, from its showroom’s visit log', () => {
  it('counts orders, not pieces: a bed frame is no best seller, and no price is made up', async () => {
    await draw('?brand=carres')
    expect(screen.getByText('From the visit log: orders, not pieces')).toBeInTheDocument()
    expect(tiles().map(t => t.querySelector('b')?.textContent)).toEqual(['A1201F', 'Firm', 'Not recorded', 'RM 9,000'])
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Rank', 'Product', 'Orders', 'Since Nov'])
    expect(rows().map(r => [r[1], r[2]])).toEqual([['A1201FMattress', '2'], ['A1001SMattress', '1']])
    expect(within(screen.getByRole('complementary', { name: 'A1201F' })).getByText('with a bed frame')).toHaveTextContent('50%with a bed frame')
  })
  it('how its mattresses are, and what the log does not say', async () => {
    await draw('?brand=carres&tab=parts')
    expect(lines('Feel')).toEqual(['67%Firm', '33%Soft'])
    expect(box('Height').getByRole('img', { name: '10″ 1, 12″ 2' })).toBeInTheDocument()
    expect(box('With a bed frame').getByText('2 of 3 mattress orders')).toBeInTheDocument()
    expect(box('Size').getByText('The visit log does not say the size')).toHaveTextContent('–')
    await open('Top buyers')
    expect(lines('Where they came from').slice(-2)).toEqual(['Facebook2', 'Xiaohongshu1'])
    expect(box('Race and age').getByText('The visit log does not say a buyer’s race or age')).toBeInTheDocument()
  })
})
