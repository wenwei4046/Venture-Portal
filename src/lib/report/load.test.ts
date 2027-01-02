import { describe, expect, it } from 'vitest'
import { agg, avgReply, buildView } from './engine'
import { brandOfAccount, crmPlatform, crmStatus, lvStatus, platformOfSource, toReportData, viewerFrom, type RawReport } from './load'
import { stateFromQuery, stateToQuery } from './url'
import { DEFAULT_STATE, type ReportState } from './model'

// 2026-12-10 15:00 MYT
const NOW = Date.parse('2026-12-10T07:00:00Z')

const branch = (over: Partial<RawReport['branches'][number]>): RawReport['branches'][number] => ({
  id: 'X', name: 'X', kind: '', type: 'Showroom', color: '#000', portal: 'Google Sheet', crmBrand: null, outletIds: [], handsTo: [],
  adAccounts: [], brands: [], erpBranch: '', sheetUrl: '', isNew: false, addedOn: null, ...over,
})

const RAW: RawReport = {
  scope: { all: true, marketing: false, branches: ['IR', 'CKJ', 'LV'] },
  branches: [
    branch({ id: 'IR', type: 'Revenue Team', portal: 'IR CRM', crmBrand: 'conts', adAccounts: ['a1'] }),
    branch({ id: 'CKJ', outletIds: ['o1'], adAccounts: ['a2'], brands: ['Carress', '2990\'s Mini'] }),
    branch({ id: 'LV', type: 'Lead generation', portal: 'Lead View', handsTo: ['CKJ'] }),
  ],
  outlets: [{ id: 'o1', name: 'Carress Kelana Jaya' }],
  lvBrands: [{ id: 'br1', name: 'Carress' }],
  accounts: [{ id: 'a1', name: 'IR@The Conts' }, { id: 'a2', name: 'Carres KJ I' }],
  spend: [{ a: 'a1', day: '2026-12-09', amt: 100 }, { a: 'a2', day: '2026-12-10', amt: 50 }],
  crm: [{
    id: 'c1', brand: 'conts', channel: 'whatsapp', ad: 'ad1', form: '', name: 'Ali', phone: '0123', status: 'won', amount: 5000,
    agent: 'Mei', createdAt: '2026-12-08T02:00:00Z', repAt: '2026-12-08T02:05:00Z', repBy: 'Mei', crAt: '2026-12-08T03:00:00Z',
    wonAt: '2026-12-09T02:00:00Z', apAt: '2026-12-08T06:00:00Z', apState: 'attended',
  }],
  lv: [{
    id: 'l1', channel: 'messenger', brandId: 'br1', ad: '', name: 'Siti', phone: null, phoneState: 'detected', createdAt: '2026-12-09T23:00:00Z',
    outletId: 'o1', agent: '', repAt: null, repBy: '', crAt: null, appt: null, apptAt: '2026-12-11T04:00:00Z', shown: null,
    cameAt: null, closedAt: null, sale: null, lostAt: null,
  }],
  visits: [
    { id: 'v1', outletId: 'o1', visitOn: '2026-12-10', name: 'Siti', phone: '011', salesPerson: 'Ken', brand: 'Carress', source: 'facebook',
      products: 'Sofa', status: 'close_sales', purchaseOn: '2026-12-10', orderNo: 'SO1', sales: 3000, contactId: 'l1', updatedAt: '2026-12-10T06:00:00Z' },
    { id: 'v2', outletId: 'o1', visitOn: '2026-12-09', name: 'Walk', phone: null, salesPerson: 'Ken', brand: null, source: null,
      products: null, status: 'follow_up', purchaseOn: null, orderNo: null, sales: null, contactId: null, updatedAt: '2026-12-09T06:00:00Z' },
  ],
  pending: [],
  earliest: '2026-06-01',
}

describe('the report reader (report_read → leads and spend)', () => {
  const D = toReportData(RAW, NOW)

  it('a CRM customer: its branch by brand, minutes to the first reply, won with its amount and purchase day', () => {
    const l = D.leads.find((x) => x.id === 'c1')!
    expect(l).toMatchObject({ b: 'IR', p: 'fb', d: 2, frt: 5, rep: true, cr: true, won: true, amt: 5000, pd: 1, show: true, st: 'won' })
    expect(l.chatUrl).toBe('/member?page=account&view=crm&chat=c1')
  })

  it('a Lead View chat counts once on Lead View (handed to its showroom) and once on the showroom, where its upload decides the sale', () => {
    const lv = D.leads.find((x) => x.id === 'l1')!
    expect(lv).toMatchObject({ b: 'LV', to: 'CKJ', ap: true, won: false, st: 'appt', phc: true, d: 0, brand: 'Carress' })
    const sr = D.leads.find((x) => x.id === 'l1@CKJ')!
    expect(sr).toMatchObject({ b: 'CKJ', won: true, amt: 3000, show: true, st: 'won', agent: 'Ken', product: 'Sofa' })
  })

  it('an uploaded row no chat claims is the showroom\'s own walk-in', () => {
    expect(D.leads.find((x) => x.id === 'v2')).toMatchObject({ b: 'CKJ', p: 'walk', show: true, won: false, st: 'follow', d: 1 })
    expect(D.leads.find((x) => x.id === 'v1')).toBeUndefined()
  })

  it('spend goes to the branch listing the account, with its brand', () => {
    expect(D.spend).toEqual([
      { d: 1, b: 'IR', p: 'fb', a: 100, brand: null },
      { d: 0, b: 'CKJ', p: 'fb', a: 50, brand: 'Carress' },
    ])
  })

  it('the upload summary: rows, matched, walk-ins, rows that need attention first', () => {
    expect(D.imports.CKJ).toMatchObject({ rows: 2, matched: 1, walk: 1, issues: 1, when: '2026-12-10T06:00:00Z' })
    expect(D.imports.CKJ.sample[0]).toMatchObject({ name: 'Walk', match: 'No phone', tone: 'bad' })
  })

  it('the office day, the calendar\'s first day, a showroom\'s outlets', () => {
    expect(D.today).toBe('2026-12-10')
    expect(D.earliest).toBe('2026-06-01')
    expect(D.branches.find((b) => b.id === 'CKJ')?.outlets).toEqual([{ id: 'o1', name: 'Carress Kelana Jaya' }])
    expect(D.branches.find((b) => b.id === 'LV')?.leadgen).toBe(true)
  })
})

