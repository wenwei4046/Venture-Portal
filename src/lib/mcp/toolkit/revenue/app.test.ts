import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { opensFor, readInput, type ToolContext } from '../../tool'
import { REVENUE_APP } from './app'

vi.mock('server-only', () => ({}))
// The clock stands in the month these fixtures are of: a month nobody names is the office's own today (2027-01-01).
vi.hoisted(() => { vi.setSystemTime(new Date('2026-12-26T04:00:00Z')) })

/** A member (LUCAS, JASON under him) and a Principal ask the app's readers: whose they read, and that no cost comes out. */
const FAIR = '71709f7e-9f7c-4e28-80cf-ce21be336995'
const asked: string[] = []
const whom = (c?: { staffId: string }) => (c ? ` as ${c.staffId}` : '')
const score = (over: object) => ({ sales: 0, held: 0, orders: 0, kpiQty: 0, marginRevenue: 0, marginCost: 0, blindOrders: 0, lastOrder: null, ...over })
const jason = { staffId: 'jason', name: 'JASON', title: 'Revenue Specialist', uplineId: 'lucas', depth: 1, ...score({ sales: 10000, orders: 2, marginRevenue: 10000, marginCost: 6123.45 }) }
const order = (over: object) => ({
  id: 'o1', number: 'HC-SO-2612-001', ref: 'HC1', customer: 'Mei', date: '2026-12-05', sourceMonth: '2026-12', recognitionMonth: '2026-12', brand: 'AKEMI', booth: 'AKEMI', venue: 'MITEC', fairStart: null, fairEnd: null,
  organiser: null, week: '2026-12-04', revenue: 5000, margin: 38.4, kpiQty: 1, cleared: true, carried: false, manual: false, total: 5200, paid: 2000, depositNeeded: 1560, own: true, share: null,
  lines: [{ name: 'Mattress', code: 'M1', qty: 1, amount: 5000, goods: true, kpiQty: 1 }], ...over,
})
const book = { from: '2026-12', through: '2026-12', asOf: '2026-12-26T00:00:00Z', paysFrom: '2026-09', closedMonths: [], brandWeeks: {}, orders: [order({}), order({ id: 'o2', number: 'HC-SO-2612-002', customer: 'Tan', date: '2026-12-06', cleared: false, paid: 0 })] }
const people = [{ id: 'lucas', name: 'LUCAS', title: 'Team Assistant', rank: 'Rank C', parentId: null, self: true }, { id: 'jason', name: 'JASON', title: 'Revenue Specialist', rank: 'Rank F', parentId: 'lucas' }]
const ok = <T,>(data: T) => ({ ok: true as const, data })

