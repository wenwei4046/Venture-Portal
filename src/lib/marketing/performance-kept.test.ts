import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'

// Performance's rows, kept five minutes in the server's memory (27 Dec 2026 — twelve people read what two did, on a machine of 1.8 GB):
// asked for once by everybody the database answers alike, and never handed to anybody it would tell less.

vi.mock('server-only', () => ({}))
const now = vi.hoisted(() => ({ user: null as Partial<User> | null, agent: null as object | null }))
vi.mock('@/lib/auth', () => ({ getUser: async () => now.user }))
vi.mock('@/lib/mcp/session', () => ({ agentSession: () => now.agent }))
const [asked, answers, stands] = vi.hoisted(() => [[] as string[], [] as { data: unknown; error: { code: string } | null }[], { still: false }])
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: { p_from: string }) => {
      asked.push([name, args?.p_from].filter(Boolean).join(' '))
      if (stands.still) await new Promise(() => undefined)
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
  it('stays with somebody of whom the database did not say what they may do: they may hold the CRM for all anybody knows', async () => {
    const first = (await open(staff('eve', { actions: {} }))).data
    expect((await open(staff('ali'))).data).not.toBe(first)
    expect((await open(staff('eve', { actions: {} }))).data).toBe(first)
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
    await expect(kept('broken', async () => { throw new Error('no answer') }, () => true, 0)).rejects.toThrow('no answer')
    expect((await kept('broken', async () => 7, () => true, 0)).got).toBe(7)
  })
  // Twice on 27 Dec 2026 the database stood still: whoever came in the next five minutes waited for the first one's question.
  it('has an end: a database that stands still is not waited for, and the next to come has it asked anew', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    at('02:00:00')
    now.user = staff('mei')
    const { outletRows } = await load()
    stands.still = true
    try {
      const first = outletRows('2026-11-01')
      await vi.advanceTimersByTimeAsync(15_000)
      let said: unknown = 'still waiting'
      void Promise.all([first, outletRows('2026-11-01')]).then(x => { said = x })
      await vi.advanceTimersByTimeAsync(5_000)
      expect(said).toMatchObject([{ got: { data: null, error: { code: '57014' } } }, { got: { error: { code: '57014' } } }])
      expect(asked).toHaveLength(1)
    } finally { stands.still = false }
    const next = outletRows('2026-11-01')
    await vi.advanceTimersByTimeAsync(5)
    expect((await next).got).toMatchObject({ data: 'answer 2' })
    expect(vi.getTimerCount()).toBe(0)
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
  it('is let go of, however new, by what redraws a page of it: a price list, the stories, a showroom’s sheet', async () => {
    await open(staff('mei'))
    ;(await load()).letGoOfRows(0)
    expect((await open(staff('mei'))).data).toBe('answer 2')
    const src = join(process.cwd(), 'src')
    const redraw = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map(f => ({ f: f.replace(/\\/g, '/'), s: readFileSync(join(src, f), 'utf8') }))
      .filter(x => x.s.includes("revalidatePath('/marketing/performance"))
    expect(redraw.map(x => x.f).sort()).toEqual(['app/api/erp/v1/retail-prices/route.ts', 'app/api/pos/v1/product-stories/route.ts', 'lib/report/actions.ts'])
    for (const { f, s } of redraw) expect(s.split('letGoOfRows(0)').length, f).toBe(s.split("revalidatePath('/marketing/performance").length)
  })
  it('never grows past what a server has room for: the oldest goes', async () => {
    for (let i = 1; i <= 17; i++) await open(staff('mei'), `2026-01-${String(i).padStart(2, '0')}`)
    await open(staff('mei'), '2026-01-17')
    expect(asked).toHaveLength(17)
    await open(staff('mei'), '2026-01-01')
    expect(asked).toHaveLength(18)
  })
})