describe('Avg reply, as the CRM Insight counts it (2026-12-10, the owner: "B 改成和 CRM 一样")', () => {
  const D = toReportData({
    ...RAW,
    replies: {
      crm: [
        { day: '2026-12-09', brand: 'conts', p: 'wa', by: 'Mei', n: 3, m: 300 },
        { day: '2026-12-10', brand: 'conts', p: 'fb', by: 'Ken', n: 1, m: 20 },
        { day: '2026-12-10', brand: 'nobody', p: 'fb', by: 'X', n: 9, m: 9 },
      ],
      lv: [{ day: '2026-12-10', outletId: 'o1', p: 'ig', by: 'Ann', n: 2, m: 10 }],
    },
  }, NOW)

  it('each day\'s replies go to their branch — a Lead View chat\'s to Lead View and its outlet\'s showroom', () => {
    expect(D.replies?.map((r) => [r.b, r.d, r.p, r.agent, r.n, r.m])).toEqual([
      ['IR', 1, 'wa', 'Mei', 3, 300], ['IR', 0, 'fb', 'Ken', 1, 20], ['LV', 0, 'ig', 'Ann', 2, 10], ['CKJ', 0, 'ig', 'Ann', 2, 10],
    ])
  })

  it('the average is every wait summed ÷ every reply — not each lead\'s first reply', () => {
    const ir = D.replies!.filter((r) => r.b === 'IR')
    expect(avgReply(ir)).toBe(80)
    const leads = D.leads.filter((l) => l.b === 'IR')
    expect(agg(leads, [], 15, ir).frt).toBe(80)
    expect(agg(leads, [], 15, []).frt).toBe(0)
    // Data read before replies were sent: each lead's first reply, as before.
    expect(agg(leads, [], 15).frt).toBe(5)
    expect(toReportData(RAW, NOW).replies).toBeUndefined()
  })
})