vi.mock('@/lib/member/server', () => ({
  loadMemberData: async () => ({
    configured: true, profile: { id: 'lucas', name: 'LUCAS', salary: 3000 }, requests: [], memberships: [{ id: FAIR, schemeId: 's', name: 'Fair', title: 'Team Assistant', rank: 'Rank C', rate: 0.08, effective: '2026-08-01', capacity: 28, occupied: 25, people }],
    bands: [{ brand: 'AKEMI', key: 'Incentive Tier 1', kind: 'incentive', threshold: 36, multiplier: null, amount: 1000 }],
  }),
  loadMemberOrderBook: async (_s: string, from: string, until: string, c?: { staffId: string }) => { asked.push(`book ${from}..${until}${whom(c)}`); return ok(book) },
  loadMemberTeamOrderBook: async (_s: string, staff: string) => { asked.push(`team book of ${staff}`); return ok(book) },
  loadMemberInsight: async (m: string, c?: { staffId: string }) => {
    asked.push(`insight ${m}${whom(c)}`)
    return ok({ period: m, asOf: '', live: true, blocks: [{ membershipId: FAIR, schemeId: 's', department: 'Fair', me: { staffId: 'lucas', name: 'LUCAS', ...score({ sales: 5000, orders: 1 }) }, target: { rank: 'C', personal: 20000, months: 1, group: null, streak: null }, downline: [jason] }] })
  },
  loadDepartmentInsight: async (_s: string, from: string, until: string) => {
    asked.push(`whole ${from}..${until}`)
    return ok({ membershipId: FAIR, schemeId: 's', department: 'Fair', from, through: until, asOf: '', live: true, team: score({ sales: 15000, orders: 3, marginRevenue: 10000, marginCost: 6123.45 }), people: [jason], kpi: { enabled: false, threshold: null } })
  },
  loadDepartmentOrderBook: async () => { asked.push('whole book'); return ok(book) },
  loadMemberRequestHistory: async () => ok([]),
  loadMemberWaitingQueue: async () => ok([]),
}))
vi.mock('@/lib/member/share-server', () => ({
  loadShareRequests: async (c?: { staffId: string }) => { asked.push(`shares${whom(c)}`); return ok([{ orderNo: 'HC-SO-2612-001', owner: { name: 'LUCAS' }, parts: [{ name: 'JASON', answer: null }], status: 'partner', createdAt: '2026-12-20T02:00:00Z', note: 'We sold it together' }]) },
}))
vi.mock('@/lib/member/not-mine-server', () => ({ loadNotMineRequests: async (c?: { staffId: string }) => { asked.push(`not mine${whom(c)}`); return ok([]) } }))
vi.mock('@/lib/member/kpi-summary-server', () => {
  const kpi = { schemeId: 's', period: '2026-12', asOf: '2026-12-26T00:00:00Z', enabled: true, items: [{ productCode: 'M1', label: 'Mattress', quantity: 1 }], total: 1, threshold: null, hit: null }
  return { loadMemberKpiSummary: async () => ok(kpi), loadMemberTeamKpiSummary: async () => ok(kpi) }
})
vi.mock('@/app/(member)/member/arena-actions', () => {
  const arena = (period: string, c?: { staffId: string }) => {
    asked.push(`arena ${period}${whom(c)}`)
    const brands = { AKEMI: score({ sales: 10000, orders: 2, marginRevenue: 10000, marginCost: 6123.45 }) }
    return ok({ membershipId: FAIR, department: 'Fair', selfId: 'lucas', period, window: 'monthly', from: period, through: period, asOf: '', live: true, tiers: [], brandWeeks: null, final: true, brands: [{ code: 'AKEMI', name: 'Akemi' }], people: [{ id: 'jason', name: 'JASON', self: false, ...brands.AKEMI, brands }] })
  }
  return { fetchMemberArena: async (_s: string, period: string, _w: string, c?: { staffId: string }) => arena(period, c), fetchDepartmentArena: async (_s: string, period: string) => arena(period) }
})

