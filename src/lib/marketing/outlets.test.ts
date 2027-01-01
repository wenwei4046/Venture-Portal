import { describe, expect, it } from 'vitest'
import { buildView } from '@/lib/report/engine'
import { fromPerf, toReportData, viewerFrom, withErp, type PerfRows } from '@/lib/report/load'
import { DEFAULT_STATE } from '@/lib/report/model'
import { BRANCHES, NOW, sampleOrders, sampleReport, TODAY } from '@/test/mkt-sample-performance'
import { changeOf, FIGURES, lessOf, movedOf, notWhole, outletBrands, outletRows, pathOf, sellerRows, unknownWord, type FigureKey, type Outlet } from './outlets'
import { brandOf, noOrders, outletsOf, sellersOf } from './outlets-of'
import { sayDays } from './range'

const RAW = sampleReport()
const D = withErp(toReportData(RAW, NOW), sampleOrders())
const ALL = { from: '2026-09-01', to: TODAY }
const outlets = outletsOf(D, RAW.branches, { ...ALL, gaps: [] })
const at = (id: string) => outlets.filter(o => o.id === id)

/** The figures the report's page of a branch shows over some days, as its CSV writes them. */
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
  // 27 Dec 2026: Performance's own reader (mkt_perf_outlets) hands over the same rows without whoever they are of. What it asks the
  // database for is held to this by tests/member-sql/validate-marketing-performance-for-all.mjs.
  it('count the same of rows that say nobody’s name, number or chat', () => {
    const only = <T extends object, K extends keyof T>(row: T, ...keys: K[]) => Object.fromEntries(keys.filter(k => row[k] !== null).map(k => [k, row[k]])) as Pick<T, K>
    const named = new Set(RAW.visits.map(v => v.contactId))
    const rows: PerfRows = {
      branches: RAW.branches.map(b => only(b, 'id', 'name', 'type', 'color', 'crmBrand', 'outletIds', 'adAccounts', 'brands', 'erpBranch')), accounts: RAW.accounts, spend: RAW.spend,
      crm: RAW.crm.map(c => ({ ...only(c, 'brand', 'channel', 'form', 'status', 'amount', 'createdAt', 'wonAt', 'apAt', 'apState'), ad: c.ad ? '1' : '' })),
      lv: RAW.lv.filter(c => c.outletId).map(c => ({ ...only(c, 'channel', 'outletId', 'createdAt', 'cameAt', 'closedAt', 'sale'), ad: c.ad ? '1' : '', ...(named.has(c.id) ? { id: c.id } : {}) })),
      visits: RAW.visits.map(v => only(v, 'outletId', 'visitOn', 'purchaseOn', 'status', 'sales', 'source', 'contactId', 'salesPerson', 'brand', 'products')),
    }
    const raw = { ...fromPerf(rows), sheetInq: RAW.sheetInq }
    expect(outletsOf(withErp(toReportData(raw, NOW), sampleOrders()), raw.branches, { ...ALL, gaps: [] })).toEqual(outlets)
    expect(sellersOf(raw.visits, raw.branches, ALL)).toEqual(sellersOf(RAW.visits, RAW.branches, ALL))
  })
  // The owner, 2026-12-30: "carres 的需要算业绩", "2990 不需要".
  it('what a salesperson logs as sold counts for Carres; 2990’s is its ERP orders’ alone, none where it has none, and its visits stay', () => {
    const days = { from: '2026-12-14', to: TODAY }
    const unread = outletsOf(withErp(toReportData(RAW, NOW), { ...sampleOrders(), orders: [] }), RAW.branches, { ...ALL, gaps: [] })
    const [kj, pj] = ['CKJ', 'PJ'].map(id => pathOf(unread.filter(o => o.id === id), days))
    expect([pj.sales, pj.orders, pj.visits]).toEqual([0, 0, pathOf(at('PJ'), days).visits])
    expect(pj.visits).toBeGreaterThan(0)
    expect(kj.sales).toBeGreaterThan(0)
    expect(kj.sales).toBe(pathOf(at('CKJ'), days).sales)
  })
  // The owner, 2026-12-30, of Kelana Jaya's four brands: "他们现在整合，但也需要分开看".
  it('a showroom’s brands apart add up to it, one brand however it is written', () => {
    const kj = at('CKJ')[0], pj = at('PJ')[0]
    expect(kj.parts!.length).toBeGreaterThan(1)
    expect(new Set(kj.parts!.map(p => p.name)).size).toBe(kj.parts!.length)
    const [all, sum] = [pathOf([kj], ALL), kj.parts!.map(p => pathOf([p], ALL))]
    for (const k of ['spend', 'lead', 'inq', 'asked', 'visits', 'ads', 'organic', 'came', 'meta', 'orders', 'sales', 'blank'] as const) expect(sum.reduce((n, p) => n + p[k], 0), k).toBeCloseTo(all[k], 1)
    expect(kj.parts!.map(p => p.name)).toContain('Carres')
    expect(pj.parts).toBeUndefined()
  })
  it('sums what they are, never a rate of rates', () => {
    const days = { from: '2026-12-01', to: '2026-12-20' }
    const [a, b, both] = [pathOf(at('CKJ'), days), pathOf(at('PJ'), days), pathOf([...at('CKJ'), ...at('PJ')], days)]
    expect(both.sales).toBeCloseTo(a.sales + b.sales, 2)
    expect(both.inq).toBe(a.inq + b.inq)
    expect(FIGURES.aov.of(both, 20)).toBeCloseTo((a.sales + b.sales) / (a.orders + b.orders), 6)
  })
})

