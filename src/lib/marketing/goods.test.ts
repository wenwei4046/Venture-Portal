import { describe, expect, it } from 'vitest'
import { erpShowrooms, erpView, venueKey, type ErpLine, type ErpOrder, type ErpSales } from '@/lib/report/erp-sales'
import { productRows } from '@/lib/report/retail'
import { buildView } from '@/lib/report/engine'
import { toReportData, viewerFrom } from '@/lib/report/load'
import { DEFAULT_STATE } from '@/lib/report/model'
import { NOW, sampleOrders, sampleReport, TODAY } from '@/test/mkt-sample-performance'
import { buyersOf, fabricWord, feelOf, moduleWord, monthsOf, oneProduct, ordersIn, partsOf, productLines, salesOf, salesParts, seatWord, sizeWord, sliceDays, sliceWord, type Place, type Tally } from './goods'
import { goods2990, goodsCarres, soldName, storyPhoto, type GoodsStory, type SoldRow } from './goods-of'

const ERP = sampleOrders()
const ROOM = { venue: '2990s Riverside', name: 'Riverside', color: '' }
const G = goods2990(ERP, [ROOM], [])
/** What /report — the Analysis page this one takes over — answers over the same orders. */
const rooms = erpShowrooms(ERP, [{ name: '2990s Riverside', color: '' }])
const report = (from: string, to: string, venue: string) => erpView(ERP, { from, to, venue, cat: 'all', rooms })
const tally = (l: Tally[]) => l.map(([name, n, rm]) => [name, n, Math.round(rm)])

describe('2990 agrees with Analysis, on the same orders', () => {
  const places: [Place, string][] = [['all', 'all'], ['fairs', 'fairs'], [G.places.findIndex(p => p.room), venueKey('2990s Riverside')]]
  for (const [from, to] of [['2026-12-01', '2026-12-20'], ['2026-09-10', '2026-12-20'], ['2026-12-19', '2026-12-19']]) {
    it.each(places)(`${from} to ${to}: %s`, (place, venue) => {
      const days = { from, to }
      const list = ordersIn(G, days, place)
      const v = report(from, to, venue)
      expect([salesOf(list), list.length]).toEqual([v.sales, v.orders])
      const parts = partsOf(G, list)
      expect(tally(parts.lays)).toEqual(v.layouts.map(r => [r.name, r.orders, r.amt]))
      expect(tally(parts.fabs)).toEqual(v.fabrics.map(r => [r.name, r.orders, 0]))
      expect(parts.seats.map(([s, n]) => [`Seat ${s}"`, n])).toEqual(v.seats.map(r => [r.name, r.orders]))
      expect(tally(parts.sizes)).toEqual(v.sizes.map(r => [r.name, r.orders, r.amt]))
      expect(tally(parts.ups)).toEqual(v.upgrades.map(r => [r.name, r.orders, 0]))
      const s = salesParts(G, list)
      expect(new Map(s.kinds.map(([k, n, rm]) => [k, [n, rm]]))).toEqual(new Map(v.cats.map(c => [c.name, [c.orders, c.amt]])))
      expect(s.pairs.map(([name, n]) => [name, n])).toEqual(v.pairs.map(r => [r.name, r.orders]))
      expect(new Map(s.fees.map(([k, n, rm]) => [k, [n, rm]]))).toEqual(new Map(v.fees.map(f => [f.name, [f.orders, f.amt]])))
      expect(s.places.map(p => p.slice(1))).toEqual(v.venueRows.map(r => [r.orders, r.amt]))
      // A product's units, orders and sales, against the price list's own count.
      const rows = productRows(null, ERP.orders, { from, to, venue, rooms }).filter(r => r.cat !== 'Dining')
      const mine = productLines(G, days, null, place, TODAY).filter(l => l.kind !== 'Dining')
      expect(new Map(mine.map(l => [`${l.kind}|${l.name.toUpperCase()}`, [l.units, l.orders, l.rm]]))).toEqual(new Map(rows.map(r => [r.key, [r.units, r.orders, r.amt]])))
      // A dining set is one, whatever it is made of.
      const sets = mine.length === productLines(G, days, null, place, TODAY).length ? 0 : productLines(G, days, null, place, TODAY).find(l => l.kind === 'Dining')!.units
      expect(sets).toBe(v.products.find(p => p.name === 'Dining set')?.orders ?? 0)
    })
  }
  it('the bars of some days add up to them', () => {
    for (const days of [{ from: '2026-12-10', to: '2026-12-20' }, { from: '2026-11-03', to: '2026-12-20' }, { from: '2026-08-22', to: '2026-12-20' }]) {
      const bars = sliceDays(days)
      expect(bars.map(b => sliceWord(b, days))).toEqual(report(days.from, days.to, 'all').bars.map(b => b.label))
      expect(bars.map(b => salesOf(ordersIn(G, b)))).toEqual(report(days.from, days.to, 'all').bars.map(b => b.amt))
    }
  })
})

