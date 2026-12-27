// Performance's made-up numbers (Marketing View v2, note 13), for its tests: a report of five branches and three months, the
// orders of 2990's Home, a visit log, the ads and the posts. Every name, amount and day here is invented — nobody's figures.

import type { ErpLine, ErpOrder, ErpSales } from '@/lib/report/erp-sales'
import type { RawBranch, RawCrm, RawLv, RawReport, RawVisit } from '@/lib/report/load'
import { addDays } from '@/lib/marketing/board'
import type { AdDay, AdsFeed, FeedAd } from '@/lib/marketing/ads-feed'

/** 2026-12-20, 15:00 at the office. */
export const NOW = Date.parse('2026-12-20T07:00:00Z')
export const TODAY = '2026-12-20'

/** The same numbers every time it is asked. */
export function dice(seed: number) {
  let a = seed
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, int: (from: number, to: number) => from + Math.floor(next() * (to - from + 1)), of: <T,>(l: readonly T[]): T => l[Math.floor(next() * l.length)] }
}
export const daysTo = (n: number, today = TODAY) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1))

const branch = (over: Partial<RawBranch> & Pick<RawBranch, 'id' | 'name'>): RawBranch => ({
  kind: '', type: 'Showroom', color: 'black', portal: 'Google Sheet', crmBrand: null, outletIds: [], handsTo: [], adAccounts: [], brands: [],
  erpBranch: '', sheetUrl: '', isNew: false, addedOn: null, ...over,
})
export const BRANCHES: RawBranch[] = [
  branch({ id: 'CKJ', name: 'Carress Hill Park', erpBranch: 'Hill Park', outletIds: ['o1'], adAccounts: ['11'], brands: ['Carress', 'The Sofa Barn'] }),
  branch({ id: 'PJ', name: '2990s Riverside', erpBranch: 'Riverside', outletIds: ['o2'], adAccounts: ['12'], brands: ["2990's"] }),
  branch({ id: 'DC', name: 'Dream Crafter (DC)', type: 'Revenue Team', portal: 'DC CRM', crmBrand: 'dc', adAccounts: ['13'], erpBranch: 'HQ' }),
  branch({ id: 'IR', name: 'Revenue Team (IR)', type: 'Revenue Team', portal: 'IR CRM', crmBrand: 'conts', adAccounts: ['14'], erpBranch: 'HQ' }),
  branch({ id: 'LV', name: 'Lead View', type: 'Lead generation', portal: 'Lead View', handsTo: ['CKJ', 'PJ'] }),
]

