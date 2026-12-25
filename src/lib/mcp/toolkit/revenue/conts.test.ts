import { beforeEach, expect, it, vi } from 'vitest'
import type { ContsOrder } from '@/lib/commission/conts-orders'
import { readInput, type ToolContext } from '../../tool'
import { DEPARTMENT } from './department'

// The Conts ERP's orders of IR and DC, as an AI is told them (2026-12-26): the page's own figures and its own lists.
const order = (docNo: string, over: Partial<ContsOrder> = {}): ContsOrder => ({
  docNo, date: '2026-11-08', status: 'CONFIRMED', customer: `CUSTOMER ${docNo}`, project: 'Setia', salesperson: 'ADA', total: 100000, paid: 0, balance: 100000, batches: { count: 4, received: 0, first: { label: '1ST PAYMENT', amount: 30000, paid: 0, waiting: 0 } }, firstPaidOn: null, fullyPaidOn: null,
  state: 'written', note: null, companyGuessed: false, orderId: docNo, month: '2026-11-01', counts: true, takenOut: false, claimed: 0, whole: 10000, first: 5000, open: 0, part: null, ...over,
})
const VIEW = {
  feed: { side: 'conts', company: 'The Cont', billPct: 0.1, firstPart: 0.5, fromDate: '2026-09-01' }, connected: true, staff: [], suggested: {}, people: [],
  sync: { running: false, finishedAt: '2026-12-26T01:00:00Z', failedAt: null, error: null, orders: 4, unnamed: 0 },
  orders: [
    order('SO-1', { paid: 30000, firstPaidOn: '2026-11-10', open: 5000, part: 'first' }), order('SO-2', { paid: 40000, firstPaidOn: '2026-11-10', claimed: 5000 }),
    order('SO-3', { month: '2026-12-01', customer: 'MR LIM' }), order('SO-4', { counts: false, state: 'out', note: 'Cancelled in the ERP' }),
  ],
  claims: [{ id: 'c1', on: '2026-11-30', invoiceNo: 'INV-1', note: null, total: 5000, byName: 'HR', cancelledAt: null, cancelledByName: null, lines: [{ docNo: 'SO-2', part: 'first', sales: 100000, billPct: 0.1, amount: 5000 }] }],
}
const feeds = vi.hoisted(() => ({ asked: [] as string[] }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/app/(portal)/revenue/_lib/sub-departments', () => ({ listReachedSubDepartments: async () => ['Fair', 'IR', 'DC'].map(name => ({ id: name, name, slug: name.toLowerCase(), isHome: name === 'Fair' })) }))
vi.mock('@/app/(portal)/revenue/_lib/conts-orders', () => ({ loadContsView: async (_db: unknown, sub: string) => { feeds.asked.push(sub); return sub === 'Fair' ? null : VIEW } }))

const ctx = { today: '2026-12-26', month: '2026-12', link: (path: string) => `https://erp${path}`, user: { name: 'A' } } as unknown as ToolContext
const ask = async (given: Record<string, unknown> = {}) => {
  const t = DEPARTMENT.find(x => x.name === 'conts_sales_orders')!
  return t.run(readInput(t, given) as never, ctx) as Promise<Record<string, unknown> & { rows: Array<Record<string, unknown>> }>
}
beforeEach(() => { feeds.asked.length = 0 })

it('answers IR unless DC is named, with the page’s totals and each order’s two parts', async () => {
  const all = await ask()
  expect(all).toMatchObject({ sub_department: 'IR', billed_to: 'The Cont', venture_bills_pct: 10, orders: 3, total_sales: 300000, collected: 70000, venture_bills: 30000, to_claim_now: 5000, claimed: 5000, waiting_for_payment: 20000, claims: [{ invoice: 'INV-1', amount: 5000 }], open_in_portal: 'https://erp/revenue/ir?tab=claims' })
  expect(all.rows.map(r => r.order)).toEqual(['SO-1', 'SO-2', 'SO-3', 'SO-4'])
  expect(all.rows[0]).toMatchObject({ first_payment: { bills: 5000, standing: 'to claim now', paid_on: '2026-11-10' }, last_payment: { bills: 5000, standing: '0 of 4 paid' } })
  expect(all.rows[1]).toMatchObject({ first_payment: { standing: 'claimed', claimed_on: '2026-11-30', invoice: 'INV-1' } })
  expect(all.rows[3]).toMatchObject({ not_counted_because: 'Cancelled in the ERP' })
  await ask({ sub_department: 'dc' })
  expect(feeds.asked).toEqual(['IR', 'DC'])
})

it('lists what the page lists: to claim, waiting, claimed; a month; a name', async () => {
  const listed = async (given: Record<string, unknown>) => (await ask(given)).rows.map(r => r.order)
  expect([await listed({ state: 'due' }), await listed({ state: 'waiting' }), await listed({ state: 'claimed' }), await listed({ month: '2026-12' }), await listed({ search: 'lim' })]).toEqual([['SO-1'], ['SO-2', 'SO-3'], ['SO-2'], ['SO-3'], ['SO-3']])
})

it('says Fair’s come from elsewhere', async () => {
  await expect(ask({ sub_department: 'Fair' })).rejects.toThrow('Fair’s orders do not come from The Conts ERP')
})
