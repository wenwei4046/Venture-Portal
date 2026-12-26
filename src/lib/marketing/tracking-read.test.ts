import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — the Tracking Dashboard's read (server.ts › readTracking): one question for the days chosen, those before them
// and every bar; asked again where the days begin before Marketing's first task, which only the answer says.

vi.mock('server-only', () => ({}))
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc }) }))

import { readTracking } from './server'

const answer = (first: string) => { rpc.mockImplementation(async (_: string, args: { p_spans: object[] }) => ({ data: { today: '2026-12-27', first, people: [], spans: [{}, ...args.p_spans.map(() => ({}))] }, error: null })) }
beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-26T17:00:00Z') }) })
afterEach(() => { vi.useRealTimers(); rpc.mockReset() })

describe('what the page asks the database', () => {
  it('this month so far — the office’s, past midnight — the days before it and eight weeks; one question', async () => {
    answer('2026-10-24')
    const { runs, data } = await readTracking(null, 'CAR')
    expect(runs.days).toEqual({ from: '2026-12-01', to: '2026-12-27' })
    expect(rpc).toHaveBeenCalledExactlyOnceWith('mkt_tracking', { p_from: '2026-12-01', p_to: '2026-12-27', p_co: 'CAR', p_spans: [{ from: '2026-11-01', to: '2026-11-27' }, ...runs.bars.list.map(({ from, to }) => ({ from, to }))] })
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

  it('the days an address asks for; what is no day there is, this month', async () => {
    answer('2026-10-24')
    expect((await readTracking('2026-11-01~2026-11-30', null)).runs.days).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect((await readTracking('yesterday', null)).runs.days).toEqual({ from: '2026-12-01', to: '2026-12-27' })
  })

  it('a refusal is the page’s error, never an empty page', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Tracking is for Marketing\'s managers.' } })
    await expect(readTracking(null, null)).rejects.toThrow('for Marketing\'s managers')
  })
})