describe('the trend follows the period chosen (2026-12-10, the owner: "时间线应该是我选取的时间的数据图才对")', () => {
  const D = toReportData(RAW, NOW)
  const V = viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })
  const view = (period: ReportState['period'], cFrom = '', cTo = '') => buildView(D, { ...DEFAULT_STATE, screen: 'overview', period, cFrom, cTo }, V)
  it('two weeks or less: one bar a day, the period\'s days only', () => {
    const v = view('7')
    expect(v.trendTitle).toBe('Leads per day')
    expect(v.trend.map((t) => t.label)).toEqual(['4 Dec', '5 Dec', '6 Dec', '7 Dec', '8 Dec', '9 Dec', '10 Dec'])
    expect(v.trend.find((t) => t.label === '8 Dec')?.n).toBe(1)
  })
  it('a custom 1–10 Dec: per day; 30 days: Monday weeks, the first cut at the period\'s start', () => {
    expect(view('custom', '2026-12-01', '2026-12-10').trend).toHaveLength(10)
    const w = view('30')
    expect(w.trendTitle).toBe('Leads per week')
    expect(w.trend.map((t) => t.label)).toEqual(['11 Nov', '16 Nov', '23 Nov', '30 Nov', '7 Dec'])
  })
  it('a showroom: Won on the day they bought, adding up to the Orders card; Inquiry date keeps the day they asked', () => {
    const S = toReportData({ ...RAW, visits: [RAW.visits[0],
      { ...RAW.visits[0], id: 'v5', contactId: null, source: 'xhs', visitOn: '2026-11-28', purchaseOn: '2026-12-07', orderNo: 'SO5' }] }, NOW)
    const at = (salesBy: ReportState['salesBy']) => buildView(S, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: '7', salesBy }, V)
    const won = (v: ReturnType<typeof at>) => v.trend.filter((t) => t.w !== '0%').map((t) => t.label + ' ' + t.title.split(', ')[1])
    expect(won(at('purchase'))).toEqual(['7 Dec 1 won', '10 Dec 1 won'])
    expect(at('purchase').kpis.find((k) => k.key === 'won')?.value).toBe('2')
    // Bought on a day nobody asked: a green bar as tall as the deals.
    expect(at('purchase').trend.find((t) => t.label === '7 Dec')).toMatchObject({ n: 0, w: '100%', h: '88%' })
    expect(won(at('inquiry'))).toEqual(['10 Dec 1 won'])
  })
  it('a showroom\'s sales: its sheet\'s to 13 Dec 2026, its ERP orders from 14 Dec on, however many older ones are missing', () => {
    const o = (id: string, day: string, total: number, venue = 'ckj  Showroom') => ({ id, day, venue, state: null, by: 'Ana', total, lines: [] })
    const S = toReportData({ ...RAW, visits: [...RAW.visits,
      { ...RAW.visits[0], id: 'v6', contactId: null, source: 'xhs', visitOn: '2026-12-14', purchaseOn: '2026-12-14', orderNo: 'SO6', sales: 900 }] }, Date.parse('2026-12-16T04:00:00Z'))
    const at = (cFrom: string, cTo = '2026-12-16') => buildView({ ...S, branches: S.branches.map((b) => (b.id === 'CKJ' ? { ...b, name: 'CKJ Showroom' } : b)),
      erp: { missing: 399, lastAt: null, orders: [o('1', '2026-12-13', 7000), o('2', '2026-12-14', 3000), o('3', '2026-12-15', 1000), o('4', '2026-12-15', 0), o('5', '2026-12-15', 9000, 'Fair')] } },
    { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom, cTo }, V)
    const card = (v: ReturnType<typeof at>, k: string) => v.kpis.find((x) => x.key === k)!
    const own = at('2026-12-14'), mixed = at('2026-12-08'), old = at('2026-12-08', '2026-12-13')
    expect([card(own, 'won').value, card(own, 'rev').value, card(own, 'aov').value]).toEqual(['2', 'RM 4,000', 'RM 2,000'])
    expect([own.byErp, own.showSalesBy]).toEqual([true, false])
    expect([card(mixed, 'won').value, card(mixed, 'rev').value]).toEqual(['3', 'RM 7,000'])
    expect(card(mixed, 'rev').help).toContain('Google Sheet to 13 Dec, its orders in the ERP (delivery included) from 14 Dec')
    expect([mixed.byErp, mixed.showSalesBy]).toEqual([false, true])
    expect([card(old, 'won').value, card(old, 'rev').value]).toEqual(['1', 'RM 3,000'])
    expect(own.topAgents[0]).toMatchObject({ name: 'Ana', won: '2' })
  })
  it('beyond 14 weeks: months', () => {
    const m = view('custom', '2026-06-01', '2026-12-10')
    expect(m.trendTitle).toBe('Leads per month')
    expect(m.trend.map((t) => t.label)).toEqual(['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
  })
})

describe('the small rules', () => {
  it('platforms and statuses', () => {
    expect(platformOfSource('Instagram')).toBe('ig')
    expect(platformOfSource(null)).toBe('walk')
    expect(crmPlatform({ channel: 'whatsapp', ad: '', form: '' })).toBe('wa')
    expect(crmPlatform({ channel: 'messenger', ad: '', form: '' })).toBe('fb')
    expect(crmStatus({ status: 'new', repAt: null, crAt: null })).toBe('needs')
    expect(crmStatus({ status: 'new', repAt: 'x', crAt: null })).toBe('cold')
    expect(lvStatus({ closedAt: null, lostAt: 'x', apptAt: 'y', repAt: null, crAt: null })).toBe('lost')
  })
  it('an ad account\'s brand is the longest brand its name starts with', () => {
    expect(brandOfAccount('2990\'s Mini@Kelana Jaya', ['Carress', '2990\'s Mini'])).toBe('2990\'s Mini')
    expect(brandOfAccount('Couch Factory', ['Carress'])).toBeNull()
  })
  it('who sees what', () => {
    expect(viewerFrom({ all: true, marketing: false, branches: [] }, { name: 'A', title: 'T' }).screens).toContain('settings')
    expect(viewerFrom({ all: false, marketing: true, branches: [] }, { name: 'A', title: 'T' }).screens).not.toContain('team')
    const m = viewerFrom({ all: false, marketing: false, branches: ['PJ'] }, { name: 'A', title: 'T' })
    expect(m.scope).toEqual(['PJ'])
    expect(m.screens).not.toContain('overview')
  })
  it('the address round-trips, and refuses what it does not know', () => {
    const st = { ...DEFAULT_STATE, screen: 'branch' as const, branch: 'PJ', period: 'custom' as const, cFrom: '2026-11-01', cTo: '2026-12-10', month: 2 }
    const q = stateToQuery(st)
    expect(q).toBe('?s=branch&b=PJ&p=custom&from=2026-11-01&to=2026-12-10&m=2')
    expect(stateFromQuery(Object.fromEntries(new URLSearchParams(q)), DEFAULT_STATE)).toEqual(st)
    expect(stateFromQuery({ s: 'admin', b: '<x>', p: '9', from: 'x', m: '9' }, DEFAULT_STATE)).toEqual(DEFAULT_STATE)
  })
})

