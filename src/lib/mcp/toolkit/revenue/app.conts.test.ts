import { beforeEach, expect, it, vi } from 'vitest'
import type { ContsBook, ContsOrder } from '@/lib/member/conts-book'
import { readInput, type ToolContext } from '../../tool'
import { REVENUE_APP } from './app'

// The clock stands in the month these fixtures are of: a month nobody names is the office's own today (2027-01-01).
vi.hoisted(() => { vi.setSystemTime(new Date('2026-12-26T04:00:00Z')) })

// IR's and DC's Insight as an AI is told it (2026-12-26): The Conts ERP's sales orders, the app's own figures — no margin, no KPI.
const step = (label: string, bp: number, amount: number, received: boolean) => ({ label, bp, amount, paid: received ? amount : 0, waiting: 0, received })
const order = (doc: string, over: Partial<ContsOrder> = {}): ContsOrder => ({
  doc, id: doc, date: '2026-12-18', month: '2026-12', customer: 'MR WONG', project: 'SKY', total: 10000, paid: 0, balance: 10000, collected: over.paid ?? 0,
  steps: [step('1ST PAYMENT', 3000, 3000, false), step('2ND PAYMENT', 3000, 3000, false), step('3RD PAYMENT', 3000, 3000, false), step('4TH PAYMENT', 1000, 1000, false)],
  payments: [], firstIn: false, firstOn: null, paidUp: false, fullOn: null, stopped: null, seller: { id: 'hec', name: 'HECTOR' }, holders: [{ id: 'hec', name: 'HECTOR', part: 1 }], chat: null, canLink: true, ...over,
})
const BOOK: ContsBook = { syncedAt: '2026-12-26T01:00:00Z', tranches: null, orders: [
  order('SO-1', { paid: 3000, balance: 7000, firstIn: true, firstOn: '2026-12-19', steps: [step('1ST PAYMENT', 3000, 3000, true), step('2ND PAYMENT', 7000, 7000, false)],
    chat: { contact: 'c1', by: 'HECTOR', at: '2026-12-20T01:00:00Z', who: { name: 'Mr Goh', channel: 'whatsapp', ad: 'Video ad · Skyline launch', since: '2026-12-01T02:00:00Z' } } }),
  order('SO-2', { seller: { id: 'wei', name: 'WEI SHUN' }, holders: [{ id: 'wei', name: 'WEI SHUN', part: 0.5 }, { id: 'hec', name: 'HECTOR', part: 0.5 }], total: 4000, balance: 4000 }),
  order('SO-3', { stopped: 'Cancelled in the ERP', total: 99999 }), order('SO-4', { month: '2026-11', date: '2026-11-02', total: 700 }),
] }
const member = vi.hoisted(() => ({ asked: [] as unknown[][], sub: 'IR' }))
vi.mock('@/lib/member/server', () => ({
  loadMemberData: async () => ({ configured: true, profile: { id: 'hec', name: 'HECTOR' }, bands: [],
    memberships: [{ id: 'sub', schemeId: 'x', name: member.sub, code: '', title: 'Revenue Specialist', people: [{ id: 'hec', name: 'HECTOR', self: true, title: 'RS' }, { id: 'wei', name: 'WEI SHUN', self: false, title: 'RS' }] }] }),
  loadMemberOrderBook: async () => ({ ok: false, error: 'The bills of Fair were asked for.' }), loadMemberInsight: async () => ({ ok: false, error: 'none' }), loadMemberInsightRange: async () => ({ ok: false, error: 'none' }),
}))
vi.mock('@/lib/member/kpi-summary-server', () => ({ loadMemberKpiSummary: async () => ({ ok: false, error: 'none' }), loadMemberTeamKpiSummary: async () => ({ ok: false, error: 'none' }) }))
vi.mock('@/lib/member/conts-book-server', () => ({ loadContsBook: async (...a: unknown[]) => { member.asked.push(a); return { ok: true, data: BOOK } } }))

