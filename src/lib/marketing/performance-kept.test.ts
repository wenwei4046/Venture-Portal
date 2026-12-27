import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'

// Performance's rows, kept five minutes in the server's memory (27 Dec 2026 — twelve people read what two did, on a machine of 1.8 GB):
// asked for once by everybody the database answers alike, and never handed to anybody it would tell less.

vi.mock('server-only', () => ({}))
const now = vi.hoisted(() => ({ user: null as Partial<User> | null, agent: null as object | null }))
vi.mock('@/lib/auth', () => ({ getUser: async () => now.user }))
vi.mock('@/lib/mcp/session', () => ({ agentSession: () => now.agent }))
const [asked, answers] = vi.hoisted(() => [[] as string[], [] as { data: unknown; error: { code: string } | null }[]])
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: { p_from: string }) => {
      asked.push([name, args?.p_from].filter(Boolean).join(' '))
      await new Promise(r => setTimeout(r, 5))
      return answers.shift() ?? { data: `answer ${asked.length}`, error: null }
    },
  }),
}))

const MONEY = ['mkt.perf_overview.view', 'mkt.perf_ads.view', 'mkt.perf_products.view']
const staff = (id: string, over: Partial<User> = {}): Partial<User> => ({ id, tabs: [...MONEY, 'mkt.perf_social.view'], actions: { 'marketing.view': 'all' }, ...over })
const at = (time: string) => vi.setSystemTime(new Date(`2026-12-27T${time}Z`))
const load = () => import('./performance-kept')
/** One person's opening of a page that counts its outlets from November. */
const open = async (who: Partial<User>, from: string | null = '2026-11-01') => {
  now.user = who
  const r = await (await load()).outletRows(from)
  return { data: r.got.data as unknown, at: new Date(r.at).toISOString().slice(11, 19) }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] })
  at('02:00:00')
  asked.length = answers.length = 0
  now.agent = null
  return () => { vi.useRealTimers() }
})

describe('what the database answered for Performance', () => {
  it('is asked for once in five minutes, by everybody of Marketing with the same pages open', async () => {
    expect(await open(staff('mei'))).toEqual({ data: 'answer 1', at: '02:00:00' })
    at('02:04:59')
    expect(await open(staff('ali'))).toEqual({ data: 'answer 1', at: '02:00:00' })
    expect(asked).toEqual(['mkt_perf_outlets 2026-11-01'])
    // Other days are another question.
    await open(staff('ali'), '2026-01-01')
    await open(staff('ali'), null)
    expect(asked.slice(1)).toEqual(['mkt_perf_outlets 2026-01-01', 'mkt_perf_outlets'])
    at('02:05:00')
    expect(await open(staff('mei'))).toEqual({ data: 'answer 4', at: '02:05:00' })
  })
  it('is waited for while it is on its way: twelve at once ask once', async () => {
    now.user = staff('mei')
    const { orderRows } = await load()
    const got = await Promise.all(Array.from({ length: 12 }, () => orderRows('2026-11-01')))
    expect(asked).toEqual(['report_erp_read 2026-11-01'])
    expect(new Set(got.map(r => r.got)).size).toBe(1)
  })
  it('is never handed to somebody it would tell less, nor to somebody it would tell more', async () => {
    await open(staff('mei'))
    // Products taken off: no word of what was bought.
    await open(staff('ali', { tabs: MONEY.slice(0, 2) }))
    // The CRM's: who sold an order is said to them, and to nobody else.
    const boss = staff('boss', { actions: { 'marketing.view': 'all', 'crm.view': 'all' } })
    expect((await open(boss)).data).toBe('answer 3')
    expect((await open(staff('lee'))).data).toBe('answer 1')
    expect((await open(boss)).data).toBe('answer 3')
    expect((await open({ ...boss, id: 'director' })).data).toBe('answer 4')
    // The posts alone say nothing of the money: that page is no difference.
    expect((await open(staff('sia', { tabs: MONEY }))).data).toBe('answer 1')
    // A showroom's manager in Lead View is told what was in its orders, Products open or not.
    expect((await open(staff('ann', { actions: { 'marketing.view': 'all', 'leads.view': 'own' } }))).data).toBe('answer 5')
    // Two with none of the pages of money open are not known to be alike.
    const posts = { tabs: ['mkt.perf_social.view'] }
    expect([(await open(staff('ben', posts))).data, (await open(staff('cat', posts))).data, (await open(staff('ben', posts))).data]).toEqual(['answer 6', 'answer 7', 'answer 6'])
  })
  it('is asked for each time by an AI, and by whoever views as somebody: the answer is not made for the pages they have', async () => {
    await open(staff('mei'))
    now.agent = {}
    expect((await open(staff('mei'))).data).toBe('answer 2')
    now.agent = null
    expect((await open(staff('mei', { viewingAs: { id: 'mei', name: 'Mei' } }))).data).toBe('answer 3')
    expect((await open(staff('mei'))).data).toBe('answer 1')
  })
  it('is not kept when it was refused or not given', async () => {
    answers.push({ data: null, error: { code: '42501' } })
    expect((await open(staff('mei'))).data).toBe(null)
    expect((await open(staff('mei'))).data).toBe('answer 2')
    const { kept } = await load()
    await expect(kept('broken', async () => { throw new Error('no answer') }, () => true)).rejects.toThrow('no answer')
    expect((await kept('broken', async () => 7, () => true)).got).toBe(7)
  })
  it('is let go of by Read again — but what was read half a minute ago is as new as it gets', async () => {
    await open(staff('mei'))
    at('02:00:29')
    ;(await load()).letGoOfRows()
    expect((await open(staff('mei'))).data).toBe('answer 1')
    at('02:00:30')
    ;(await load()).letGoOfRows()
    expect(await open(staff('mei'))).toEqual({ data: 'answer 2', at: '02:00:30' })
  })
  it('never grows past what a server has room for: the oldest goes', async () => {
    for (let i = 1; i <= 17; i++) await open(staff('mei'), `2026-01-${String(i).padStart(2, '0')}`)
    await open(staff('mei'), '2026-01-17')
    expect(asked).toHaveLength(17)
    await open(staff('mei'), '2026-01-01')
    expect(asked).toHaveLength(18)
  })
})