describe('a showroom’s inquiries (2026-12-10, the owner: every Lead View chat + the sheet’s visitors not from Facebook)', () => {
  const visit = (id: string, source: string | null, visitOn = '2026-12-09') => ({
    id, outletId: 'o1', visitOn, name: id, phone: '01' + id, salesPerson: 'Ken', brand: null, source, products: null,
    status: 'follow_up', purchaseOn: null, orderNo: null, sales: null, contactId: null, updatedAt: '2026-12-09T06:00:00Z',
  })
  const R: RawReport = { ...RAW, visits: [...RAW.visits, visit('fb1', 'facebook'), visit('fb2', 'facebook'), visit('x1', 'xhs')] }
  const D = toReportData(R, NOW)

  it('a Facebook visitor no chat matches is a visit, not a second inquiry; a walk-in or Xiaohongshu visitor is both', () => {
    expect(D.leads.find((x) => x.id === 'fb1')).toMatchObject({ p: 'fb', show: true, inq: false })
    expect(D.leads.find((x) => x.id === 'x1')?.inq).toBeUndefined()
    expect(D.leads.find((x) => x.id === 'v2')?.inq).toBeUndefined()
  })

  it('Online inquiry = 1 chat + 2 visitors not from Facebook; visits count all 5; the hover writes it out', () => {
    const V = viewerFrom(R.scope, { name: 'P', title: 'Principal' })
    const v = buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' }, V)
    const k = (key: string) => v.kpis.find((x) => x.key === key)!
    expect(k('n').value).toBe('3')
    expect(k('show').value).toBe('5')
    expect(k('n').help).toContain('3 = 1 Lead View chats + 2 visitors on the sheet not from Facebook')
    expect(k('n').help).toContain('2 Facebook visitors whose phone matches no chat count as visits')
    expect(k('vr').help).toContain('visits from ads ÷ 1 inquiries from ads')
    expect(agg(D.leads.filter((l) => l.b === 'CKJ'), [], 30).n).toBe(3)
  })
})

describe('until Lead View gets Instagram, a showroom’s inquiries are its sheet’s PM (2026-12-10, the owner: "那先照着sheet")', () => {
  const R: RawReport = { ...RAW, sheetInq: [{ b: 'CKJ', day: '2026-12-08', n: 20 }, { b: 'CKJ', day: '2026-12-09', n: 23 }] }
  const D = toReportData(R, NOW)
  const V = viewerFrom(R.scope, { name: 'P', title: 'Principal' })
  const v = buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' }, V)
  const k = (key: string) => v.kpis.find((x) => x.key === key)!

  it('Online inquiry = the PM of the period; visit rate and CPL divide by it; the hover says where it comes from', () => {
    expect(D.sheetInq).toEqual([{ d: 2, b: 'CKJ', n: 20 }, { d: 1, b: 'CKJ', n: 23 }])
    expect(k('n').value).toBe('43')
    expect(k('n').help).toContain('from Meta')
    expect(k('vr').help).toContain('visits from ads ÷ 43 inquiries from ads')
    expect(k('cplS').help).toContain('÷ 43 inquiries')
    expect(v.trend.reduce((t, b) => t + b.n, 0)).toBe(43) // the bars add up to the card
  })
})

