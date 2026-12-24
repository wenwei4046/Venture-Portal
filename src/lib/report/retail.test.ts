import { describe, expect, it } from 'vitest'
import { productRows, seatPrices, unitsOf, type Retail2990 } from './retail'
import type { ErpLine, ErpOrder } from './erp-sales'

const sofa = (mod: string, q = 1, a = 0): ErpLine => ({ g: 'sofa', c: 'BOAAT-' + mod, q, a, k: 'SOFA', m: 'BOAAT', mod })
const matt = (q: number, a: number): ErpLine => ({ g: 'mattress', c: 'AKKA (K)', q, a, k: 'MATTRESS', m: 'Akka', sz: 'KING' })
const pillow = (a: number): ErpLine => ({ g: 'accessory', c: 'P', n: 'PILLOW', q: 2, a, k: 'ACCESSORY' })
const order = (id: string, day: string, lines: ErpLine[], venue = 'Hall'): ErpOrder => ({ id, day, venue, state: null, by: null, total: 0, lines })
const R: Retail2990 = {
  skus: [
    { c: 'BOAAT-2A', n: 'SOFA', k: 'SOFA', m: 'BOAAT', bm: 'BOAAT', id: 'm1', mod: '2A', on: true, s: [{ h: '30', t: 'PRICE_1', p: 1990 }, { h: '24', t: 'PRICE_2', p: 2100 }, { h: '24', t: 'PRICE_1', p: 1890 }] },
    { c: 'AKKA (K)', n: 'AKKA', k: 'MATTRESS', m: 'Akka', sz: 'KING', on: true, p: 2990 },
    { c: 'AKKA (Q)', n: 'AKKA', k: 'MATTRESS', m: 'Akka', sz: 'QUEEN', on: false, p: 990 },
    { c: 'OLD', n: 'OLD', k: 'MATTRESS', m: 'Old', on: false, p: 500 }, { c: 'SVC', n: 'Delivery', k: 'SERVICE', on: true, p: 250 },
  ],
  combos: [{ bm: 'Boaat', mods: [['2A'], ['L', 'L2']], p: { 24: 2990, 28: 3490 } }], addons: null, pricesAt: null,
  stories: [{ id: 'm1', name: 'Boaat', cat: 'Sofa', series: 1, price: 2990, content: { hero: null, items: [], homes: [] }, media: null, at: null }],
}
const W = { from: '2026-12-01', to: '2026-12-31', venue: 'all', rooms: [{ id: '2990S PJ', name: '2990s PJ', color: '' }] }
const orders = [
  order('1', '2026-12-02', [sofa('2A', 1, 2990), sofa('L'), sofa('1NA', 2), matt(2, 5980), pillow(0)]),
  order('2', '2026-12-03', [sofa('2A', 2, 5980), sofa('L', 2)], '2990s PJ'), order('3', '2026-11-30', [matt(9, 1)]),
]

describe('2990 products: price, units sold, story', () => {
  it('a sofa counts whole sofas, anything else its quantity', () => {
    expect(unitsOf('Sofa', orders[0].lines.slice(0, 3))).toBe(1)
    expect(unitsOf('Sofa', orders[1].lines)).toBe(2)
    expect(unitsOf('Mattress', [matt(2, 1), matt(1, 1)])).toBe(3)
  })
  it('puts what was sold beside its price and story', () => {
    const rows = productRows(R, orders, W)
    expect(rows.map((r) => [r.name, r.units, r.orders, r.amt, r.from, r.to])).toEqual([['Boaat', 3, 2, 8970, 2990, 3490], ['Akka', 2, 1, 5980, 2990, 2990]])
    expect(rows[0].story?.id).toBe('m1')
    expect(rows[0].combos[0].label).toBe('2A + L')
    expect(rows[1].skus.map((s) => [s.label, s.on, s.units])).toEqual([['KING', true, 2], ['QUEEN', false, 0]])
  })
  it('one place at a time, and still the units before the prices arrive', () => {
    expect(productRows(R, orders, { ...W, venue: '2990S PJ' }).find((r) => r.name === 'Boaat')?.units).toBe(2)
    expect(productRows(R, orders, { ...W, venue: 'fairs' }).find((r) => r.name === 'Boaat')?.units).toBe(1)
    expect(productRows(null, orders, W).map((r) => [r.name, r.units, r.from])).toEqual([['Boaat', 3, null], ['Akka', 2, null]])
  })
  it('the first tier’s price at a seat height, in order of height', () => {
    expect(seatPrices(R.skus[0].s)).toEqual([{ at: '24', rm: 1890 }, { at: '30', rm: 1990 }])
  })
})
