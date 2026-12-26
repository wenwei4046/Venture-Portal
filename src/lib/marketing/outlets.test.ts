import { describe, expect, it } from 'vitest'
import { buildView } from '@/lib/report/engine'
import { toReportData, viewerFrom, withErp } from '@/lib/report/load'
import { DEFAULT_STATE } from '@/lib/report/model'
import { BRANCHES, NOW, sampleOrders, sampleReport, TODAY } from '@/test/mkt-sample-performance'
import { changeOf, FIGURES, outletBrands, outletRows, pathOf, sellerRows, type FigureKey, type Outlet } from './outlets'
import { brandOf, outletsOf, sellersOf } from './outlets-of'

const RAW = sampleReport()
const D = withErp(toReportData(RAW, NOW), sampleOrders())
const outlets = outletsOf(D, RAW.branches)
const at = (id: string) => outlets.filter(o => o.id === id)

/** The figures the report's showroom page shows of a showroom over some days, as its CSV writes them. */
const showroom = (branch: string, cFrom: string, cTo: string) => {
  const v = buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch, period: 'custom', cFrom, cTo }, viewerFrom(RAW.scope, { name: '', title: '' }, true))
  return new Map(v.kpiCsv.map(r => [String(r[0]), Number(r[1])]))
}

describe('Overview’s outlets agree with the report’s showroom page, on the same rows', () => {
  // A week, a month, before and across the day the ERP's orders took over from the sheet, and before PJ's sheet counted.
  it.each([
    ['CKJ', '2026-12-01', '2026-12-20'], ['CKJ', '2026-10-05', '2026-11-17'], ['CKJ', '2026-12-18', '2026-12-18'],
    ['PJ', '2026-12-01', '2026-12-20'], ['PJ', '2026-12-14', '2026-12-20'], ['PJ', '2026-10-01', '2026-10-31'], ['PJ', '2026-11-30', '2026-12-13'],
  ])('%s, %s to %s', (id, from, to) => {
    const csv = showroom(id, from, to)
    const path = pathOf(at(id), { from, to })
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1
    const pairs: [FigureKey, string][] = [
      ['sales', 'Total sales'], ['inq', 'Online inquiry'], ['spend', 'Total ad spend'], ['day', 'Avg daily ad spend'], ['cpl', 'CPL (incl. 8% SST)'], ['visits', 'Visits'],
      ['vr', 'Visit rate'], ['orders', 'Orders'], ['cv', 'Conversion rate'], ['roas', 'ROAS'], ['cost', 'Ad cost %'], ['cpa', 'CPA'], ['aov', 'AOV'],
    ]
    for (const [key, name] of pairs) {
      expect(csv.has(name), name).toBe(true)
      expect(FIGURES[key].of(path, days) ?? 0, name).toBeCloseTo(csv.get(name)!, 2)
    }
  })
  it('sums what they are, never a rate of rates', () => {
    const days = { from: '2026-12-01', to: '2026-12-20' }
    const [a, b, both] = [pathOf(at('CKJ'), days), pathOf(at('PJ'), days), pathOf([...at('CKJ'), ...at('PJ')], days)]
    expect(both.sales).toBeCloseTo(a.sales + b.sales, 2)
    expect(both.inq).toBe(a.inq + b.inq)
    expect(FIGURES.aov.of(both, 20)).toBeCloseTo((a.sales + b.sales) / (a.orders + b.orders), 6)
  })
})

describe('the teams', () => {
  it('a deal on the day it was won, a visit on the day it was kept; SST in, as every outlet', () => {
    const days = { from: '2026-12-01', to: '2026-12-20' }
    const path = pathOf(at('IR'), days)
    const won = RAW.crm.filter(c => c.brand === 'conts' && c.wonAt && c.wonAt.slice(0, 10) >= days.from && c.wonAt.slice(0, 10) <= days.to)
    expect(path.orders).toBe(won.length)
    expect(path.sales).toBe(won.reduce((t, c) => t + (c.amount ?? 0), 0))
    expect(path.spend).toBeCloseTo(RAW.spend.filter(x => x.a === '14' && x.day >= days.from).reduce((t, x) => t + x.amt, 0) * 1.08, 2)
    expect(path.visits).toBe(RAW.crm.filter(c => c.brand === 'conts' && c.apState === 'attended' && c.apAt! >= '2026-12-01').length)
  })
  it('Lead View is nobody’s outlet: it books visits for the showrooms', () => {
    expect(outlets.map(o => o.id)).toEqual(['CKJ', 'PJ', 'DC', 'IR'])
  })
})