/** Three months of a made-up report. */
export function sampleReport(days = 92): RawReport {
  const d = dice(7)
  const crm: RawCrm[] = []
  const lv: RawLv[] = []
  const visits: RawVisit[] = []
  const spend: RawReport['spend'] = []
  const sheetInq: NonNullable<RawReport['sheetInq']> = []
  daysTo(days).forEach((day, at) => {
    const morning = `${day}T02:00:00Z`
    for (const b of BRANCHES) for (const a of b.adAccounts) spend.push({ a, day, amt: d.int(40, 260) + d.int(0, 99) / 100 })
    if (d.next() < 0.4) spend.push({ a: 'sheet:CKJ', day, amt: d.int(10, 60) })
    sheetInq.push({ b: 'CKJ', day, n: d.int(2, 14) })
    // The second showroom's sheet counts its inquiries since the last month alone; before, its chats are the count.
    if (at >= days - 31) sheetInq.push({ b: 'PJ', day, n: d.int(1, 9) })
    for (const [outletId, room] of [['o1', 'CKJ'], ['o2', 'PJ']] as const) {
      for (let i = d.int(0, 5); i > 0; i--) {
        lv.push({
          id: `l-${room}-${at}-${i}`, channel: d.of(['messenger', 'instagram', 'whatsapp']), brandId: null, ad: d.next() < 0.5 ? 'ad1' : '', name: 'Somebody', phone: null, phoneState: null,
          createdAt: morning, outletId, agent: '', repAt: null, repBy: '', crAt: null, appt: null, apptAt: null, shown: null,
          cameAt: d.next() < 0.1 ? `${day}T06:00:00Z` : null, closedAt: null, sale: null, lostAt: null,
        })
      }
      for (let i = d.int(0, 3); i > 0; i--) {
        const sold = d.next() < 0.4
        visits.push({
          id: `v-${room}-${at}-${i}`, outletId, visitOn: day, name: 'Somebody', phone: null, salesPerson: d.of(['ANA LIM', 'Ben', 'ben', 'Cara', null]), brand: room === 'CKJ' ? d.of(['Carress', 'The Sofa Barn']) : "2990's",
          source: d.of(['facebook', 'xhs', 'organic']), products: d.of(['[Mattress] A1201F', '[Mattress] A1201S, Bedframe', '[Mattress] FORTE', '[Sofa] ZZ 12']), status: sold ? 'close_sales' : 'follow_up',
          purchaseOn: sold ? (d.next() < 0.2 && at < days - 4 ? addDays(day, 3) : day) : null, orderNo: null, sales: sold ? (d.next() < 0.1 ? null : d.int(8, 60) * 100) : null,
          contactId: null, updatedAt: null,
        })
      }
    }
    for (const brand of ['dc', 'conts']) {
      for (let i = d.int(0, 4); i > 0; i--) {
        const won = d.next() < 0.12
        const visit = won || d.next() < 0.2 ? addDays(day, d.int(1, 9)) : ''
        const kept = visit && visit <= TODAY
        crm.push({
          id: `c-${brand}-${at}-${i}`, brand, channel: d.of(['whatsapp', 'messenger']), ad: d.next() < 0.7 ? 'ad9' : '', form: '', name: 'Somebody', phone: null, status: won ? 'won' : 'new',
          amount: won ? d.int(50, 400) * 100 : null, agent: 'Dan', createdAt: morning, repAt: null, repBy: '', crAt: null,
          wonAt: won ? `${addDays(day, d.int(0, 12))}T03:00:00Z` : null, apAt: kept ? `${visit}T04:00:00Z` : null, apState: kept ? 'attended' : null,
        })
      }
    }
  })
  return {
    scope: { all: false, marketing: true, branches: BRANCHES.map(b => b.id) }, branches: BRANCHES, outlets: [{ id: 'o1', name: 'Carress Hill Park' }, { id: 'o2', name: '2990s Riverside' }],
    accounts: [{ id: '11', name: 'Carress I' }, { id: '12', name: '2990s I' }, { id: '13', name: 'DC I' }, { id: '14', name: 'IR I' }],
    spend, crm, lv, visits, sheetInq, pending: [], earliest: daysTo(days)[0],
  }
}

const sofa = (m: string, mod: string, q: number, a: number, more: Partial<ErpLine> = {}): ErpLine => ({ g: 'sofa', c: `${m}-${mod}`, q, a, k: 'SOFA', m, mod, f: 'AA-01', fl: 'AA-01 Sand', sh: '28', ...more })
const bed = (kind: 'MATTRESS' | 'BEDFRAME', m: string, sz: string, q: number, a: number): ErpLine => ({ g: kind.toLowerCase(), c: `${m} (${sz})`, q, a, k: kind, m, sz })
const LINES: ((d: ReturnType<typeof dice>) => ErpLine[])[] = [
  d => [sofa('KITTU', '2A(LHF)', 1, d.int(20, 40) * 100), sofa('KITTU', 'L(RHF)', 1, 0)],
  d => [sofa('KITTU', '2A(RHF)', 1, d.int(20, 40) * 100, { f: 'AA-02', fl: 'AA-02 Stone', sh: '24', up: ['Latex Seat'] }), sofa('KITTU', '1NA', 2, 0), sofa('KITTU', 'L(LHF)', 1, 0)],
  d => [sofa('Bolla', '2S', d.int(1, 2), d.int(15, 25) * 100), { g: 'accessory', c: 'P', n: 'PILLOW', q: 1, a: 0, k: 'ACCESSORY' }],
  d => [bed('MATTRESS', 'Nimbo', '6FT', 1, d.int(12, 30) * 100), bed('BEDFRAME', 'Pillar', '6FT', 1, d.int(8, 15) * 100)],
  d => [bed('MATTRESS', 'Nimbo', d.of(['5FT', '3FT']), d.int(1, 3), d.int(12, 30) * 100)],
  () => [{ g: 'dining', c: 'TOP', n: 'DINING TABLE TOP', q: 1, a: 3000, k: 'DINING' }, { g: 'dining', c: 'CHAIR', n: 'DINING CHAIR', q: 6, a: 0, k: 'DINING' }],
  d => [{ g: 'accessory', c: 'P', n: 'PILLOW', q: d.int(1, 4), a: 120, k: 'ACCESSORY' }],
]
/** 2990's made-up orders: a showroom's, and two fairs', one of them written two ways. */
export function sampleOrders(days = 120, today = TODAY): ErpSales {
  const d = dice(11)
  const orders = daysTo(days, today).flatMap((day, at) => Array.from({ length: d.int(0, 4) }, (_, i): ErpOrder => {
    const lines = [...d.of(LINES)(d), ...(d.next() < 0.25 ? d.of(LINES)(d) : []), ...(d.next() < 0.5 ? [{ g: 'service', c: 'SVC-DELIVERY', n: 'Delivery fee', q: 1, a: 250, k: 'SERVICE' }] : [])]
    return {
      id: `S-${at}-${i}`, day, venue: d.of(['2990s Riverside', '2990s Riverside', '2990s Riverside', 'Harbour Hall', 'HARBOUR HALL', 'Lake Centre']), state: d.of(['Selangor', 'Selangor', 'Kuala Lumpur', 'Johor', null]),
      by: null, total: lines.reduce((t, l) => t + l.a, 0), lines,
    }
  }))
  return { orders, missing: 0, lastAt: null }
}