describe('a sheet whose PM is 0 for the whole period has not been filled', () => {
  it('Lead View’s count stands', () => {
    const R: RawReport = { ...RAW, sheetInq: [{ b: 'CKJ', day: '2026-12-08', n: 0 }, { b: 'CKJ', day: '2026-12-09', n: 0 }] }
    const v = buildView(toReportData(R, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' },
      viewerFrom(R.scope, { name: 'P', title: 'Principal' }))
    expect(v.kpis.find((x) => x.key === 'n')?.value).toBe('2')
  })
})

describe('a showroom’s two spend cards carry 8% SST (2026-12-10, the owner: "Total ad spend & Avg daily ad spend 也把sst吧")', () => {
  it('Total ad spend and Avg daily with SST; the hover shows the working', () => {
    const v = buildView(toReportData(RAW, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' },
      viewerFrom(RAW.scope, { name: 'P', title: 'Principal' }))
    const k = (key: string) => v.kpis.find((x) => x.key === key)!
    expect(v.kpis[0].label).toBe('Total sales')
    expect(k('spT').value).toBe('RM 54')
    expect(k('spT').help).toContain('× 1.08 = RM 54.00')
    expect(k('spd').help).toContain('÷ 10 days = RM 5.40')
  })
})

describe('a showroom’s CPL counts Lead funnel spend only (2026-12-10, the owner: "改成只用 Lead funnel")', () => {
  it('the sheet’s branding is left out of the CPL, still in Total ad spend', () => {
    const R: RawReport = { ...RAW, spend: [...RAW.spend, { a: 'sheet:CKJ', day: '2026-12-10', amt: 10 }], sheetInq: [{ b: 'CKJ', day: '2026-12-09', n: 4 }] }
    const D = toReportData(R, NOW)
    expect(D.spend.find((x) => x.a === 10)).toMatchObject({ b: 'CKJ', br: true })
    const v = buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' }, viewerFrom(R.scope, { name: 'P', title: 'Principal' }))
    const k = (key: string) => v.kpis.find((x) => x.key === key)!
    expect(k('spT').help).toContain('RM 60.00 × 1.08')
    expect(k('cplS').value).toBe('RM 13.50')
    expect(k('cplS').help).toContain('Lead funnel RM 50.00 (RM 60.00 less branding RM 10.00) × 1.08 ÷ 4')
  })
})

describe('a showroom’s ROAS, Ad cost % and CPA from the cards’ own figures (2026-12-10, the owner: "直接用数据算出")', () => {
  it('Total sales and Total ad spend with SST, as shown', () => {
    const v = buildView(toReportData(RAW, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' },
      viewerFrom(RAW.scope, { name: 'P', title: 'Principal' }))
    const k = (key: string) => v.kpis.find((x) => x.key === key)!
    // RM 3,000 sales, RM 50 spend → RM 54 with SST, 1 order
    expect(k('roas').help).toContain('RM 3,000.00 ÷ RM 54.00')
    expect(k('acos').help).toContain('RM 54.00 ÷ RM 3,000.00 = 1.8%')
    expect(k('cpa').help).toContain('RM 54.00 ÷ 1 orders = RM 54.00')
  })
})

describe('a showroom’s Conversion as its sheet works it (2026-12-10, the owner: "改成跟 Sheet 一样")', () => {
  it('the period’s orders ÷ the period’s visits, a visit by the day the customer came', () => {
    // A chat from November whose customer came and bought in December: December's visit and order.
    const old = { ...RAW.lv[0], id: 'l0', createdAt: '2026-11-20T02:00:00Z' }
    const R: RawReport = {
      ...RAW, lv: [...RAW.lv, old],
      visits: [...RAW.visits, { ...RAW.visits[0], id: 'v0', contactId: 'l0', visitOn: '2026-12-05', purchaseOn: '2026-12-05', sales: 1000, orderNo: 'SO0' }],
    }
    const v = buildView(toReportData(R, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' },
      viewerFrom(R.scope, { name: 'P', title: 'Principal' }))
    const k = (key: string) => v.kpis.find((x) => x.key === key)!
    expect(k('show').value).toBe('3')
    expect(k('won').value).toBe('2')
    expect(k('cv').help).toContain('2 orders ÷ 3 visits')
  })
})

describe('a visit counts at the showroom the customer came to (2026-12-11)', () => {
  it('a chat from another outlet’s ad whose customer came here is this showroom’s visit, not the chat’s', () => {
    const R: RawReport = {
      ...RAW,
      branches: [...RAW.branches, branch({ id: 'PJ', outletIds: ['o2'], adAccounts: [], brands: ['2990\'s'] })],
      outlets: [...RAW.outlets, { id: 'o2', name: '2990s Petaling Jaya' }],
      scope: { ...RAW.scope, branches: [...RAW.scope.branches, 'PJ'] },
      visits: [...RAW.visits, { ...RAW.visits[0], id: 'v9', outletId: 'o2', orderNo: 'SO9', brand: '2990\'s' }],
    }
    const D = toReportData(R, NOW)
    const pj = D.leads.filter((l) => l.b === 'PJ')
    expect(pj).toHaveLength(1)
    expect(pj[0]).toMatchObject({ id: 'v9', show: true, won: true, amt: 3000, inq: false })
    // CKJ keeps its own visit of the same chat
    expect(D.leads.find((l) => l.id === 'l1@CKJ')).toMatchObject({ show: true, amt: 3000 })
  })
  it('a chat booked to another showroom and logged there came once, and there (2027-01-02)', () => {
    const at = (visits: RawReport['visits']) => toReportData({
      ...RAW,
      branches: [...RAW.branches, branch({ id: 'PJ', outletIds: ['o2'], adAccounts: [], brands: ['2990\'s'] })],
      outlets: [...RAW.outlets, { id: 'o2', name: '2990s Petaling Jaya' }], scope: { ...RAW.scope, branches: [...RAW.scope.branches, 'PJ'] },
      lv: RAW.lv.map((c) => (c.id === 'l1' ? { ...c, cameAt: '2026-12-10T06:00:00Z' } : c)), visits,
    }, NOW).leads.filter((l) => l.show && (l.id === 'l1@CKJ' || l.b === 'PJ')).map((l) => l.id)
    expect(at([{ ...RAW.visits[0], id: 'v9', outletId: 'o2' }])).toEqual(['v9'])
    // Said to have come, and no showroom logged it: the chat's own showroom has it.
    expect(at([])).toEqual(['l1@CKJ'])
  })
})

describe('By brand: one brand however it is written (2026-12-11)', () => {
  it('"CARRESS " and "Carress" are one row, with raw figures for the chart', () => {
    const R: RawReport = { ...RAW, visits: [...RAW.visits, { ...RAW.visits[1], id: 'v8', brand: 'CARRESS ', name: 'Walk 2' }] }
    const v = buildView(toReportData(R, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: 'custom', cFrom: '2026-12-01', cTo: '2026-12-10' },
      viewerFrom(R.scope, { name: 'P', title: 'Principal' }))
    expect(v.brandRows.map((r) => r.name)).toEqual(['Carress', '2990\'s Mini'])
    expect(v.brandRows[0].v.vis).toBe(3)
    expect(v.brandRows[0].vis).toBe('3')
  })
})

describe('Carress reads as its sheet (2026-12-13, the owner: "跟sheet 的数据一样")', () => {
  const st = { ...DEFAULT_STATE, screen: 'branch' as const, branch: 'CKJ', period: 'custom' as const, cFrom: '2026-12-01', cTo: '2026-12-10' }
  const viewer = viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })
  it('a customer’s second order is kept: two visits, two orders, one inquiry', () => {
    const R: RawReport = { ...RAW, visits: [...RAW.visits, { ...RAW.visits[0], id: 'v1b', orderNo: 'SO2', sales: 1000 }] }
    const D = toReportData(R, NOW)
    expect(D.leads.find((l) => l.id === 'v1b')).toMatchObject({ b: 'CKJ', show: true, won: true, amt: 1000, inq: false })
    const k = (key: string) => buildView(D, st, viewer).kpis.find((x) => x.key === key)!.value
    expect([k('show'), k('won'), k('n')]).toEqual(['3', '2', '2'])
  })
  it('By brand takes Meta’s inquiries by the account’s brand, and spend with SST', () => {
    const v = buildView(toReportData({ ...RAW, sheetInq: [{ b: 'CKJ', day: '2026-12-09', n: 30, a: 'a2' }] }, NOW), st, viewer)
    expect(v.brandRows.map((r) => [r.name, r.v.n, r.v.sp, r.v.won, r.v.rev])).toEqual([['Carress', 30, 54, 1, 3000], ['2990\'s Mini', 0, 0, 0, 0]])
  })
})

describe('Overview: a showroom as on its own page (2026-12-15, the owner: "carress kelana jaya 总leads 就不对")', () => {
  const raw: RawReport = { ...RAW, sheetInq: [{ b: 'CKJ', day: '2026-12-09', n: 30 }, { b: 'CKJ', day: '2026-12-10', n: 10 }, { b: 'CKJ', day: '2026-12-02', n: 20 }] }
  const D = toReportData(raw, NOW), V = viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })
  const st = { ...DEFAULT_STATE, period: '7' as const }
  const ov = buildView(D, { ...st, screen: 'overview' }, V), br = buildView(D, { ...st, screen: 'branch', branch: 'CKJ' }, V)
  const card = ov.scorecards.find((c) => c.id === 'CKJ')!
  const of = (k: string) => card.stats.find((x) => x.k === k)!.v
  const k = (key: string) => br.kpis.find((x) => x.key === key)!.value

  it('leads, CPL, orders, sales and ROAS are the page’s', () => {
    expect(card.n).toBe('40')
    expect(card.delta).toBe('▲ 100%')
    expect([card.n, of('CPL'), of('Won'), of('Revenue'), of('ROAS')]).toEqual([k('n'), k('cplS'), k('won'), k('rev'), k('roas')])
  })
  it('the totals and the bars add up to the cards', () => {
    const total = ov.kpis.find((x) => x.key === 'n')!.value
    expect(Number(total)).toBe(ov.scorecards.reduce((t, c) => t + Number(c.n), 0))
    expect(ov.trend.reduce((t, b) => t + b.n, 0)).toBe(Number(total))
    expect(ov.kpis.find((x) => x.key === 'sp')!.value).toBe('RM 154')
  })
})