describe('the inquiries of a showroom', () => {
  const one = (sheetInq: { b: string; day: string; n: number }[], chats: string[], gaps: { b: string; since: string; until: string }[] = []) => {
    const lv = chats.map((day, i) => ({ id: `c${i}`, channel: 'messenger', brandId: null, ad: 'a', name: 'Somebody', phone: null, phoneState: null, createdAt: `${day}T02:00:00Z`, outletId: 'o2', agent: '', repAt: null, repBy: '', crAt: null, appt: null, apptAt: null, shown: null, cameAt: null, closedAt: null, sale: null, lostAt: null }))
    const raw = { ...RAW, crm: [], visits: [], lv, sheetInq, spend: ['2026-10-10', '2026-11-10', '2026-12-10'].map(day => ({ a: '12', day, amt: 100 })) }
    return outletsOf(toReportData(raw, NOW), RAW.branches, { ...ALL, gaps }).filter(o => o.id === 'PJ')
  }
  it('come from one count a month — its sheet’s or Meta’s, else Lead View’s chats — so the bars add up to the tile', () => {
    const pj = one([{ b: 'PJ', day: '2026-11-03', n: 9 }, { b: 'PJ', day: '2026-12-04', n: 5 }], ['2026-10-02', '2026-10-09', '2026-11-04', '2026-12-04'])
    const months = [['2026-10-01', '2026-10-31'], ['2026-11-01', '2026-11-30'], ['2026-12-01', TODAY]].map(([from, to]) => pathOf(pj, { from, to }).inq)
    // October has nobody's count but the chats; the November chat is one of Meta's nine.
    expect(months).toEqual([2, 9, 5])
    expect(pathOf(pj, ALL).inq).toBe(16)
    // A day of November without any is none, whatever the chats say: its month is counted elsewhere.
    expect(pathOf(pj, { from: '2026-11-04', to: '2026-11-04' }).inq).toBe(0)
  })
  it('of days Meta did not answer for are not known, and neither their money nor their visits are in a rate over inquiries', () => {
    const pj = one([{ b: 'PJ', day: '2026-12-04', n: 5 }], ['2026-11-04'], [{ b: 'PJ', since: '2026-11-01', until: '2026-11-30' }, { b: 'CKJ', since: '2026-12-01', until: '2026-12-02' }])
    const all = pathOf(pj, { from: '2026-11-01', to: TODAY })
    expect(all).toMatchObject({ spend: 216, lead: 108, inq: 5, asked: 5, unsaid: 30 })
    // Twice as dear if November's money stood over December's inquiries alone.
    expect(FIGURES.cpl.of(all, 50)).toBeCloseTo(108 / 5, 6)
    const november = pathOf(pj, { from: '2026-11-01', to: '2026-11-30' })
    expect([FIGURES.inq.of(november, 30), FIGURES.cpl.of(november, 30), FIGURES.vr.of(november, 30), FIGURES.spend.of(november, 30)]).toEqual([null, null, null, 108])
    // Held against days that are not whole, the inquiries say nothing, nor does what is worked out from them.
    const december = pathOf(pj, { from: '2026-12-01', to: TODAY })
    expect([...(['inq', 'cpl', 'vr'] as const).map(k => movedOf(k, december, 20, all, 50)), movedOf('spend', december, 20, all, 50)?.word]).toEqual([null, null, null, '50%'])
    expect(outletRows([{ ...pj[0], days: [] }], { from: '2026-11-01', to: '2026-11-30' })).toEqual([])
  })
})
// 27 Dec 2026, the user: Meta was busy — "缺 platform 就写明，不显示升跌 %".
describe('a rate over inquiries, one outlet’s missing', () => {
  const [NOV, DEC] = [{ from: '2026-11-01', to: '2026-11-20' }, { from: '2026-12-01', to: TODAY }]
  const shop = (id: string, inq: number, visits: number, unsaid: Outlet['unsaid'] = [], unspent: Outlet['unspent'] = []): Outlet =>
    ({ id, name: id, brand: { code: id, name: id }, also: [], unsaid, unspent, late: null, days: [NOV, DEC].map(d => [d.from, 1000, 1000, inq, inq, visits, 0, 0, 0, inq, visits, 0]) })
  const moves = (l: Outlet[]) => (['inq', 'cpl', 'vr'] as const).map(k => movedOf(k, pathOf(l, DEC), 20, pathOf(l, NOV), 20))
  it('is of the others alone: it neither rises nor falls, and says whose part it is without', () => {
    // The same money, inquiries and visits in both: it said CPL ↑ 450% and visit rate ↑ 40.9 pts.
    const l = [shop('IR', 10, 5), shop('PJ', 100, 5, [DEC])]
    expect(moves(l)).toEqual([null, null, null])
    expect(moves([shop('IR', 10, 5), shop('PJ', 100, 5, [NOV])])).toEqual([null, null, null])
    expect((['inq', 'cpl', 'vr', 'spend', 'visits'] as const).map(k => notWhole(k, pathOf(l, DEC)))).toEqual([true, true, true, false, false])
    expect((['inq', 'cpl', 'vr'] as const).map(k => lessOf(k, l, DEC, TODAY))).toEqual(['without PJ', 'without PJ', 'without PJ'])
    expect((['inq', 'cpl', 'vr', 'spend'] as const).map(k => unknownWord(k, pathOf(l, DEC)))).toEqual([...Array(3).fill('Meta did not say how many asked in these days'), null])
  })
  it('what one cost names the days without inquiries and those without ad spend, an outlet once', () => {
    const day = { from: '2026-12-05', to: '2026-12-05' }
    expect(lessOf('cpl', [shop('IR', 10, 5, [], [DEC]), shop('PJ', 100, 5, [DEC], [day])], DEC, TODAY)).toBe('without IR and PJ')
    expect(lessOf('cpl', [shop('PJ', 100, 5, [{ from: '2026-12-08', to: '2026-12-08' }], [day])], DEC, TODAY)).toBe(`without ${sayDays({ from: '2026-12-05', to: '2026-12-08' }, TODAY)}`)
    expect(lessOf('vr', [shop('PJ', 100, 5, [], [DEC])], DEC, TODAY)).toBe('without ')
  })
})
// 1 Jan 2027, the owner: "visit rate = 广告来的 visit ÷ 广告的 inquiries；closing rate = 成交 ÷ 全部到店的 visit". Facebook and Instagram are
// ads; XHS, Google and WhatsApp are not, for nobody counts their inquiries.
describe('the visit rate is of the ads alone', () => {
  const DEC = { from: '2026-12-01', to: TODAY }
  const chat = (id: string, channel: string, ad = '', over: object = {}) => ({ id, channel, brandId: null, ad, name: 'Somebody', phone: null, phoneState: null, createdAt: '2026-12-02T02:00:00Z', outletId: 'o2', agent: '', repAt: null, repBy: '', crAt: null, appt: null, apptAt: null, shown: null, cameAt: null, closedAt: null, sale: null, lostAt: null, ...over })
  const visit = (i: number, source: string, over: object = {}) => ({ id: `v${i}`, outletId: 'o2', visitOn: '2026-12-05', name: 'Somebody', phone: null, salesPerson: null, brand: null, source, products: null, status: 'follow_up', purchaseOn: null, orderNo: null, sales: null, contactId: null, updatedAt: null, ...over })
  const read = (over: object) => {
    const raw = { ...RAW, crm: [], lv: [], spend: [], visits: [], sheetInq: [{ b: 'PJ', day: '2026-12-04', n: 20 }], ...over }
    const data = toReportData(raw, NOW)
    const v = buildView(data, { ...DEFAULT_STATE, screen: 'branch', branch: 'PJ', period: 'custom', cFrom: DEC.from, cTo: DEC.to }, viewerFrom(RAW.scope, { name: '', title: '' }, true))
    return { path: (id: string) => pathOf(outletsOf(data, RAW.branches, { ...ALL, gaps: [] }).filter(o => o.id === id), DEC), report: new Map(v.kpis.map(k => [k.label, k])) }
  }
  const SOURCES = ['facebook', 'facebook', 'facebook', 'instagram', 'organic', 'organic', 'xhs', 'google', 'whatsapp', 'referral']
  it('everybody who came is counted, and only who an ad brought is in the rate', () => {
    const { path, report } = read({ visits: SOURCES.map((x, i) => visit(i, x, i < 5 ? { status: 'close_sales', purchaseOn: '2026-12-05', sales: 100 } : {})) })
    const p = path('PJ')
    expect([p.visits, p.ads, p.organic, FIGURES.visits.how!(p, 20)]).toEqual([10, 4, 2, 'Ads 4 · Organic 2 · Other 4'])
    expect([FIGURES.vr.of(p, 20), FIGURES.vr.how!(p, 20)]).toEqual([4 / 20, '4 visits from ads ÷ 20 inquiries from ads'])
    // What closed is of everybody who came, as before.
    expect(FIGURES.cv.of(p, 20)).toBe(5 / 10)
    // The report says the same.
    expect([report.get('Visits')!.value, report.get('Visit rate')!.value, report.get('Visit rate')!.help]).toEqual(['10', '20.0%', expect.stringContaining('4 visits from ads ÷ 20 inquiries from ads = 20.0%')])
    expect(report.get('Visits')!.help).toContain('10 = 4 from Facebook / Instagram + 6 from elsewhere')
  })
  it('a visit goes by the Source that was written, never by the chat its number is found in', () => {
    const lv = [chat('a', 'messenger', 'ad1'), chat('b', 'whatsapp'), chat('c', 'messenger', 'ad1', { cameAt: '2026-12-06T02:00:00Z' })]
    const { path, report } = read({ lv, visits: [visit(1, 'organic', { contactId: 'a' }), visit(2, 'facebook', { contactId: 'b' })] })
    // The third has no line in the log: Customer Service marked that they came, and its chat is all there is to go by.
    const p = path('PJ')
    expect([p.visits, p.ads, p.organic]).toEqual([3, 2, 1])
    expect(report.get('Visits')!.help).toContain('3 = 2 from Facebook / Instagram + 1 from elsewhere')
  })
  it('a month nobody counted for it goes by its own chats, those of Facebook and Instagram', () => {
    const { path, report } = read({ sheetInq: [], lv: [chat('a', 'messenger'), chat('b', 'instagram'), chat('c', 'whatsapp')], visits: [visit(1, 'facebook'), visit(2, 'xhs')] })
    const p = path('PJ')
    // Who walked in from XHS is an inquiry too, as before, and none of an ad's.
    expect([p.inq, p.meta, FIGURES.vr.of(p, 20)]).toEqual([4, 2, 1 / 2])
    expect(report.get('Visit rate')!.value).toBe('50.0%')
  })
  it('a team’s: who kept an appointment, by how they first wrote — an ad, a form or Messenger, or WhatsApp with none', () => {
    const asked = (i: number, channel: string, ad: string, kept: boolean) => ({ id: `c${i}`, brand: 'dc', channel, ad, form: '', name: 'Somebody', phone: null, status: 'new', amount: null, agent: '', createdAt: '2026-12-02T02:00:00Z', repAt: null, repBy: '', crAt: null, wonAt: null, apAt: kept ? '2026-12-06T02:00:00Z' : null, apState: kept ? 'attended' : null })
    const { path } = read({ crm: [asked(1, 'whatsapp', 'x', true), asked(2, 'whatsapp', 'x', false), asked(3, 'messenger', '', false), asked(4, 'whatsapp', 'x', false), asked(5, 'whatsapp', '', true), asked(6, 'whatsapp', '', false)] })
    const p = path('DC')
    expect([p.inq, p.meta, p.visits, FIGURES.visits.how!(p, 20), FIGURES.vr.of(p, 20)]).toEqual([6, 4, 2, 'Ads 1 · Other 1', 1 / 4])
  })
})
describe('the ad spend of a team', () => {
  const raw = { ...RAW, crm: [], visits: [], lv: [], sheetInq: [], spend: ['2026-11-20', '2026-12-10'].map(day => ({ a: '13', day, amt: 100 })) }
  const dc = (over: object = {}) => outletsOf(toReportData(raw, NOW), RAW.branches, { ...ALL, gaps: [], ...over }).filter(o => o.id === 'DC')
  const [NOV, DEC] = [{ from: '2026-11-01', to: '2026-11-20' }, { from: '2026-12-01', to: TODAY }]
  it('of a day nobody has it of is named, and nothing that stands on it is held against the days before', () => {
    const [now, was] = [DEC, NOV].map(d => pathOf(dc({ unspent: [{ b: 'DC', since: TODAY, until: TODAY }, { b: 'IR', since: '2026-12-01', until: TODAY }] }), d))
    expect([now.unspent, was.unspent, FIGURES.spend.of(now, 20)]).toEqual([1, 0, 108])
    expect((['spend', 'roas', 'cpl', 'pv', 'cpa', 'cost', 'day', 'inq', 'sales'] as const).map(k => notWhole(k, now))).toEqual([true, true, true, true, true, true, true, false, false])
    expect([movedOf('spend', now, 20, was, 20), movedOf('spend', was, 20, now, 20)]).toEqual([null, null])
    expect(lessOf('spend', dc({ unspent: [{ b: 'DC', since: TODAY, until: TODAY }] }), DEC, TODAY)).toBe(`without ${sayDays({ from: TODAY, to: TODAY })}`)
    expect(lessOf('spend', dc({ unspent: [{ b: 'DC', since: '2026-12-01', until: TODAY }] }), DEC, TODAY)).toBe('without Dreamcrafter')
  })
  it('that nobody has at all is not known, never nought', () => {
    const today = pathOf(dc({ unspent: [{ b: 'DC', since: TODAY, until: TODAY }] }), { from: TODAY, to: TODAY })
    expect([FIGURES.spend.of(today, 1), FIGURES.day.of(today, 1), FIGURES.roas.of(today, 1)]).toEqual([null, null, null])
    expect(FIGURES.spend.of(pathOf(dc(), { from: TODAY, to: TODAY }), 1)).toBe(0)
  })
  it('as Meta said it before has its hour', () => {
    expect([dc()[0].late, dc({ late: [{ b: 'DC', at: 7 }] })[0].late]).toEqual([null, 7])
  })
})
it('says apart whether 2990’s orders are not this person’s to see or were not read', () => {
  expect([noOrders(null), noOrders('42501'), noOrders('57014')]).toEqual([null, '2990’s orders are not open to your account.', '2990’s orders could not be read. Try again in a moment.'])
})