// ── Some ads, by hand: two outlets, five campaigns ──

const ad = (id: string, set: string, camp: string, over: Partial<FeedAd> = {}): FeedAd => ({
  id, name: `Ad ${id}`, set, camp, outlet: 'kj', account: 'a1', as: 'lead', goal: 'chat', kind: 'photo', slides: 0, photo: null, on: true, since: '2026-11-01', url: null, days: [], ...over,
})
const day = (at: number, rm: number, got = 0, shown = 1000, clicks = 10): AdDay => [at, rm, got, shown, clicks, 0]
/** Read from 1 November to 10 December 2026. */
const group = (name: string, budget: number | null, on: boolean, over = false) => ({ name, budget, on, over })
export const SAMPLE_ADS: AdsFeed = {
  from: '2026-11-01', to: '2026-12-10', sst: 0.08, refused: [], unlisted: [], gaps: [], late: [], readAt: Date.parse('2026-12-10T11:10:00Z'),
  outlets: { kj: { name: 'Kelana Jaya', brand: { code: 'CAR', name: 'Carres' } }, pj: { name: 'Petaling Jaya', brand: { code: '2990', name: '2990 Home' } } },
  accounts: { a1: 'Carres KJ', a2: 'Home PJ' },
  camps: { c1: group('Sofa', null, true), c2: group('Beds', 80, true), c3: group('Sofa PNG', 40, true), c4: group('[BA] Likes', null, true), c5: group('Old', 10, false) },
  sets: { s1: group('Broad', 30, true), s2: group('Interest', 20, false), s3: group('Beds broad', null, true), s4: group('Beds two', null, true), s5: group('PNG', null, true), s6: group('Likes', 15, true), s7: group('Old', null, false) },
  ads: [
    ad('1', 's1', 'c1', { name: '[产品USP] Corner sofa', kind: 'video', days: [day(0, 10, 1), day(30, 20, 2), day(31, 20, 2, 3000, 90)] }),
    ad('2', 's2', 'c1', { name: '[Promotion] Two for one', on: false, days: [day(30, 60, 3)] }),
    ad('3', 's3', 'c2', { goal: 'lead', kind: 'deck', since: '2026-12-05', days: [day(34, 30, 6)] }),
    ad('4', 's4', 'c2', { outlet: 'kj', days: [day(34, 5)] }),
    ad('5', 's5', 'c3', { outlet: 'pj', account: 'a2', as: 'out', days: [day(32, 500, 5)] }),
    ad('6', 's6', 'c4', { outlet: 'pj', account: 'a2', as: 'brand', days: [day(33, 40, 1)] }),
    ad('7', 's7', 'c5', { on: false, days: [day(2, 9, 1)] }),
  ],
}