describe('Phone captured, Carress Kelana Jaya (2026-12-15)', () => {
  const V = viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })
  const card = (raw: RawReport) => buildView(toReportData(raw, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: '7' }, V).kpis.find((x) => x.key === 'phc')

  it('counts the chats with a number, never a walk-in’s or a chat without one', () => {
    const none = { ...RAW.lv[0], id: 'l2', phoneState: 'none' }
    const c = card({ ...RAW, lv: [...RAW.lv, none], visits: [...RAW.visits, { ...RAW.visits[1], id: 'v3', phone: '0199' }] })!
    expect(c.value).toBe('1')
    expect(c.help).toContain('1 of 2 Lead View chats = 50.0%')
  })
  it('2990s PJ has it too', () => {
    const raw: RawReport = { ...RAW, branches: RAW.branches.map((b) => (b.id === 'CKJ' ? { ...b, id: 'PJ', name: '2990s PJ' } : b)) }
    const v = buildView(toReportData(raw, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'PJ', period: '7' }, viewerFrom(raw.scope, { name: 'P', title: 'Principal' }))
    expect(v.kpis.find((x) => x.key === 'phc')!.value).toBe('1')
  })
  it('shows 0 where no chat left one, and no card on another branch', () => {
    expect(card({ ...RAW, lv: [] })!.value).toBe('0')
    const ir = buildView(toReportData(RAW, NOW), { ...DEFAULT_STATE, screen: 'branch', branch: 'IR', period: '7' }, V)
    expect(ir.kpis.some((x) => x.key === 'phc')).toBe(false)
  })
})

