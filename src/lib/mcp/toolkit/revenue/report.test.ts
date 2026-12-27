import { beforeEach, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { opensFor, readInput, type ToolContext } from '../../tool'
import { REPORT } from './report'

const asked: string[] = []
vi.mock('@/lib/report/server', () => ({
  readReport: async (_who: unknown, since: string | undefined) => {
    asked.push(`report from ${since}`)
    return { ok: true, data: { branches: [], notes: [], imports: {} }, viewer: { name: '', title: '', scope: null, screens: ['overview', 'branch'], canEditSheets: false } }
  },
  readShop: async (since: string, prices: boolean) => {
    asked.push(`shop from ${since}${prices ? ' with prices' : ''}`)
    return { ok: true, erp: { orders: [], missing: 0, lastAt: null }, branches: [] }
  },
}))

const ctx = { today: '2026-12-26', month: '2026-12', link: (path: string) => `https://erp${path}`, user: { name: 'A' } } as unknown as ToolContext
const ask = async (name: string, given: Record<string, unknown> = {}, user: Partial<User> = {}) => {
  const t = REPORT.find(x => x.name === name)!
  return t.run(readInput(t, given) as never, { ...ctx, user: { ...ctx.user, ...user } }) as Promise<Record<string, unknown>>
}
beforeEach(() => { asked.length = 0 })

it('asks for the period and the one it is compared with, and never further back', async () => {
  await ask('sales_marketing_report')
  await ask('sales_marketing_report', { month: '2026-11' })
  await ask('sales_marketing_report', { from: '2026-09-26' })
  await ask('retail_sales')
  await ask('retail_products')
  expect(asked).toEqual(['report from 2026-11-05', 'report from 2026-10-02', 'report from 2026-06-26', 'shop from 2026-11-05', 'shop from 2026-12-01 with prices'])
})

it('refuses a year, a month too far back and one still to come before anything is read', async () => {
  await expect(ask('sales_marketing_report', { from: '2026-01-01' })).rejects.toThrow('That is 360 days. Ask for at most 92 at a time')
  await expect(ask('sales_marketing_report', { month: '2026-06' })).rejects.toThrow('An AI reads the report back to 2026-06-26')
  await expect(ask('retail_products', { month: '2027-01' })).rejects.toThrow('2027-01 has not come yet')
  expect(asked).toEqual([])
})

// 27 Dec 2026: the report is everybody's in Marketing, as since 10 December, until one of the three pages it is made of is unticked;
// what 2990 sells goes with Performance › Products.
it('offers the report to whoever has its three pages of Performance, and what 2990 sells to whoever has Products', async () => {
  const of = (...tabs: string[]) => {
    const user = { permissions: ['marketing'], tabs: tabs.map(t => `${t}.view`), actions: { 'marketing.view': 'all' } } as unknown as User
    return REPORT.filter(t => opensFor(t, { pages: tabs, user })).map(t => t.name)
  }
  const sales = ['retail_sales', 'retail_products', 'retail_product']
  const money = ['mkt.perf_overview', 'mkt.perf_ads', 'mkt.perf_products']
  expect(of(...money)).toEqual(['sales_marketing_report', ...sales])
  expect(of('mkt.perf_ads', 'mkt.perf_products', 'mkt.perf_social')).toEqual(sales)
  expect(of('mkt.perf_overview', 'mkt.perf_products')).toEqual(sales)
  expect(of('mkt.overview', 'mkt.projects', 'mkt.perf_overview', 'mkt.perf_ads')).toEqual([])
  // Whoever leads a brand or a showroom has both, as before — one of Marketing's with a box off too.
  expect(of('mkt.perf_overview', 'rev.leads')).toEqual(['sales_marketing_report', ...sales])
  expect(REPORT.filter(t => opensFor(t, { pages: ['lead.insight'], user: { permissions: ['leads'], actions: { 'leads.view': 'all' } } as unknown as User }))).toHaveLength(4)
  const staff = { permissions: ['marketing'], tabs: ['mkt.perf_products.view'], actions: { 'marketing.view': 'all' } } as unknown as User
  expect(decodeURIComponent(String((await ask('retail_sales', {}, staff)).open_in_portal))).toBe('https://erp/marketing/performance/products?days=2026-12-01~2026-12-26&brand=2990')
  expect((await ask('retail_sales')).open_in_portal).toContain('https://erp/report?')
})
