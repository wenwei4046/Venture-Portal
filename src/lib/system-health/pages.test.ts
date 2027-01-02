// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OPEN_PAGES, PAGE_TABS } from '@/lib/page-tabs'
import type { Report } from './check-in'

// How long the pages took to open, by what people's own browsers wrote down. A database stands in.
vi.mock('server-only', () => ({}))
const handed = vi.hoisted(() => [] as Report[])
vi.mock('./check-in', () => ({ hand: async (r: Report) => { handed.push(r) } }))
import { lookAtPages, pageKey, pageName } from './pages'

const NOW = Date.parse('2027-01-05T07:00:00Z')
const MIN = 60_000
interface Row { user_id: string | null; resource_id: string | null; action: string | null; metadata: object | null; created_at: string }
let rows: Row[]
let asked: { filters: string[]; range: [number, number] }[]
let broken: { code: string } | null
const db = {
  from: (table: string) => {
    expect(table).toBe('access_log')
    const one = { filters: [] as string[], range: [0, 0] as [number, number] }
    const q = {
      select: (columns: string) => { one.filters.push(columns); return q },
      eq: (column: string, v: string) => { one.filters.push(`${column}=${v}`); return q },
      gt: (column: string, v: string) => { one.filters.push(`${column}>${v}`); return q },
      order: (column: string, { ascending }: { ascending: boolean }) => { one.filters.push(`${column} ${ascending ? 'up' : 'down'}`); return q },
      range: async (from: number, to: number) => {
        one.range = [from, to]
        asked.push(one)
        return broken ? { data: null, error: broken } : { data: [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(from, to + 1), error: null }
      },
    }
    return q
  },
} as unknown as SupabaseClient

const row = (path: string, ago: number, over: Partial<Row> = {}): Row => ({ user_id: 'a', resource_id: path, action: 'view', metadata: null, created_at: new Date(NOW - ago * MIN).toISOString(), ...over })
/** So many openings of a page, one a minute until `ago` minutes ago; the row of the next says how long each took, as the browser writes it. */
const opened = (path: string, ms: readonly number[], { first = false, ago = 0 } = {}) =>
  ms.forEach((each, i) => rows.push(row(path, ago + ms.length - i), row('/elsewhere-that-is-no-page', ago + ms.length - i - 0.5, { metadata: { before: { path, ms: each, first } } })))
const crashed = (path: string, times: number, { who = ['a', 'b'], error = 'TypeError' as unknown, ago = 1 } = {}) => {
  for (let i = 0; i < times; i++) rows.push(row(path, ago + i), row(path, ago + i - 0.1, { action: 'crash', user_id: who[i % who.length], metadata: { error } }))
}
const times = (n: number, ms: number) => Array.from({ length: n }, () => ms)
const look = async () => {
  handed.length = 0
  await lookAtPages(db)
  expect(handed).toHaveLength(1)
  return handed[0]
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  rows = []
  asked = []
  handed.length = 0
  broken = null
})