describe('Products of 2990s PJ: the sheet to 13 Dec 2026, the ERP from 14 Dec (2026-12-15)', () => {
  it('an order joins the sheet’s row of the same products; delivery and gifts are no product', () => {
    const line = (g: string, n: string, a: number) => ({ g, c: n, n, m: n, q: 1, a })
    const S = toReportData({ ...RAW, visits: [
      { ...RAW.visits[0], id: 's1', contactId: null, visitOn: '2026-12-12', purchaseOn: '2026-12-12', orderNo: 'S1', sales: 2990, products: "[2990's] Mattress - Arrus F, [2990's] Bedframe - Regal" },
      { ...RAW.visits[0], id: 's2', contactId: null, visitOn: '2026-12-14', purchaseOn: '2026-12-14', orderNo: 'S2', sales: 1990, products: "[2990's] Sofa - Kabbin" }] }, Date.parse('2026-12-16T04:00:00Z'))
    const D = { ...S, branches: S.branches.map((b) => (b.id === 'CKJ' ? { ...b, name: 'CKJ Showroom' } : b)), erp: { missing: 0, lastAt: null, orders: [
      { id: '1', day: '2026-12-14', venue: 'CKJ Showroom', state: null, by: null, total: 3240, lines: [line('bedframe', 'REGAL', 0), line('mattress', 'ARRUS-FIRM', 2990), line('accessory', 'PILLOW', 0), line('service', 'SVC-DELIVERY', 250)] },
      { id: '2', day: '2026-12-14', venue: 'CKJ Showroom', state: null, by: null, total: 2240, lines: [line('sofa', 'KABBIN', 2240)] },
      { id: '3', day: '2026-12-15', venue: 'CKJ Showroom', state: null, by: null, total: 4740, lines: [line('sofa', '5576', 4740)] }] } }
    const v = buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', period: '7' }, viewerFrom(RAW.scope, { name: 'P', title: 'Principal' }))
    expect(v.prodRows.map((r) => [r.name, r.n, r.won, r.cv, r.rev])).toEqual([
      ["[2990's] Mattress - Arrus F, [2990's] Bedframe - Regal", '1', '2', '200.0%', 'RM 5,980'],
      ["[2990's] Sofa - 5576", '0', '1', '—', 'RM 4,740'],
      ["[2990's] Sofa - Kabbin", '1', '1', '100.0%', 'RM 2,240'],
    ])
    expect(v.kpis.find((k) => k.key === 'won')?.value).toBe('4')
  })
})

describe('Lead View by branch (2026-12-15, the owner: "是否可以分开branch")', () => {
  const V = viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })
  const chat = (id: string, over: Partial<(typeof RAW.lv)[0]>) => ({ ...RAW.lv[0], id, apptAt: null, phoneState: 'none', ...over })
  const D = toReportData({ ...RAW, outlets: [...RAW.outlets, { id: 'o2', name: 'The Couch Factory' }, { id: 'o3', name: 'Quiet' }], visits: [], lv: [
    chat('a', { phone: '011', phoneState: 'detected', repAt: '2026-12-09T23:10:00Z' }), chat('b', { repAt: '2026-12-09T23:10:00Z' }),
    chat('c', { outletId: 'o2', phone: '012', phoneState: 'detected', repAt: '2026-12-09T23:10:00Z' }), chat('d', { outletId: null })] }, NOW)
  const at = (lvOutlet: string) => buildView(D, { ...DEFAULT_STATE, screen: 'leadgen', lvOutlet }, V)
  const card = (v: ReturnType<typeof at>, k: string) => v.kpis.find((x) => x.key === k)?.value

  it('a button for each branch with chats, busiest first, the ones with none last', () => {
    expect(at('all').lvChips.map((c) => c.label)).toEqual(['All branches', 'Carress Kelana Jaya', 'The Couch Factory', 'No branch yet'])
  })
  it('the cards are the branch picked; the table lists them all and adds up', () => {
    expect([card(at('all'), 'n'), card(at('all'), 'phc')]).toEqual(['4', '2'])
    expect([card(at('o1'), 'n'), card(at('o1'), 'phc'), card(at('o1'), 'phr')]).toEqual(['2', '1', '50.0%'])
    expect(card(at('none'), 'n')).toBe('1')
    expect(at('o2').lvRows.map((r) => [r.name, r.n, r.phc])).toEqual([['Carress Kelana Jaya', '2', '1'], ['The Couch Factory', '1', '1'], ['No branch yet', '1', '0']])
    expect(at('gone').kpis[0].value).toBe('4')
  })
  it('no ad spend there, and the address keeps the branch', () => {
    expect(at('all').kpis.map((k) => k.label).some((l) => /spend|cost/i.test(l))).toBe(false)
    expect(stateFromQuery({ o: 'o2' }, DEFAULT_STATE).lvOutlet).toBe('o2')
    expect(stateToQuery({ ...DEFAULT_STATE, lvOutlet: 'o2' })).toContain('o=o2')
  })
})

