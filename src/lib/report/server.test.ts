import { beforeEach, expect, it, vi } from 'vitest'
import { officeToday } from '@/lib/office-time'
import { readReport, readShop } from './server'

vi.mock('server-only', () => ({}))
vi.mock('./live-spend', () => ({ liveSpend: async (rows: unknown[]) => ({ rows, inq: [], read: [] }), liveAds: async () => ({ rows: [], missing: [] }) }))

const asked: string[] = []
let running = 0
let most = 0
const RAW = { scope: { all: true, marketing: false, branches: [] }, branches: [], outlets: [], accounts: [], spend: [], crm: [], lv: [], visits: [], pending: [], earliest: null }
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: { p_from?: string }) => {
      asked.push([name, args?.p_from].filter(Boolean).join(' '))
      most = Math.max(most, ++running)
      await new Promise(done => setTimeout(done, 5))
      running--
      return { data: name === 'report_read' ? RAW : name === 'report_erp_read' ? { orders: [], missing: 0, lastAt: null } : null, error: null }
    },
  }),
}))

beforeEach(() => { asked.length = 0; most = 0 })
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

it('reads the shop without the leads behind it, its prices only when they are wanted', async () => {
  await readShop('2026-12-01', false)
  await readShop('2026-12-01', true)
  expect(asked).toEqual([`report_read ${officeToday()}`, 'report_erp_read 2026-12-01', `report_read ${officeToday()}`, 'report_erp_read 2026-12-01', 'report_products_read'])
  expect(most).toBe(1)
})