const line = (over: Partial<ErpLine>): ErpLine => ({ g: '', c: 'C', q: 1, a: 0, ...over })
const order = (id: string, day: string, venue: string, lines: ErpLine[], state: string | null = 'Johor'): ErpOrder => ({ id, day, venue, state, by: null, total: lines.reduce((t, l) => t + l.a, 0), lines })
const small = (orders: ErpOrder[]): ErpSales => ({ orders, missing: 0, lastAt: null })

describe('what an order is made into', () => {
  it('modules by piece, the left-hand ones among them; a side is no module of its own', () => {
    const g = goods2990(small([order('1', '2026-12-01', 'Hall', [line({ k: 'SOFA', m: 'KITTU', mod: '2A(LHF)', q: 2, a: 10 }), line({ c: 'D', k: 'SOFA', m: 'KITTU', mod: '2A(RHF)' }), line({ c: 'E', k: 'SOFA', m: 'KITTU', mod: '1A(P)(LHF)' })])]), [], [])
    expect(partsOf(g, g.orders).mods).toEqual([['2A', 3, 1, 2], ['1A(P)', 1, 1, 1]])
  })
  it('a gift is not sold, a fee is no product', () => {
    const g = goods2990(small([order('1', '2026-12-01', 'Hall', [line({ k: 'ACCESSORY', n: 'PILLOW' }), line({ g: 'service', c: 'SVC-DELIVERY', a: 80 })])]), [], [])
    expect(g.orders[0].items).toEqual([])
    expect(g.orders[0].fees).toEqual([['Delivery', 80]])
  })
  it('a place written in capitals and in words is one, in its words; a showroom by its own name', () => {
    expect(G.places.map(p => [p.name, p.room]).sort()).toEqual([['Harbour Hall', false], ['Lake Centre', false], ['Riverside', true]])
  })
  it('never says whose order it is', () => {
    expect(Object.keys(G.orders[0]).sort()).toEqual(expect.arrayContaining(['at', 'd', 'items', 'rm']))
    expect(JSON.stringify(G)).not.toMatch(/S-\d+-\d+/)
  })
})

describe('against the days before, and month by month', () => {
  const m = (day: string, q: number, id = day) => order(id, day, 'Hall', [line({ k: 'MATTRESS', m: 'Nimbo', sz: '6FT', q, a: 100 * q })])
  const g = goods2990(small([m('2026-10-05', 1), m('2026-11-03', 2), m('2026-12-04', 5), m('2026-12-06', 1)]), [], [])
  it('counts how many went before, 0 where the days reach back but nothing sold', () => {
    const now = { from: '2026-12-01', to: '2026-12-20' }
    expect(productLines(g, now, { from: '2026-11-01', to: '2026-11-20' }, 'all', TODAY)[0]).toMatchObject({ units: 6, was: 2, months: [1, 2, 6] })
    expect(productLines(g, now, null, 'all', TODAY)[0].was).toBeNull()
    expect(productLines(g, now, { from: '2026-11-10', to: '2026-11-20' }, 'all', TODAY)[0].was).toBe(0)
  })
  it('the months from the first order on', () => {
    expect(monthsOf(g, TODAY)).toEqual(['2026-10', '2026-11', '2026-12'])
  })
})

