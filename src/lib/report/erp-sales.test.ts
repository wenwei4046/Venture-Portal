import { describe, expect, it } from 'vitest'
import { boughtIn, erpShowrooms, erpView, tidyName, type ErpLine, type ErpOrder } from './erp-sales'

const sofa = (m: string, mod: string, a: number, f = 'HG-04', fl = 'HG-04 BE-04 Sand'): ErpLine => ({ g: 'sofa', c: m + '-' + mod, q: 1, a, k: 'SOFA', m, mod, f, fl, sh: '28' })
const svc = (a: number): ErpLine => ({ g: 'service', c: 'SVC', n: 'Delivery fee', q: 1, a, k: 'SERVICE' })
const dining: ErpLine[] = [
  { g: 'dining', c: 'TOP', n: 'DINING TABLE TOP', q: 1, a: 4000, k: 'DINING' }, { g: 'dining', c: 'CHAIR', n: 'DINING CHAIR', q: 6, a: 0, k: 'DINING' },
]
const order = (id: string, day: string, lines: ErpLine[], venue = 'FAIR HALL'): ErpOrder => ({ id, day, venue, state: 'Selangor', by: null, total: lines.reduce((t, l) => t + l.a, 0), lines })
const gift: ErpLine = { g: 'accessory', c: 'P', n: 'PILLOW', q: 1, a: 0, k: 'ACCESSORY' }
const D = { missing: 0, lastAt: null, orders: [
  order('1', '2026-11-25', [sofa('KABBIN', '2A(LHF)', 3000)]),
  order('2', '2026-12-02', [sofa('KABBIN', '2A(LHF)', 3000), sofa('KABBIN', 'L(RHF)', 0), svc(250), gift]),
  order('3', '2026-12-03', [sofa('Boaat', '1S', 2000), ...dining], 'Fair  Hall'),
  order('4', '2026-12-04', [sofa('KABBIN', 'L(LHF)', 0), sofa('KABBIN', '2A(RHF)', 3500), ...dining], '2990s PJ'),
] }
const W = { from: '2026-12-01', to: '2026-12-07', venue: 'all', cat: 'all' as const }

describe('2990 Sales', () => {
  it('a sofa’s modules are one sofa, a dining set one set, a free gift nothing', () => {
    expect(boughtIn(D.orders[1])).toEqual([{ cat: 'Sofa', name: 'Kabbin', amt: 3000, layout: '2A + L', size: '', fabrics: ['HG-04 Sand'], seats: ['28'] }])
    expect(boughtIn(D.orders[2]).map((b) => [b.name, b.amt])).toEqual([['Boaat', 2000], ['Dining set', 4000]])
  })
  it('sales are the orders’ totals, against the period before', () => {
    const v = erpView(D, W)
    expect([v.sales, v.orders, v.services]).toEqual([16750, 3, 250])
    expect(v.chg.orders).toBeNull() // the data starts after the period before does
    expect(v.bars).toHaveLength(7)
    expect(v.bars.reduce((t, b) => t + b.amt, 0)).toBe(v.sales)
    expect(erpView(D, { ...W, from: '2026-12-02', to: '2026-12-08' }).chg.orders).toBe(2)
  })
  it('ranks products by orders, mirrored layouts together, pairs bought together', () => {
    const v = erpView(D, W)
    expect(v.products.map((p) => [p.name, p.orders])).toEqual([['Dining set', 2], ['Kabbin', 2], ['Boaat', 1]])
    expect(v.layouts[0]).toMatchObject({ name: '2A + L', orders: 2 })
    expect(v.pairs).toEqual([])
    expect(erpView(D, { ...W, cat: 'Dining' }).products).toHaveLength(1)
  })
  it('fees by what they are for, and the upgrades picked (2026-12-14: "要分类好，运费，升级布料")', () => {
    const fee = (c: string, n: string, a: number): ErpLine => ({ g: 'service', c, n, q: 1, a, k: 'SERVICE' })
    const up = (l: ErpLine): ErpLine => ({ ...l, up: ['Sofa Full Fabric'] })
    const v = erpView({ ...D, orders: [{ ...order('9', '2026-12-02', [up(sofa('KABBIN', '2A', 3000)), up(sofa('KABBIN', 'L', 0)),
      fee('SVC-DELIVERY', 'Delivery fee', 250), fee('SVC-DELIVERY-ADD', 'Additional delivery fee', 50), fee('SVC-TRANS.CHARGES', 'TRANSPORTATION CHARGES', 300), fee('SVC-DISPOSE-SOFA', 'Dispose old sofa', 150), fee('X', 'Assembly', 10)]), fab: 120 }] }, W)
    expect(v.fees.map((f) => [f.name, f.orders, f.amt])).toEqual([['Delivery', 1, 300], ['Transport', 1, 300], ['Disposal', 1, 150], ['Other services', 1, 10]])
    expect(v.fees.reduce((t, f) => t + f.amt, 0)).toBe(v.services)
    expect(v.upgrades).toMatchObject([{ name: 'Sofa Full Fabric', orders: 1 }])
    expect(v.fabricAddon).toBe(120)
  })
  it('one place however it was typed', () => {
    expect(erpView(D, W).fairs).toEqual([{ id: '2990S PJ', name: '2990S PJ' }, { id: 'FAIR HALL', name: 'Fair Hall' }])
    expect(erpView(D, { ...W, venue: 'FAIR HALL' }).orders).toBe(2)
  })
  it('each showroom apart, and the fairs apart from them', () => {
    const rooms = erpShowrooms(D, [{ name: '2990s PJ', color: 'red' }, { name: 'Carress Kelana Jaya', color: 'blue' }])
    expect(rooms).toEqual([{ id: '2990S PJ', name: '2990s PJ', color: 'red' }]) // only where it sold
    const at = (venue: string) => erpView(D, { ...W, rooms, venue })
    expect([at('2990S PJ').orders, at('fairs').orders, at('all').orders]).toEqual([1, 2, 3])
    expect(at('2990S PJ').sales + at('fairs').sales).toBe(at('all').sales)
    expect(at('all').fairs.map((f) => f.name)).toEqual(['Fair Hall'])
    expect(at('all').venueRows.map((r) => r.name)).toContain('2990s PJ')
  })
  it('weeks and months cover every day once', () => {
    for (const from of ['2026-11-10', '2026-06-15']) {
      const v = erpView(D, { ...W, from })
      expect(v.bars.reduce((t, b) => t + b.orders, 0)).toBe(4)
    }
    expect(tidyName('BOOQIT')).toBe('Booqit')
  })
})