describe('Ads performance on IR / DC (2026-12-16, the owner: "DC & IR 能不能帮我做一个广告成效")', () => {
  const V = viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })
  const day = (id: string, d: string, amt: number, a = 'a1') => ({ a, id, name: 'Name ' + id, day: d, amt })
  const D = toReportData({ ...RAW, crm: [RAW.crm[0], { ...RAW.crm[0], id: 'c2', status: 'new', amount: null, wonAt: null, apAt: null, apState: null }, { ...RAW.crm[0], id: 'c3', ad: '', status: 'new', amount: null, wonAt: null }] as RawReport['crm'],
    ads: { rows: [day('ad1', '2026-12-09', 100), day('ad1', '2026-11-01', 999), day('ad2', '2026-12-10', 40), day('x', '2026-12-09', 70, 'a2')], missing: [{ a: 'a1', since: '2026-10-01', until: '2026-10-31' }] } }, NOW)
  const at = (s: Partial<ReportState>) => buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'IR', ...s }, V)

  it('each ad with its spend in the period, its customers and what they bought', () => {
    const v = at({})
    expect(v.showAds).toBe(true)
    expect(v.adRows.map((r) => [r.name, r.n, r.sp, r.cpl, r.won, r.rev, r.roas, r.url])).toEqual([
      ['Name ad1', '2', 'RM 100', 'RM 50.00', '1', 'RM 5,000', v.adRows[0].roas, '/report/ad/ad1'],
      ['Name ad2', '0', 'RM 40', '—', '0', v.adRows[1].rev, v.adRows[1].roas, '/report/ad/ad2'],
    ])
    expect([v.adTotal.n, v.adTotal.sp, v.adNote]).toEqual(['2', 'RM 140', '2 of 3 leads came from an ad'])
  })
  it('not on a showroom, and a period Meta has not answered says so', () => {
    expect(at({ branch: 'CKJ' }).showAds).toBe(false)
    expect(at({}).adWait).toBe(false)
    expect(at({ period: '90' }).adWait).toBe(true)
  })
})

describe('Carress Kelana Jaya’s Products by kind (2026-12-16, the owner: "1. mattress, 2. 2990s 3. bedframe")', () => {
  const v = (id: string, products: string, sales: number, outletId = 'o1') => ({ ...RAW.visits[0], id, outletId, contactId: null, products, sales })
  const D = toReportData({ ...RAW, visits: [v('1', "[2990's] Sofa - Kabbin", 3000), v('2', '[Mattress] L1201F, [Mattress] H1401F, Bedframe', 2000), v('3', '[Mattress] H1401F', 1000), v('4', '[Sofa] AM 9023', 500)] }, NOW)
  const names = (prodKind: ReportState['prodKind']) => buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'CKJ', prodKind }, viewerFrom(RAW.scope, { name: 'P', title: 'Principal' })).prodRows.map((r) => r.name)
  it('each kind’s rows; an order of two kinds is under both', () => {
    expect(names('all')).toHaveLength(4)
    expect(names('mattress')).toEqual(['[Mattress] L1201F, [Mattress] H1401F, Bedframe', '[Mattress] H1401F'])
    expect(names('2990')).toEqual(["[2990's] Sofa - Kabbin"])
    expect(names('bedframe')).toEqual(['[Mattress] L1201F, [Mattress] H1401F, Bedframe'])
    expect(names('sofa')).toEqual(['[Sofa] AM 9023'])
  })
})

describe('2990s PJ’s Products by kind (2026-12-16, the owner: "2990 的product 也帮我分类")', () => {
  const line = (g: string, n: string, a: number) => ({ g, c: n, n, m: n, q: 1, a })
  const S = toReportData({ ...RAW, scope: { ...RAW.scope, branches: ['PJ'] }, branches: [branch({ id: 'PJ', name: '2990s PJ', outletIds: ['o1'] })], visits: [
    { ...RAW.visits[0], id: 's1', contactId: null, visitOn: '2026-12-12', purchaseOn: '2026-12-12', sales: 2990, products: "[Happi Sleep] Mattress - GridCool, [2990's] Bedframe - Cody" },
    { ...RAW.visits[0], id: 's2', contactId: null, visitOn: '2026-12-12', purchaseOn: '2026-12-12', sales: 900, products: 'Other' }] }, Date.parse('2026-12-16T04:00:00Z'))
  const D = { ...S, erp: { missing: 0, lastAt: null, orders: [
    { id: '1', day: '2026-12-14', venue: '2990s PJ', state: null, by: null, total: 2240, lines: [line('sofa', 'KABBIN', 2240)] },
    { id: '2', day: '2026-12-14', venue: '2990s PJ', state: null, by: null, total: 2990, lines: [line('dining', 'TABLE TOP', 2990)] }] } }
  const at = (prodKind: ReportState['prodKind']) => buildView(D, { ...DEFAULT_STATE, screen: 'branch', branch: 'PJ', prodKind }, viewerFrom(RAW.scope, { name: 'P', title: 'Principal' }))
  const names = (k: ReportState['prodKind']) => at(k).prodRows.map((r) => r.name)
  it('the sheet’s and the ERP’s products fall under their kind, the rest under Others', () => {
    expect(at('all').prodKinds.map((k) => k.label)).toEqual(['All products', 'Sofa', 'Mattress', 'Bedframe', 'Dining', 'Others'])
    expect(names('all')).toHaveLength(4)
    expect(names('sofa')).toEqual(["[2990's] Sofa - Kabbin"])
    expect(names('mattress')).toEqual(["[Happi Sleep] Mattress - GridCool, [2990's] Bedframe - Cody"])
    expect(names('bedframe')).toEqual(names('mattress'))
    expect(names('dining')).toEqual(["[2990's] Dining set"])
    expect(names('other')).toEqual(['Other'])
  })
  it('a kind picked on Carress that PJ does not have reads as All products', () => {
    expect([at('2990').prodKind, names('2990').length]).toEqual(['all', 4])
  })
})
