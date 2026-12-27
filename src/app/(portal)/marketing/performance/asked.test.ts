import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addMonths } from '@/lib/marketing/board'
import { spanOf } from '@/lib/marketing/range'

// How often Meta is asked when nothing is kept yet (2026-12-27), and what of the database. Performance's first build asked it 181 times to open the
// Overview, where the page before it had asked 41: the list of the Pages for every month, a Page's token for every month and
// again for its Instagram account, and two months nobody looked at. Eight ad accounts, four Pages, four Instagram accounts —
// as many as there are; none of them real.

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown) => f }))
vi.mock('next/server', () => ({ after: () => undefined }))
const branch = (id: string, type: string, adAccounts: string[]) => ({ id, name: id, type, color: '', erpBranch: id, brands: [], outletIds: [], adAccounts, crmBrand: null })
const ROWS = {
  branches: [branch('A', 'Showroom', ['1', '2', '3', '4']), branch('B', 'Showroom', ['5', '6']), branch('C', 'Revenue Team', ['7']), branch('D', 'Revenue Team', ['8'])],
  accounts: [], spend: [], crm: [], lv: [], visits: [],
}
const ours: string[] = []
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: { p_from?: string }) => {
      ours.push([name, args?.p_from].filter(Boolean).join(' '))
      return { data: name === 'mkt_perf_outlets' ? structuredClone(ROWS) : name === 'report_erp_read' ? { orders: [], missing: 0, lastAt: null } : null, error: null }
    },
  }),
}))
vi.mock('@/lib/report/sheet-cron', () => ({ sheetLinks: async () => ({}) }))

const asked: string[] = []
const PAGES = ['11111', '22222', '33333', '44444'].map(id => ({ id, name: `Page ${id}`, followers_count: 1, instagram_business_account: { id: `9${id}`, username: `page${id}`, followers_count: 1 } }))
beforeEach(() => {
  vi.resetModules()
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
async function open(page: 'overview' | 'ads' | 'social', today: string) {
  vi.setSystemTime(new Date(`${today}T04:00:00Z`))
  const month = addMonths(today, 0)
  const { from, to } = spanOf({ from: month, to: today }, today, addMonths(today, page === 'overview' ? -12 : -5))
  const [{ readOutlets }, { readAdsFeed }, { readSocial }] = await Promise.all([import('@/lib/marketing/outlets-server'), import('@/lib/marketing/ads-server'), import('@/lib/marketing/social-server')])
  await Promise.all([
    page === 'social' ? null : readOutlets(from, to),
    page === 'social' ? null : readAdsFeed(page === 'overview' ? month : from, today, to),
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
  it.each([['overview', ['mkt_board 2026-12-01', 'mkt_contents_list', 'mkt_perf_outlets', 'mkt_perf_outlets 2026-11-01', 'report_erp_read 2026-11-01']], ['ads', ['mkt_perf_outlets', 'mkt_perf_outlets 2026-11-01', 'report_erp_read 2026-11-01']]] as const)(
    '%s asks the database for the days it shows, never for the report', async (page, names) => {
      await open(page, '2026-12-28')
      expect([...ours].sort()).toEqual(names)
    })
  // The eight weeks up to today reach into two months late in one, into three early in it.
  it.each([['overview', '2026-12-28', 85], ['overview', '2026-12-05', 93], ['ads', '2026-12-28', 64], ['ads', '2026-12-05', 80], ['social', '2026-12-28', 53], ['social', '2026-12-05', 77]] as const)('%s on %s: %i questions', async (page, today, n) => {
    expect(await open(page, today)).toBe(n)
  })
})