describe('the teams', () => {
  // Days, a month, and months: whose customers they are is the CRM's to say, whatever Meta or a sheet counts.
  it.each([['IR', '2026-12-01', '2026-12-20'], ['DC', '2026-11-01', '2026-11-30'], ['DC', '2026-10-05', '2026-12-13'], ['IR', '2026-12-20', '2026-12-20']])('%s has as many inquiries as on the report, %s to %s', (id, from, to) => {
    expect(pathOf(at(id), { from, to }).inq).toBe(showroom(id, from, to).get('Leads'))
  })
  it('a form filled in is an inquiry, one an ad paid for; what Meta counts beside it is no more of them', () => {
    const one = { id: 'f1', brand: 'dc', channel: 'whatsapp', ad: '', form: 'crm', name: 'Somebody', phone: null, status: 'new', amount: null, agent: '', createdAt: '2026-12-05T02:00:00Z', repAt: null, repBy: '', crAt: null, wonAt: null, apAt: null, apState: null }
    const raw = { ...RAW, crm: [one, { ...one, id: 'f2', form: '' }], spend: [{ a: '13', day: '2026-12-05', amt: 100 }], sheetInq: [{ b: 'DC', day: '2026-12-05', n: 1, a: '13' }] }
    const [dc] = outletsOf(toReportData(raw, NOW), RAW.branches, { ...ALL, gaps: [] }).filter(o => o.id === 'DC')
    const path = pathOf([dc], { from: '2026-12-01', to: TODAY })
    // Two asked; one of them came by the form, which the ad paid for.
    expect([path.inq, path.asked]).toEqual([2, 1])
    expect(FIGURES.cpl.of(path, 20)).toBeCloseTo(108, 6)
  })
  it('a deal counts on its day however long ago the customer first wrote, and only the days asked are handed over', () => {
    const days = { from: '2026-12-01', to: TODAY }
    const [dc] = outletsOf(D, RAW.branches, { ...days, gaps: [] }).filter(o => o.id === 'DC')
    const won = RAW.crm.filter(c => c.brand === 'dc' && c.wonAt && c.wonAt.slice(0, 10) >= days.from && c.wonAt.slice(0, 10) <= days.to)
    expect(won.some(c => c.createdAt < days.from)).toBe(true)
    expect(pathOf([dc], days).orders).toBe(won.length)
    expect(dc.days.every(d => d[0] >= days.from)).toBe(true)
    expect(pathOf([dc], days)).toEqual(pathOf(at('DC'), days))
  })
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
    const quiet: Outlet = { ...outlets[0], id: 'Q', days: [['2026-10-01', 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0]] }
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
    expect(JSON.stringify({ outlets, sellers: sellersOf(RAW.visits, BRANCHES, ALL) })).not.toContain('Somebody')
  })
})

describe('the salespeople', () => {
  const sellers = sellersOf(RAW.visits, RAW.branches, ALL)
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
