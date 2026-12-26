import { beforeEach, expect, it, vi } from 'vitest'
import { officeToday } from '@/lib/office-time'
import { readBranches, readReport, readShop } from './server'

vi.mock('server-only', () => ({}))
const spendAsked = vi.hoisted(() => [] as unknown[][])
vi.mock('./live-spend', () => ({
  liveSpend: async (rows: unknown[], _branches: unknown, ...days: unknown[]) => { spendAsked.push(days); return { rows, inq: [], read: [], gaps: [{ b: 'PJ', since: '2026-11-01', until: '2026-11-30' }], readAt: 5 } },
  liveAds: async () => ({ rows: [], missing: [] }),
}))
let erpError: { code: string } | null = null

const asked: string[] = []
let running = 0
let most = 0
const RAW = { scope: { all: true, marketing: false, branches: [] }, branches: [], outlets: [], accounts: [], spend: [{ a: '1', day: '2026-10-31', amt: 1 }, { a: '1', day: '2026-11-01', amt: 2 }, { a: '1', day: '2026-12-02', amt: 3 }], crm: [], lv: [], visits: [], pending: [], earliest: null }
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: { p_from?: string }) => {
      asked.push([name, args?.p_from].filter(Boolean).join(' '))
      most = Math.max(most, ++running)
      await new Promise(done => setTimeout(done, 5))
      running--
      if (name === 'report_erp_read' && erpError) return { data: null, error: erpError }
      return { data: name === 'report_read' ? { ...RAW, spend: [...RAW.spend] } : name === 'report_erp_read' ? { orders: [], missing: 0, lastAt: null } : null, error: null }
    },
  }),
}))

beforeEach(() => { asked.length = 0; spendAsked.length = 0; most = 0; erpError = null })
const daysAgo = (n: number) => new Date(Date.parse(`${officeToday()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

it('reads the screen’s whole 400 days, its three reads together', async () => {
  expect((await readReport({ name: 'A', title: '' })).ok).toBe(true)
  expect(asked).toEqual([`report_read ${daysAgo(400)}`, `report_erp_read ${daysAgo(400)}`, 'report_products_read'])
  expect(most).toBe(3)
})

// 26 Dec 2026: a tool asking for all 400 days, again and again, took the database down for 50 seconds.
it('reads a question’s own days alone, one heavy read after the other', async () => {
  expect((await readReport({ name: 'A', title: '' }, '2026-11-05')).ok).toBe(true)
  expect(asked).toEqual(['report_read 2026-11-05', 'report_erp_read 2026-11-05'])
  expect(most).toBe(1)
})

// 27 Dec 2026: Marketing's Overview lost every deal and visit of a customer who first wrote before the days it was asked for.
it('reads the branches’ customers as far back as the screen, the orders and the spend of the days alone', async () => {
  const got = await readBranches('2026-11-01', { to: '2026-11-30' })
  expect(asked).toEqual([`report_read ${daysAgo(400)}`, 'report_erp_read 2026-11-01'])
  expect(most).toBe(2)
  expect(spendAsked).toEqual([['2026-11-01', officeToday(), '2026-11-30']])
  expect(got).toMatchObject({ ok: true, erpError: null, gaps: [{ b: 'PJ' }], readAt: 5 })
  expect(got.ok && got.raw.spend.map(s => s.day)).toEqual(['2026-11-01'])
})
it('reads them one after the other for an AI’s question', async () => {
  await readBranches('2026-11-01', { oneByOne: true })
  expect(asked).toEqual([`report_read ${daysAgo(400)}`, 'report_erp_read 2026-11-01'])
  expect(most).toBe(1)
})
it('tells orders that are not this person’s to see from orders that were not read', async () => {
  erpError = { code: '42501' }
  expect(await readBranches('2026-12-01')).toMatchObject({ ok: true, erp: null, erpError: '42501' })
  erpError = { code: '' }
  expect(await readBranches('2026-12-01')).toMatchObject({ ok: true, erp: null, erpError: 'unread' })
})

it('reads the shop without the leads behind it, its prices only when they are wanted', async () => {
  await readShop('2026-12-01', false)
  await readShop('2026-12-01', true)
  expect(asked).toEqual([`report_read ${officeToday()}`, 'report_erp_read 2026-12-01', `report_read ${officeToday()}`, 'report_erp_read 2026-12-01', 'report_products_read'])
  expect(most).toBe(1)
})