const MEMBER = { id: 'u1', name: 'LUCAS', role: 'revenue_member', permissions: ['member_portal', 'member_insight', 'member_requests', 'member_quote'], tabs: ['rev.insight.view'] } as unknown as User
const PRINCIPAL = { id: 'u2', name: 'LOO', role: 'principal', permissions: [], tabs: [] } as unknown as User
const ask = async (user: User, name: string, given: Record<string, unknown> = {}) => {
  const t = REVENUE_APP.find(x => x.name === name)!
  const ctx = { today: '2026-12-26', month: '2026-12', link: (path: string) => `https://erp${path}`, user } as unknown as ToolContext
  const answer = await t.run(readInput(t, given) as never, ctx)
  // Never a cost, nor what one would give away (the app says neither to a member).
  expect(JSON.stringify(answer)).not.toMatch(/6123|3876|cost"|marginCost|divisor/i)
  return answer as Record<string, unknown>
}
beforeEach(() => { asked.length = 0 })

describe('the Revenue app’s tools', () => {
  it('answer a member about themselves, their target and their team', async () => {
    const answer = await ask(MEMBER, 'my_sales')
    expect(asked).toEqual(['book 2026-12..2026-12', 'insight 2026-12'])
    expect(answer).toMatchObject({
      who: 'LUCAS', sub_department: 'Fair', sales: { counted: 5000, orders: 1, target: 20000, still_to_go: 15000, waiting_for_a_deposit: { orders: 1, sales: 5000 } }, margin: { overall_pct: 38.4, tier_every_brand_reaches: 'Incentive Tier 1' },
      brands: [{ brand: 'Akemi', sales: 5000, orders: 1, margin_pct: 38.4, tier: 'Incentive Tier 1' }], kpi: { items_sold: 1, items: [{ item: 'Mattress', sold: 1 }] }, team: { people: 2, sales: 15000, members: [{ name: 'JASON', sales: 10000, margin: '38.8%' }] },
      open_in_portal: `https://erp/member?page=insight&department=${FAIR}`,
    })
  })

  it('read somebody of a member’s team as the team’s own reader lets them, never as a Principal does', async () => {
    const answer = await ask(MEMBER, 'my_sales_orders', { person: 'jason', status: 'counted' })
    expect(asked).toEqual(['team book of jason'])
    expect(answer).toMatchObject({ who: 'JASON', counted: { orders: 1, sales: 5000 }, rows: [{ order: 'HC-SO-2612-001', status: 'Deposit cleared', margin_pct: 38.4, items: [{ item: 'Mattress', qty: 1 }] }] })
    // Oneself by name is oneself.
    asked.length = 0
    await ask(MEMBER, 'my_sales', { person: 'LUCAS' })
    expect(asked[0]).toBe('book 2026-12..2026-12')
  })

  it('read anybody for the Principal, and the whole sub-department for nobody — its bills a month at a time', async () => {
    expect(await ask(PRINCIPAL, 'my_sales', { person: 'jason' })).toMatchObject({ who: 'JASON' })
    expect(asked).toEqual(['book 2026-12..2026-12 as jason', 'insight 2026-12 as jason'])
    asked.length = 0
    expect(await ask(PRINCIPAL, 'my_sales')).toMatchObject({ who: 'All of Fair', sales: { counted: 5000 } })
    expect(asked).toEqual(['whole 2026-12..2026-12', 'whole book'])
    asked.length = 0
    expect(await ask(PRINCIPAL, 'my_sales', { period: 'year' })).toMatchObject({ whole_sub_department: { sales: 15000, margin_pct: 38.8 } })
    await expect(ask(PRINCIPAL, 'my_sales_orders', { period: 'year' })).rejects.toThrow('read a month at a time')
    expect(asked).not.toContain('whole book')
  })

  it('show a member nobody else’s requests or brand weeks, and ask a Principal whose', async () => {
    for (const name of ['revenue_requests', 'my_brand_weeks']) {
      await expect(ask(MEMBER, name, { person: 'JASON' })).rejects.toThrow('A member’s app shows their own')
      await expect(ask(PRINCIPAL, name)).rejects.toThrow('Name whose')
    }
  })

  it('read a member their own requests about a bill, and a Principal the one they view’s', async () => {
    const requests = { ...MEMBER, tabs: ['rev.requests.view'] } as unknown as User
    expect(await ask(requests, 'revenue_requests')).toMatchObject({ who: 'LUCAS', share_a_bill: [{ order: 'HC-SO-2612-001', from: 'LUCAS', with: 'JASON', reason: 'We sold it together' }] })
    expect(asked).toEqual(['shares', 'not mine'])
    asked.length = 0
    await ask(PRINCIPAL, 'revenue_requests', { person: 'jason' })
    expect(asked).toEqual(['shares as jason', 'not mine as jason'])
  })

  it('rank the Arena, and work a championship out month by month, never twelve of them', async () => {
    expect(await ask(MEMBER, 'arena')).toMatchObject({ people: [{ name: 'JASON', sales_place: 1, sales: 10000, margin_place: 1, margin_pct: 38.8 }] })
    asked.length = 0
    expect(await ask(MEMBER, 'arena', { board: 'championship', period: 'quarter' })).toMatchObject({ months_counted: ['2026-10', '2026-11', '2026-12'], standings: [{ place: 1, name: 'JASON' }] })
    expect(asked).toEqual(['arena 2026-10', 'arena 2026-11', 'arena 2026-12'])
    await expect(ask(MEMBER, 'arena', { board: 'championship', period: 'year' })).rejects.toThrow('a month or a quarter at a time')
  })

  it('open for whoever the app’s pages open for', () => {
    const open = (user: User, pages: string[] | null) => REVENUE_APP.filter(t => opensFor(t, { pages, user })).map(t => t.name)
    expect(open(MEMBER, ['rev.insight', 'rev.quote'])).toEqual(['my_sales', 'my_sales_orders', 'quote_products'])
    expect(open(PRINCIPAL, null)).not.toContain('quote_products')
    expect(open({ ...MEMBER, permissions: ['revenue'] } as User, ['rev.insight', 'rev.arena', 'rev.team', 'rev.scheme', 'rev.requests'])).toEqual([])
  })
})
