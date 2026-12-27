import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addMonths } from '@/lib/marketing/board'
import { spanOf } from '@/lib/marketing/range'

// How often Meta is asked when nothing is kept yet (2026-12-27), and what of the database. Performance's first build asked it 181 times to open the
// Overview, where the page before it had asked 41: the list of the Pages for every month, a Page's token for every month and
// again for its Instagram account, and two months nobody looked at. Eight ad accounts, four Pages, four Instagram accounts —
// as many as there are; none of them real. The database's rows are kept five minutes for everybody it answers alike
// (performance-kept.ts): what is counted here is one server's, somebody of Marketing with every page open.

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown) => f }))
vi.mock('next/server', () => ({ after: () => undefined }))
const who = vi.hoisted(() => ({ id: 'mei' }))
vi.mock('@/lib/auth', () => ({ getUser: async () => ({ id: who.id, actions: { 'marketing.view': 'all' }, tabs: ['overview', 'ads', 'products', 'social'].map(p => `mkt.perf_${p}.view`) }) }))
const branch = (id: string, type: string, adAccounts: string[]) => ({ id, name: id, type, color: '', erpBranch: id, brands: [], outletIds: [], adAccounts, crmBrand: null })
const ROWS = {
  branches: [branch('A', 'Showroom', ['1', '2', '3', '4']), branch('B', 'Showroom', ['5', '6']), branch('C', 'Revenue Team', ['7']), branch('D', 'Revenue Team', ['8'])],
  accounts: [], spend: [], crm: [], lv: [], visits: [],
}
/** Nobody changes what is kept: a page that did would change the next one's. */
const still = <T,>(x: T): T => { if (x && typeof x === 'object') { Object.freeze(x); Object.values(x).forEach(still) } return x }
const ANSWERS: Record<string, unknown> = still({ mkt_perf_outlets: ROWS, report_erp_read: { orders: [{ id: 'SO-1', day: '2026-12-02', venue: 'A', state: null, by: null, total: 10, fab: 0, lines: [{ c: 'X', a: 10, q: 1, g: 'sofa' }] }], missing: 0, lastAt: null }, mkt_perf_goods: { rooms: [], sold: [], stories: [] } })
const ours: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: { p_from?: string; p_brand?: string }) => {
      ours.push([name, args?.p_from ?? args?.p_brand].filter(Boolean).join(' '))
      return { data: ANSWERS[name] ?? null, error: null }
    },
  }),
}))
vi.mock('@/lib/report/sheet-cron', () => ({ sheetLinks: async () => { ours.push('report_sheet_due'); return { A: 'https://sheet.example' } } }))

const asked: string[] = []
const PAGES = ['11111', '22222', '33333', '44444'].map(id => ({ id, name: `Page ${id}`, followers_count: 1, instagram_business_account: { id: `9${id}`, username: `page${id}`, followers_count: 1 } }))
beforeEach(() => {
  vi.resetModules()
  who.id = 'mei'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubEnv('META_SYSTEM_USER_TOKEN', 'system')
  asked.length = ours.length = 0
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    asked.push(url)
    return { ok: true, json: async () => (url.includes('fields=access_token') ? { access_token: 'a page’s' } : { data: url.includes('/me/accounts') ? PAGES : [] }) } as Response
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** What each page reads for this month, as its page.tsx does. */
async function open(page: 'overview' | 'ads' | 'products' | 'social', today: string, time = '04:00') {
  vi.setSystemTime(new Date(`${today}T${time}:00Z`))
  const month = addMonths(today, 0)
  const { from, to } = spanOf({ from: month, to: today }, today, addMonths(today, page === 'overview' ? -12 : -5))
  const [{ readOutlets }, { readAdsFeed }, { readSocial }, { readGoods }] = await Promise.all([import('@/lib/marketing/outlets-server'), import('@/lib/marketing/ads-server'), import('@/lib/marketing/social-server'), import('@/lib/marketing/goods-server')])
  if (page === 'products') return void (await readGoods(addMonths(today, -12)))
  await Promise.all([
    page === 'social' ? null : readOutlets(from, to),
    page === 'social' ? null : readAdsFeed(page === 'overview' ? month : from, today, to, from),
    page === 'ads' ? null : readSocial(page === 'overview' ? month : from, to, today),
  ])
  return asked.length
}

describe('a first opening, nothing kept', () => {
  it('asks for the list of the Pages once, and for a Page’s token once', async () => {
    await open('social', '2026-12-20')
    expect(asked.filter(u => u.includes('/me/accounts'))).toHaveLength(1)
    expect(asked.filter(u => u.includes('fields=access_token'))).toHaveLength(4)
  })
  // 27 Dec 2026: the report's own reader works a year of customers out, six megabytes of them, each time it is asked (2 to 5 seconds of the
  // database): the Overview asked it twice.
  it.each([
    ['overview', ['mkt_board 2026-12-01', 'mkt_contents_list', 'mkt_perf_outlets 2026-11-01', 'report_erp_read 2026-11-01', 'report_sheet_due']],
    ['ads', ['mkt_perf_outlets 2026-11-01', 'report_erp_read 2026-11-01', 'report_sheet_due']],
    ['products', ['mkt_perf_goods 2025-12-01', 'mkt_product_list 2990', 'mkt_product_list CAR', 'report_erp_read 2025-12-01']],
    ['social', ['mkt_board 2026-11-01', 'mkt_contents_list']],
  ] as const)('%s asks the database for what it shows, once each, and never for the report', async (page, names) => {
    await open(page, '2026-12-28')
    expect([...ours].sort()).toEqual(names)
  })
  // The eight weeks up to today reach into two months late in one, into three early in it.
  it.each([['overview', '2026-12-28', 85], ['overview', '2026-12-05', 93], ['ads', '2026-12-28', 64], ['ads', '2026-12-05', 80], ['social', '2026-12-28', 53], ['social', '2026-12-05', 77]] as const)('%s on %s: %i questions', async (page, today, n) => {
    expect(await open(page, today)).toBe(n)
  })
})

describe('opened again within five minutes', () => {
  it('asks the database nothing — the same page, the next one over the same days, or a colleague', async () => {
    await open('overview', '2026-12-28')
    await open('products', '2026-12-28')
    ours.length = 0
    await open('overview', '2026-12-28', '04:04')
    await open('ads', '2026-12-28', '04:04')
    who.id = 'ali'
    await Promise.all([open('overview', '2026-12-28', '04:04'), open('products', '2026-12-28', '04:04')])
    expect(ours).toEqual([])
    // Later it is asked again.
    await open('ads', '2026-12-28', '04:05')
    expect([...ours].sort()).toEqual(['mkt_perf_outlets 2026-11-01', 'report_erp_read 2026-11-01', 'report_sheet_due'])
  })
})
