import { beforeEach, expect, it, vi } from 'vitest'
import { sampleOrders, sampleReport, TODAY } from '@/test/mkt-sample-performance'
import { addMonths } from './board'

// Overview's outlets out of rows that are kept for the next to ask (performance-kept.ts, 27 Dec 2026). The figures themselves are
// outlets.test.ts's; made-up numbers.

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth', () => ({ getUser: async () => ({ id: 'mei', actions: { 'marketing.view': 'all' }, tabs: ['mkt.perf_overview.view', 'mkt.perf_products.view'] }) }))
vi.mock('@/lib/report/sheet-cron', () => ({ sheetLinks: async () => ({}) }))
const meta = vi.hoisted(() => ({ readAt: null as number | null }))
vi.mock('@/lib/report/live-spend', () => ({ liveSpend: async (rows: unknown[]) => ({ rows, inq: [], read: [], gaps: [], unspent: [], late: [], readAt: meta.readAt }), liveAds: async () => ({ rows: [], missing: [] }) }))
const asked = vi.hoisted(() => [] as string[])
/** Whoever changes them is told. */
const still = <T,>(x: T): T => { if (x && typeof x === 'object') { Object.freeze(x); Object.values(x).forEach(still) } return x }
const [ROWS, ORDERS] = [still(sampleReport()), still(sampleOrders())]
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: async (name: string) => { asked.push(name); return { data: name === 'mkt_perf_outlets' ? ROWS : ORDERS, error: null } } }) }))

const NOW = Date.parse('2026-12-20T07:00:00Z')
beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  asked.length = 0
  meta.readAt = null
  return () => { vi.useRealTimers() }
})
const read = async () => {
  const got = await (await import('./outlets-server')).readOutlets(addMonths(TODAY, -1), TODAY)
  if (!got.ok) throw new Error(got.reason)
  return got
}

it('makes the same outlets of the same rows a second time: whoever was first left them as they were', async () => {
  const [first, next] = [await read(), await read()]
  expect(asked).toEqual(['mkt_perf_outlets', 'report_erp_read'])
  expect(first.outlets.some(o => o.days.some(d => d[7] > 0))).toBe(true)
  expect([first.sellers.length > 0, first.goods.own!.orders.length > 0, first.goods.carres!.orders.length > 0]).toEqual([true, true, true])
  expect(next).toEqual(first)
})
it('says when they were read: the rows, or what Meta said before them', async () => {
  expect((await read()).readAt).toBe(NOW)
  vi.setSystemTime(NOW + 240_000)
  expect((await read()).readAt).toBe(NOW)
  meta.readAt = NOW - 60_000
  expect((await read()).readAt).toBe(NOW - 60_000)
})