describe('who buys', () => {
  const sofa = (id: string, state: string | null) => order(id, '2026-12-02', 'Hall', [line({ k: 'SOFA', m: 'KITTU', mod: '2A', a: 10 })], state)
  it('by state; what each of them takes home, accessories aside', () => {
    const g = goods2990(small([sofa('1', 'Johor'), sofa('2', 'Johor'), order('3', '2026-12-02', 'Hall', [line({ k: 'ACCESSORY', n: 'PILLOW', a: 5 })], 'Perak'), sofa('4', null)]), [], [])
    const b = buyersOf(g, g.orders)
    expect(b.states.map(s => s.slice(0, 2))).toEqual([['Johor', 2], ['Perak', 1]])
    expect(b.groups.map(x => [x.name, x.orders, x.top.map(([p, n]) => [g.products[p].name, n])])).toEqual([['Johor', 2, [['Kittu', 2]]]])
  })
  it('says what a state buys from two orders on: one order is one customer', () => {
    const g = goods2990(small([sofa('1', 'Johor'), sofa('2', 'Johor'), sofa('3', 'Perak')]), [], [])
    const b = buyersOf(g, g.orders)
    // Where they live is said of each; what they took home is not, of the one in Perak.
    expect(b.states.map(s => s[0])).toEqual(['Johor', 'Perak'])
    expect(b.groups.map(x => x.name)).toEqual(['Johor'])
  })
  it('one product’s buyers show from two orders on', () => {
    const g = goods2990(small([sofa('1', 'Johor'), order('2', '2026-12-02', 'Hall', [line({ k: 'MATTRESS', m: 'Nimbo', a: 1 })], 'Perak'), sofa('3', 'Johor')]), [], [])
    expect(oneProduct(g, g.orders, 0)).toMatchObject({ orders: 2, states: [['Johor', 2, 0]] })
    expect(oneProduct(g, g.orders, 1)).toMatchObject({ orders: 1, states: [] })
  })
})

describe('Carres, from the visit log', () => {
  const row = (over: Partial<SoldRow>): SoldRow => ({ day: '2026-12-02', brand: 'Carress', source: 'facebook', by: 'ANA', products: '[Mattress] A1201F', rm: 1000, ...over })
  it('reads the log’s own way of writing a product', () => {
    expect(soldName('[Mattress] A1201F')).toEqual({ kind: 'Mattress', name: 'A1201F' })
    expect(soldName(" [2990's] Sofa - Kittu")).toEqual({ kind: 'Sofa', name: 'Kittu' })
    expect(soldName('Bedframe')).toEqual({ kind: 'Bed frame', name: 'Bed frame' })
    expect(soldName('[Sofa] ZZ 12')).toEqual({ kind: 'Sofa', name: 'ZZ 12' })
    expect(soldName('[Somebody] LAVISH')).toEqual({ kind: 'Other', name: 'Lavish' })
    expect(soldName(' ')).toBeNull()
  })
  it('its own brand alone, a product by the orders it is in, how the mattresses feel and what they went with', () => {
    const g = goodsCarres([row({}), row({ products: '[Mattress] A1201S, Bedframe', source: 'xhs' }), row({ products: '[Mattress] FORTE, [Mattress] A1201F' }), row({ brand: 'The Sofa Barn', products: '[Sofa] ZZ 12' })], [], 'Hill Park')
    expect(g.orders).toHaveLength(3)
    expect(productLines(g, { from: '2026-12-01', to: TODAY }, null, 'all', TODAY).map(l => [l.name, l.units])).toEqual([['A1201F', 2], ['A1201S', 1], ['Bed frame', 1], ['Forte', 1]])
    const parts = partsOf(g, g.orders)
    expect(parts.feel.map(f => f.slice(0, 2))).toEqual([['Firm', 3], ['Soft', 1]])
    expect(parts.based).toEqual([1, 3])
    expect(buyersOf(g, g.orders).sources.map(s => s.slice(0, 2))).toEqual([['Facebook', 2], ['Xiaohongshu', 1]])
    expect(oneProduct(g, g.orders, g.products.findIndex(p => p.name === 'A1201S'))).toMatchObject({ orders: 1, based: 1 })
  })
  it('its orders and sales are the brand’s own on the report’s showroom page', () => {
    const raw = { ...sampleReport(), spend: [], sheetInq: [] }
    const D = toReportData(raw, NOW)
    const [from, to] = ['2026-11-01', '2026-12-20']
    const v = buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: from, cTo: to }, viewerFrom(raw.scope, { name: '', title: '' }))
    const brand = v.brandRows.find(b => b.name === 'Carress')!
    const g = goodsCarres(raw.visits.filter(x => x.outletId === 'o1' && x.status === 'close_sales').map(x => ({ day: x.purchaseOn ?? x.visitOn, brand: x.brand, source: x.source, by: x.salesPerson, products: x.products, rm: x.sales })), [], 'Hill Park')
    const list = ordersIn(g, { from, to })
    expect(list.length).toBeGreaterThan(5)
    expect(String(brand.won)).toBe(String(list.length))
    expect(JSON.stringify(g)).not.toContain('Somebody')
  })
})

