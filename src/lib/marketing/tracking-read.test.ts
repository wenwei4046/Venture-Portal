import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — the Tracking Dashboard's read (server.ts › readTracking): one question for the days chosen, those before them
// and every bar; asked again where the days begin before Marketing's first task, which only the answer says.

vi.mock('server-only', () => ({}))
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc }) }))

import { daysLong } from './range'
import { readTracking } from './server'
import { runsAsked, trackRuns } from './tracking'

const answer = (first: string) => { rpc.mockImplementation(async (_: string, args: { p_spans: object[] }) => ({ data: { today: '2026-12-27', first, people: [], spans: [{}, ...args.p_spans.map(() => ({}))] }, error: null })) }
beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-26T17:00:00Z') }) })
afterEach(() => { vi.useRealTimers(); rpc.mockReset() })

describe('what the page asks the database', () => {
  it('the last thirty days — the office’s, past midnight — the days before them and eight weeks; one question', async () => {
    answer('2026-10-24')
    const { runs, data } = await readTracking(null, 'CAR')
    expect(runs.days).toEqual({ from: '2026-11-28', to: '2026-12-27' })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('mkt_tracking', { p_from: '2026-11-28', p_to: '2026-12-27', p_co: 'CAR', p_spans: [{ from: '2026-10-29', to: '2026-11-27' }, ...runs.bars.list.map(({ from, to }) => ({ from, to }))] })
    expect(runs.bars.list).toHaveLength(8)
    expect(Object.keys(data.spans)).toHaveLength(10)
  })

  it('begun on the 13th: asked again for the days there are, every figure there', async () => {
    answer('2026-12-13')
    const { runs, data } = await readTracking(null, null)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect([runs.days, runs.was]).toEqual([{ from: '2026-12-13', to: '2026-12-27' }, null])
    expect(Object.keys(data.spans).sort()).toEqual(['2026-12-13~2026-12-27', ...runs.bars.list.map(b => `${b.from}~${b.to}`)].sort())
  })

  it('the days an address asks for; what is no day there is, the last thirty', async () => {
    answer('2026-10-24')
    expect((await readTracking('2026-11-01~2026-11-30', null)).runs.days).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect((await readTracking('yesterday', null)).runs.days).toEqual({ from: '2026-11-28', to: '2026-12-27' })
  })

  it('the most it ever asks for — five years, month by month — is what the database takes', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261227080000_marketing_tracking_figures.sql'), 'utf8')
    const [runs, days] = [/jsonb_array_length\(v_spans\) > (\d+)/, /'from'\)::date \+ (\d+)\)/].map(r => Number(sql.match(r)?.[1]))
    const [chosen, ...others] = runsAsked(trackRuns('2026-12-13~2036-12-31', '2036-12-31', '2026-12-13'))
    expect([daysLong(chosen), others.length > 60]).toEqual([1800, true])
    expect(others.length).toBeLessThanOrEqual(runs)
    expect(Math.max(...[chosen, ...others].map(daysLong))).toBeLessThanOrEqual(days)
  })

  it('a refusal is the page’s error, never an empty page', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Tracking is for Marketing\'s managers.' } })
    await expect(readTracking(null, null)).rejects.toThrow('for Marketing\'s managers')
  })
})