describe('the hourly look at the pages', () => {
  // The same file is what the watch takes (watch/test/pages.test.ts): neither half changes alone.
  it('as the sample both halves are held to: one that is slow, one that breaks, three that are well, one opened too seldom', async () => {
    opened('/hr-costing/payroll/2026-12', times(12, 4200))
    opened('/payments', times(30, 700))
    opened('/dashboard', times(10, 1500))
    opened('/member?page=quote', times(11, 5100), { first: true })
    opened('/fund-in/3f0e8a52-7d0b-4c0e-9f43-1d1a2b3c4d5e', times(3, 400))
    opened('/marketing/calendar', times(3, 300))
    crashed('/marketing/calendar', 3)
    const sample: unknown = JSON.parse(readFileSync(resolve(process.cwd(), 'watch/test/pages-report.sample.json'), 'utf8'))
    const said = await look()
    expect(said, JSON.stringify(said, null, 2)).toEqual(sample)
    // All of them together, what breaks, and then the slowest first.
    expect(Object.keys(said.steps)).toEqual(['every-page', 'marketing-calendar', 'member', 'hr-costing-payroll-period', 'dashboard', 'payments'])
  })

  it('reads the last day, the newest first, and all of it', async () => {
    opened('/payments', times(1100, 100))
    const { notes } = await look()
    expect(asked.map(a => a.range)).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
    expect(asked[0].filters).toEqual(['user_id, resource_id, action, metadata, created_at', 'resource_type=page', 'created_at>2027-01-04T07:00:00.000Z', 'created_at down'])
    expect(notes!['every-page']).toBe('usually 0.1 s · 1 in 10 over 0.1 s · opened 1,100 times in 24 hours')
  })

  it('no address leaves the portal, nor anybody’s name or id', async () => {
    opened('/team/people/3f0e8a52-7d0b-4c0e-9f43-1d1a2b3c4d5e', times(12, 9000))
    opened('/somebody/of-mr-tan', times(12, 9000))
    opened('/member?page=account&view=mr-tan', times(12, 9000))
    opened('/memberships', times(12, 9000))
    crashed('/payments', 3, { who: ['user-of-mr-tan', 'b'] })
    const said = await look()
    expect(JSON.stringify(said)).not.toMatch(/3f0e8a52|tan/)
    expect(said.names).toEqual({ 'every-page': 'Every page', payments: 'Payments · /payments', 'team-people-id': 'People Management · /team/people/[id]', member: 'Revenue app · /member' })
    // What is no page of the portal's is not counted either.
    expect(said.notes!['every-page']).toContain('opened 27 times')
  })

  // Twelve of them ask no tab, and were passed over: a thousand openings of the Overview at twenty seconds each, and all was well.
  it('every page is counted, those that ask no tab and the phone apps among them', async () => {
    for (const path of ['/dashboard', '/approvals/3f0e8a52', '/it-support']) opened(path, times(10, 20_000))
    crashed('/fin-app/daily/2027-01-05', 3)
    expect((await look()).names).toMatchObject({ dashboard: 'Overview · /dashboard', 'approvals-id': '/approvals/[id]', 'it-support': '/it-support', 'fin-app': 'Finance app · /fin-app' })
  })

  it('a page is slow where more than half of its last twenty were: three seconds from a press, six for the first page of a window', async () => {
    const how = async (...openings: Parameters<typeof opened>[]) => {
      rows = []
      for (const each of openings) opened(...each)
      return (await look()).steps.payments
    }
    expect(await how(['/payments', [...times(10, 3000), ...times(10, 3001)]])).toBe('ok')
    expect(await how(['/payments', [...times(9, 3000), ...times(11, 3001)]])).toBe('slow')
    expect(await how(['/payments', times(20, 6000), { first: true }])).toBe('ok')
    expect(await how(['/payments', times(20, 6001), { first: true }])).toBe('slow')
    // What was slow before the repair counts no more once twenty have come after it.
    expect(await how(['/payments', times(40, 9000), { ago: 300 }], ['/payments', times(20, 800)])).toBe('ok')
  })

  it('opened too seldom, nothing is said of it: the watch leaves it as it was', async () => {
    opened('/payments', times(9, 9000))
    opened('/receipts', times(10, 100))
    const said = await look()
    expect(said).toMatchObject({ same: true, steps: { 'every-page': 'skipped', receipts: 'ok' } })
    expect(Object.keys(said.steps)).not.toContain('payments')
  })

  it('all of them together are well only where enough was measured', async () => {
    opened('/payments', times(49, 100))
    expect((await look()).steps['every-page']).toBe('skipped')
    opened('/receipts', times(1, 100))
    expect((await look()).steps['every-page']).toBe('ok')
    // Opened, and none of it measured: as in the first hour of it.
    rows = Array.from({ length: 1400 }, (_, i) => row('/payments', i / 2))
    expect(await look()).toMatchObject({ steps: { 'every-page': 'skipped' }, notes: { 'every-page': 'opened 1,400 times in 24 hours' } })
  })

  it('where all of them are slow at once it is that, and no page’s own', async () => {
    for (const path of ['/payments', '/receipts', '/fund-in', '/fund-out', '/approvals']) opened(path, times(20, 9000))
    expect((await look()).steps).toEqual({ 'every-page': 'slow' })
    // By the last hundred of them: what was so this morning is over.
    opened('/team/people', times(100, 200), { ago: -200 })
    rows.forEach(r => { r.created_at = new Date(Date.parse(r.created_at) - 200 * MIN).toISOString() })
    expect((await look()).steps['every-page']).toBe('ok')
  })

  it('whatever is wrong is shown, beyond the slowest twelve too', async () => {
    const routes = Object.keys(PAGE_TABS).filter(r => !r.includes('[')).slice(0, 16)
    opened(routes[0], times(100, 100))
    routes.slice(1).forEach(route => opened(route, times(10, 4000), { ago: 200 }))
    const { steps, names } = await look()
    expect(Object.values(steps).filter(how => how === 'slow')).toHaveLength(15)
    expect(Object.keys(names!)).toHaveLength(16)
  })

  it('a time that is none is no time', async () => {
    for (const before of [{ path: '/payments', ms: 'long', first: false }, { path: '/payments', ms: -5, first: false }, { path: 7, ms: 9000 }, {}, null]) rows.push(row('/receipts', 1, { metadata: { before } }))
    expect((await look()).notes!['every-page']).toBe('opened 5 times in 24 hours')
  })

  it('the slowest twelve are shown, and every one that is well says so: that is how the watch knows that it is over', async () => {
    const routes = Object.keys(PAGE_TABS).filter(r => !r.includes('[')).slice(0, 60)
    routes.forEach((route, i) => opened(route, times(10, 100 + i)))
    const said = await look()
    expect(Object.keys(said.names!)).toEqual(['every-page', ...routes.slice(-12).reverse().map(pageKey)])
    expect(Object.keys(said.steps)).toHaveLength(61)
    expect(Object.values(said.steps).every(how => how === 'ok')).toBe(true)
  })

  it('never throws, and then says nothing', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    broken = { code: '57014' }
    await expect(lookAtPages(db)).resolves.toBeUndefined()
    expect(handed).toHaveLength(0)
    expect(quiet).toHaveBeenCalledWith('[pages] not looked at', '57014')
  })

  it('every page there is has a key and a name the watch takes, and no two the same; the longest report there can be is taken', async () => {
    const routes = [...Object.keys(PAGE_TABS), ...OPEN_PAGES, '/member', '/fin-app', '/hr-app', '/lead-app', '/mkt-app']
    for (const route of routes) {
      expect(pageKey(route), route).toMatch(/^[a-z][a-z0-9-]{0,39}$/)
      expect(pageName(route), route).toMatch(/^[^\p{Cc}\p{Cf}<>]{1,80}$/u)
    }
    expect(new Set(routes.map(pageKey)).size).toBe(routes.length)
    for (const route of routes) opened(route.replace(/\[\w+\]/g, 'x'), times(10, 9999))
    rows.forEach((r, i) => { r.created_at = new Date(NOW - i * 1000).toISOString() })
    const said = await look()
    // watch/src/jobs.ts: 200 steps and 20,000 characters, with the list of every job beside them.
    expect(Object.keys(said.steps).length).toBeLessThanOrEqual(200)
    expect(JSON.stringify(said).length).toBeLessThan(20_000 - 1000)
  })
})