const ctx = { today: '2026-12-26', month: '2026-12', link: (path: string) => `https://erp${path}`, user: { role: 'revenue_member', permissions: ['member_insight'] } } as unknown as ToolContext
const ask = async (name: string, given: Record<string, unknown> = {}) => {
  const t = REVENUE_APP.find(x => x.name === name)!
  return t.run(readInput(t, given) as never, ctx) as Promise<Record<string, unknown> & { rows: Array<Record<string, unknown>> }>
}
beforeEach(() => { member.asked.length = 0; member.sub = 'IR'; BOOK.tranches = null })

it('says what was signed, what came in and which payments are in — one’s own, then each salesperson', async () => {
  const mine = await ask('my_sales')
  expect(member.asked).toEqual([['sub', undefined, false]])
  expect(mine).toMatchObject({ who: 'HECTOR', sub_department: 'IR', sales: 12000, sales_orders: 2, received: 3000, to_come: 9000, first_payment_in: 1, paid_in_full: 0 })
  expect(mine.by_salesperson).toEqual([
    { name: 'HECTOR', sales: 12000, sales_orders: 2, received: 3000, first_payment_in: 1, paid_in_full: 0 }, { name: 'WEI SHUN', sales: 2000, sales_orders: 1, received: 0, first_payment_in: 0, paid_in_full: 0 }])
  expect(JSON.stringify(mine)).not.toMatch(/margin_pct|cost/)
  expect(await ask('my_sales', { person: 'WEI SHUN' })).toMatchObject({ who: 'WEI SHUN', sales: 2000, sales_orders: 1 })
})

it('lists the orders with each payment and the ad that brought the customer', async () => {
  const all = await ask('my_sales_orders')
  expect(all).toMatchObject({ sales_orders: 2, total: 14000, received: 3000 })
  expect(all.rows.map(r => [r.order, r.standing, r.chat])).toEqual([
    ['SO-3', 'Cancelled', 'No chat linked'], ['SO-2', 'Waiting for 1st payment', 'No chat linked'],
    ['SO-1', '1 of 2 payments in', { customer: 'Mr Goh', ad: 'Video ad · Skyline launch', first_message: '2026-12-01 10:00' }]])
  expect(all.rows[2].payments).toEqual([{ payment: '1st payment', percent: 30, amount: 3000, received: 3000, in: true }, { payment: '2nd payment', percent: 70, amount: 7000, received: 0, in: false }])
  expect(all.rows[1]).toMatchObject({ salesperson: 'WEI SHUN', shared: 'WEI SHUN 50%, HECTOR 50%' })
  const listed = async (given: Record<string, unknown>) => (await ask('my_sales_orders', given)).rows.map(r => r.order)
  expect([await listed({ status: 'counted' }), await listed({ status: 'waiting_for_deposit' }), await listed({ status: 'cost_pending' }), await listed({ search: 'skyline' }), await listed({ month: '2026-11' })])
    .toEqual([['SO-1'], ['SO-2'], [], ['SO-1'], ['SO-4']])
})

it('leaves Fair to its own bills', async () => {
  member.sub = 'Fair'
  await expect(ask('my_sales')).rejects.toThrow()
  expect(member.asked).toEqual([])
})

// 2026-12-26: Rules' own payment tranches take the place of the ERP's 1st and last payment.
it('reads our own payment tranches, once Rules has them', async () => {
  BOOK.tranches = [{ paid: 0.3, pays: 0.5 }, { paid: 1, pays: 0.5 }]
  const mine = await ask('my_sales')
  expect(mine).toMatchObject({ sales_orders: 2, first_tranche_in: 1, last_tranche_in: 0 })
  expect(mine).not.toHaveProperty('first_payment_in')
  expect(mine.note).toContain('Commission is paid out as the customer pays: 30% paid → 50%, 100% paid → 50%')
  const listed = await ask('my_sales_orders', { status: 'counted' })
  expect(listed.rows.map(r => r.order)).toEqual(['SO-1'])
  expect(listed.rows[0].commission).toEqual([{ when: '30% paid', needs: 'RM 3,000', pays: '50% of commission', collected: true }, { when: '100% paid', needs: 'RM 10,000', pays: '50% of commission', collected: false, still: 'RM 7,000 to come' }])
})
