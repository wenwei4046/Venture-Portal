// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PAGE_TABS } from '@/lib/page-tabs'
import type { Report } from './check-in'

// How long the pages took to open, by what people's own browsers wrote down. A database stands in.
vi.mock('server-only', () => ({}))
const handed = vi.hoisted(() => [] as Report[])
vi.mock('./check-in', () => ({ hand: async (r: Report) => { handed.push(r) } }))
import { lookAtPages, pageKey, pageName } from './pages'

const NOW = Date.parse('2027-01-05T07:00:00Z')
const MIN = 60_000
interface Row { resource_id: string | null; action: string | null; metadata: object | null; created_at: string }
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

let clock: number
/** So many openings of a page, one a minute, the last one now. */
const opened = (path: string, ms: readonly (number | null)[], over: Partial<Row> = {}, first = false) =>
  ms.forEach((each, i) => rows.push({ resource_id: path, action: 'view', metadata: each === null ? null : { ms: each, first }, created_at: new Date(clock - (ms.length - i) * MIN).toISOString(), ...over }))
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
  clock = NOW
  rows = []
  asked = []
  handed.length = 0
  broken = null
})

describe('the hourly look at the pages', () => {
  // The same file is what the watch takes (watch/test/pages.test.ts): neither half changes alone.
  it('as the sample both halves are held to: one that is slow, one that breaks, two that are well, one opened too seldom', async () => {
    opened('/hr-costing/payroll/2026-12', times(12, 4200))
    opened('/payments', [900, ...times(30, 700)])
    opened('/member?page=quote', times(11, 5100), {}, true)
    opened('/fund-in/3f0e8a52-7d0b-4c0e-9f43-1d1a2b3c4d5e', times(3, 400))
    opened('/marketing/calendar', times(3, 300))
    opened('/marketing/calendar', [0, 0, 0], { action: 'crash', metadata: { error: 'TypeError' } })
    const sample: unknown = JSON.parse(readFileSync(resolve(process.cwd(), 'watch/test/pages-report.sample.json'), 'utf8'))
    const said = await look()
    expect(said, JSON.stringify(said, null, 2)).toEqual(sample)
    // All of them together, what breaks, and then the slowest first.
    expect(Object.keys(said.steps)).toEqual(['every-page', 'marketing-calendar', 'member', 'hr-costing-payroll-period', 'payments'])
  })

  it('reads the last day, the newest first, and all of it', async () => {
    opened('/payments', times(2300, 100))
    const { notes } = await look()
    expect(asked.map(a => a.range)).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
    expect(asked[0].filters).toEqual(['resource_id, action, metadata, created_at', 'resource_type=page', 'created_at>2027-01-04T07:00:00.000Z', 'created_at down'])
    expect(notes!['every-page']).toBe('half within 0.1 s · nine in ten within 0.1 s · 2,300 opened in 24 hours')
  })

  it('no address leaves the portal, nor anybody’s name or id', async () => {
    opened('/team/people/3f0e8a52-7d0b-4c0e-9f43-1d1a2b3c4d5e', times(12, 9000))
    opened('/somebody/of-mr-tan', times(12, 9000))
    opened('/member?page=account&view=mr-tan', times(12, 9000))
    opened('/memberships', times(12, 9000))
    const said = await look()
    expect(JSON.stringify(said)).not.toMatch(/3f0e8a52|tan/)
    expect(said.names).toEqual({ 'every-page': 'Every page', 'team-people-id': 'People Management · /team/people/[id]', member: 'Revenue app · /member' })
    // What is no page of the portal's is not counted either.
    expect(said.notes!['every-page']).toContain('· 24 opened')
  })

  it('a page is slow where more than half of its last twenty were: three seconds from a press, six for the first page of a window', async () => {
    const how = async () => (await look()).steps.payments
    opened('/payments', [...times(10, 3000), ...times(10, 3001)])
    expect(await how()).toBe('ok')
    rows = []
    opened('/payments', [...times(9, 3000), ...times(11, 3001)])
    expect(await how()).toBe('slow')
    // What was slow before the repair counts no more once twenty have come after it.
    rows = []
    opened('/payments', times(40, 9000))
    rows.forEach(r => { r.created_at = new Date(NOW - 300 * MIN).toISOString() })
    opened('/payments', times(20, 800))
    expect(await how()).toBe('ok')
    rows = []
    opened('/payments', times(20, 6000), {}, true)
    expect(await how()).toBe('ok')
    rows = []
    opened('/payments', times(20, 6001), {}, true)
    expect(await how()).toBe('slow')
  })

  it('opened too seldom, nothing new is said of it: and where it was slow, that it may be still', async () => {
    opened('/payments', times(9, 9000))
    opened('/receipts', times(9, 100))
    expect((await look()).steps).toEqual({ 'every-page': 'ok', payments: 'skipped' })
  })

  it('where all of them are slow at once it is that, and no page’s own', async () => {
    for (const path of ['/payments', '/receipts', '/fund-in', '/fund-out', '/approvals']) opened(path, times(20, 9000))
    expect((await look()).steps).toEqual({ 'every-page': 'slow', payments: 'skipped', receipts: 'skipped', 'fund-in': 'skipped', 'fund-out': 'skipped', approvals: 'skipped' })
    rows = rows.slice(0, 49)
    expect((await look()).steps['every-page']).toBe('ok')
  })

  it('three times broken off within the day, it breaks: told at once, with when it was last and what it was called', async () => {
    const crash = (n: number, metadata: object | null = { error: 'NotFoundError' }) => opened('/payments', times(n, 0), { action: 'crash', metadata })
    crash(2, { error: 'TypeError' })
    rows.forEach(r => { r.created_at = new Date(NOW - 90 * MIN).toISOString() })
    expect((await look()).steps).toEqual({ 'every-page': 'ok' })
    crash(1)
    const said = await look()
    expect(said).toMatchObject({ steps: { payments: 'crashed' }, once: ['payments'], notes: { payments: '3 times in 24 hours · last 5 Jan 14:59 · NotFoundError' } })
    // Whoever is signed in writes the row: what is no name of an error is not handed on.
    rows = []
    crash(3, { error: 'of Mr Tan: no' })
    expect((await look()).notes!.payments).toBe('3 times in 24 hours · last 5 Jan 14:59')
  })

  it('a time that is none counts as an opening alone', async () => {
    opened('/payments', [null, null], { metadata: null })
    opened('/payments', [1, 2], { metadata: { ms: 'long' } })
    opened('/payments', [1], { metadata: { ms: -5 } })
    expect((await look()).notes!['every-page']).toBe('5 opened in 24 hours')
  })

  it('the slowest twelve are told, and whatever is wrong: never more than the watch takes in one report', async () => {
    const routes = Object.keys(PAGE_TABS).filter(r => !r.includes('[')).slice(0, 60)
    routes.forEach((route, i) => opened(route, times(10, 100 + i)))
    const told = (await look()).steps
    expect(Object.keys(told)).toEqual(['every-page', ...routes.slice(-12).reverse().map(pageKey)])
    routes.forEach(route => opened(route, times(3, 0), { action: 'crash', metadata: { error: 'x'.repeat(40) } }))
    const said = await look()
    expect(Object.values(said.steps).filter(how => how === 'crashed')).toHaveLength(20)
    // watch/src/jobs.ts › MOST, with the list of every job beside it.
    expect(JSON.stringify(said).length).toBeLessThan(8_000 - 500)
  })

  it('never throws, and then says nothing', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    broken = { code: '57014' }
    await expect(lookAtPages(db)).resolves.toBeUndefined()
    expect(handed).toHaveLength(0)
    expect(quiet).toHaveBeenCalledWith('[pages] not looked at', '57014')
  })

  it('every page there is has a key and a name the watch takes, and no two the same', () => {
    const routes = [...Object.keys(PAGE_TABS), '/member']
    for (const route of routes) {
      expect(pageKey(route), route).toMatch(/^[a-z][a-z0-9-]{0,39}$/)
      expect(pageName(route), route).toMatch(/^[^\p{Cc}\p{Cf}<>]{1,80}$/u)
    }
    expect(new Set(routes.map(pageKey)).size).toBe(routes.length)
    expect(pageName('/payments')).toBe('Payments · /payments')
    expect(pageName('/t/[code]')).toBe('/t/[code]')
  })
})