describe('a page that breaks in the browser', () => {
  it('three times within the day, for two people: told at once, with when it was last and what it was called', async () => {
    opened('/payments', times(300, 100))
    crashed('/payments', 2, { error: 'RangeError', ago: 90 })
    expect((await look()).steps.payments).toBe('ok')
    crashed('/payments', 1, { who: ['b'], error: 'NotFoundError' })
    expect(await look()).toMatchObject({ steps: { payments: 'crashed' }, once: ['payments'], notes: { payments: '3 times in 24 hours · last 5 Jan 14:59 · NotFoundError' } })
  })

  // A browser that translates the page breaks it for whoever uses it, and for nobody else.
  it('for one person alone it is that person’s browser, unless the page breaks every other time', async () => {
    opened('/payments', times(300, 100))
    crashed('/payments', 20, { who: ['a'] })
    expect((await look()).steps.payments).toBe('ok')
    rows = []
    crashed('/director-pool', 3, { who: ['a'] })
    expect((await look()).steps['director-pool']).toBe('crashed')
    opened('/director-pool', times(3, 100))
    expect((await look()).steps['director-pool']).toBe('crashed')
    opened('/director-pool', times(1, 100))
    expect((await look()).steps['director-pool']).toBeUndefined()
  })

  it('whoever is signed in writes the row: what is no name of an error is not handed on', async () => {
    crashed('/payments', 3, { error: 'of Mr Tan: no' })
    expect((await look()).notes!.payments).toBe('3 times in 24 hours · last 5 Jan 14:59')
  })

  it('more than five at once, and it is what stands around them all', async () => {
    const paths = ['/payments', '/receipts', '/fund-in', '/fund-out', '/approvals', '/claims']
    paths.slice(0, 5).forEach(path => crashed(path, 3))
    expect(Object.values((await look()).steps)).toEqual(['skipped', ...times(5, 0).map(() => 'crashed')])
    crashed(paths[5], 4, { ago: 30 })
    // Opened since, and well: when it broke last is another page's to say.
    rows.push(row(paths[5], 0))
    expect(await look()).toMatchObject({ steps: { 'every-page': 'crashed' }, once: ['every-page'], notes: { 'every-page': '6 pages · 19 times in 24 hours · last 5 Jan 14:59 · TypeError' } })
  })
})