describe('the words', () => {
  it('sizes, modules, seats and fabrics as people say them; what is not known as it is written', () => {
    expect([sizeWord('6FT'), sizeWord('3.5FT'), sizeWord('7X8')]).toEqual(['King', 'Super single', '7X8'])
    expect([moduleWord('2A'), moduleWord('Console'), moduleWord('ZZ9')]).toEqual(['2 seats, 1 arm', 'Wood console', ''])
    expect([seatWord('28'), seatWord('Flat')]).toEqual(['28″', 'Flat'])
    expect(fabricWord('AA-01 Moon Cream')).toEqual({ name: 'Moon Cream', code: 'AA-01' })
    expect(fabricWord('AA-01')).toEqual({ name: 'AA-01', code: '' })
    expect([feelOf('A1201F'), feelOf('Sonic'), feelOf('Kittu')]).toEqual(['Firm', 'Soft', null])
  })
})

describe('a product’s photo', () => {
  const pic = (key: string, kind: 'image' | 'video' = 'image') => ({ key: `product-stories/${key}`, kind })
  const story = (content: GoodsStory['content'], media: string | null = 'https://pos.example/m'): GoodsStory => ({ name: 'KITTU', cat: 'Sofa', content, media })
  it('is its story’s: the opening one, else the first of what it tells; a film is none', () => {
    expect(storyPhoto(story({ hero: pic('a.jpg'), items: [], homes: [] }))).toBe('https://pos.example/m/a.jpg')
    const item = { name: '', h: '', t: '', f: '', b1: '', b2: '', m: pic('b.mp4', 'video'), p1: pic('c.jpg') }
    expect(storyPhoto(story({ hero: null, items: [item], homes: [] }))).toBe('https://pos.example/m/c.jpg')
    expect(storyPhoto(story(null))).toBeNull()
    expect(storyPhoto(story({ hero: pic('a.jpg'), items: [], homes: [] }, 'http://not.safe'))).toBeNull()
  })
  it('goes with its product, whatever the case it is written in', () => {
    const g = goods2990(small([order('1', '2026-12-01', 'Hall', [line({ k: 'SOFA', m: 'Kittu', mod: '2S', a: 1 })])]), [], [story({ hero: pic('a.jpg'), items: [], homes: [] })])
    expect(g.products[0]).toEqual({ kind: 'Sofa', name: 'Kittu', photo: 'https://pos.example/m/a.jpg' })
  })
})