describe('an outlet', () => {
  it('is known by its place and its brand’s mark, what else is sold there beside it', () => {
    expect(outlets.map(o => [o.name, o.brand.code, o.also])).toEqual([['Hill Park', 'CAR', ['The Sofa Barn']], ['Riverside', '2990', []], ['Dreamcrafter', 'DC', []], ['The Conts', 'CONTS', []]])
    expect(outletBrands(outlets).map(b => b.name)).toEqual(['Carres', '2990 Home', 'Dreamcrafter', 'The Conts'])
    expect(brandOf({ id: 'X1', name: 'Somewhere Else', crmBrand: null })).toEqual({ code: 'X1', name: 'Somewhere Else' })
  })
  it('that did nothing in these days has no row; the most sold stands first', () => {
    const quiet: Outlet = { ...outlets[0], id: 'Q', days: [['2026-10-01', 5, 5, 0, 0, 0, 0, 0, 0, 0]] }
    const rows = outletRows([quiet, ...outlets], { from: '2026-12-01', to: '2026-12-20' })
    expect(rows.map(r => r.outlet.id)).not.toContain('Q')
    expect(rows.map(r => r.path.sales)).toEqual([...rows.map(r => r.path.sales)].sort((a, b) => b - a))
  })
  it('counts the orders that have no amount', () => {
    const days = { from: '2026-11-01', to: '2026-12-13' }
    const blank = RAW.visits.filter(v => v.outletId === 'o1' && v.status === 'close_sales' && !v.sales && v.purchaseOn! >= days.from && v.purchaseOn! <= days.to)
    expect(blank.length).toBeGreaterThan(0)
    expect(pathOf(at('CKJ'), days).blank).toBe(blank.length)
  })
  it('a rate nothing can be divided by is not known, never 0', () => {
    const none = pathOf([], { from: TODAY, to: TODAY })
    for (const key of ['aov', 'roas', 'cpl', 'vr', 'cv', 'pv', 'cpa', 'cost'] as const) expect(FIGURES[key].of(none, 1), key).toBeNull()
    expect(FIGURES.sales.of(none, 1)).toBe(0)
  })
  it('never carries a customer', () => {
    expect(JSON.stringify({ outlets, sellers: sellersOf(RAW.visits, BRANCHES, TODAY) })).not.toContain('Somebody')
  })
})

describe('the salespeople', () => {
  const sellers = sellersOf(RAW.visits, RAW.branches, TODAY)
  const days = { from: '2026-12-01', to: '2026-12-20' }
  const rows = sellerRows(sellers, outlets, days)
  it('one person however the log writes them, whoever it does not name last', () => {
    expect(rows.filter(r => r.outlet === 'Hill Park').map(r => r.name).sort()).toEqual(['', 'Ana Lim', 'Ben', 'Cara'])
    expect(rows.slice(-2).every(r => !r.name)).toBe(true)
    expect(rows.slice(0, -2).map(r => r.sales)).toEqual([...rows.slice(0, -2).map(r => r.sales)].sort((a, b) => b - a))
  })
  it('add up to the visit log', () => {
    const seen = RAW.visits.filter(v => v.visitOn >= days.from && v.visitOn <= days.to)
    expect(rows.reduce((t, r) => t + r.visits, 0)).toBe(seen.length)
    const sold = RAW.visits.filter(v => v.status === 'close_sales' && v.purchaseOn! >= days.from && v.purchaseOn! <= days.to)
    expect(rows.reduce((t, r) => t + r.sales, 0)).toBe(sold.reduce((t, v) => t + (v.sales ?? 0), 0))
  })
})

describe('against the days before', () => {
  it('a share, or points for a rate; good only the way the figure is better', () => {
    expect(changeOf(FIGURES.sales, 120, 100)).toEqual({ word: '20%', down: false, good: true })
    expect(changeOf(FIGURES.cpl, 12, 10)).toEqual({ word: '20%', down: false, good: false })
    expect(changeOf(FIGURES.spend, 12, 10)).toEqual({ word: '20%', down: false, good: null })
    expect(changeOf(FIGURES.vr, 0.1, 0.125)).toEqual({ word: '2.5 pts', down: true, good: false })
  })
  it('nothing said where nothing moved, or where the days before are not known', () => {
    expect(changeOf(FIGURES.sales, 100.2, 100)).toBeNull()
    expect(changeOf(FIGURES.sales, 100, null)).toBeNull()
    expect(changeOf(FIGURES.sales, 100, 0)).toBeNull()
  })
})
