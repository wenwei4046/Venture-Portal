import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The ads' feed asked of Meta (2026-12-27): only the accounts of the report's branches, a month at a time; one that is refused
// or late is said, and what the others gave still stands. Every name and figure here is made up.

vi.mock('server-only', () => ({}))
// Nobody the rows are kept for (performance-kept.test.ts): each time they are asked for.
vi.mock('@/lib/auth', () => ({ getUser: async () => null }))
const kept: { key: string[]; keep: number; tags: string[] }[] = []
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown, key: string[], { revalidate, tags }: { revalidate: number; tags: string[] }) => { kept.push({ key, keep: revalidate, tags }); return f } }))
vi.mock('next/server', () => ({ after: () => undefined }))
const rpc = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc }) }))

const BRANCHES = {
  branches: [
    { id: 'KJ', name: 'Carress Kelana Jaya', type: 'Showroom', erpBranch: 'Kelana Jaya', brands: ['Carress'], outletIds: ['o1'], adAccounts: ['701', '702'], crmBrand: null },
    { id: 'LV', name: 'Lead View', type: 'Lead generation', erpBranch: null, brands: [], outletIds: [], adAccounts: ['701', 'not a number'], crmBrand: null },
    { id: 'IR', name: 'IR', type: 'Revenue Team', erpBranch: null, brands: [], outletIds: [], adAccounts: [], crmBrand: 'conts' },
  ],
  accounts: [{ id: '701', name: 'Carres one' }],
}
const answer = (body: unknown) => ({ json: async () => body }) as Response
const asked: string[] = []
let graph: (url: string) => Response | Promise<Response>
const insight = (day: string) => ({ ad_id: '1', ad_name: 'Sofa', adset_id: 's', adset_name: 'S', campaign_id: 'c', campaign_name: 'C', date_start: day, spend: '10', impressions: '100', inline_link_clicks: '1' })

describe('readAdsFeed', () => {
  beforeEach(() => {
    vi.resetModules()
    rpc.mockReset()
    vi.stubEnv('META_SYSTEM_USER_TOKEN', 'system')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => { asked.push(String(input)); return graph(String(input)) }))
    rpc.mockResolvedValue({ data: BRANCHES, error: null })
    graph = url => (url.includes('/insights') ? answer({ data: [insight(/since%22%3A%22([\d-]+)/.exec(url)![1])] }) : answer({ data: [] }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    asked.length = 0
    kept.length = 0
  })
  const read = async (from: string, today: string, to?: string, rows?: string) => (await import('./ads-server')).readAdsFeed(from, today, to, rows)

  // 2026-12-30: the showroom link's (lib/showroom-log).
  it('gives a showroom’s salespeople what runs and how many asked — never what it costs; half an answer is none', async () => {
    const shop = async () => (await import('./ads-server')).readShopAds('KJ', ['701', 'not a number'], '2026-12-30')
    const days = graph
    graph = url => (url.includes('/insights') ? days(url) : answer({ data: url.includes('CAMPAIGN_PAUSED') ? [{ id: '2', name: 'Old', effective_status: 'PAUSED' }] : [{ id: '1', name: 'Sofa', effective_status: 'ACTIVE' }] }))
    const got = await shop()
    expect(got).toEqual([{ id: '1', name: 'Sofa', photo: null, asked: expect.any(Number) }])
    expect(asked.every(u => u.includes('act_701/'))).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
    vi.resetModules()
    graph = url => (url.includes('/insights') ? answer({ error: { message: 'busy', code: 4 } }) : answer({ data: [] }))
    expect(await shop()).toBeNull()
  })

  it('asks each account of a branch once, a month at a time, and never one of no branch', async () => {
    const feed = await read('2026-11-01', '2026-12-20')
    // The outlets and their accounts alone, no day of theirs.
    expect(rpc).toHaveBeenCalledExactlyOnceWith('mkt_perf_outlets', undefined)
    expect(Object.keys(feed.outlets)).toEqual(['KJ'])
    expect(feed.accounts).toEqual({ 701: 'Carres one', 702: '702' })
    const insights = asked.filter(u => u.includes('/insights'))
    expect(new Set(insights.map(u => /act_(\d+)/.exec(u)![1]))).toEqual(new Set(['701', '702']))
    // November, December but its last three days, and those.
    expect(insights.filter(u => u.includes('act_701')).map(u => decodeURIComponent(/time_range=([^&]+)/.exec(u)![1])))
      .toEqual(['{"since":"2026-11-01","until":"2026-11-30"}', '{"since":"2026-12-01","until":"2026-12-17"}', '{"since":"2026-12-18","until":"2026-12-20"}'])
    // What is over is kept a day, this month an hour, the last days ten minutes; what runs and the last days can be let go.
    expect(kept.filter(k => k.key[1] === '701').map(k => [k.keep, k.tags[0]])).toEqual([[3600, 'mkt-ads-now'], [86400, 'mkt-ads-past'], [3600, 'mkt-ads-past'], [600, 'mkt-ads-now']])
    // When an ad set and a campaign end is asked for: Meta has no word for one that is over.
    expect(asked.filter(u => u.includes('/ads?')).every(u => /adset\{[^}]*end_time/.test(u) && /campaign\{[^}]*stop_time/.test(u))).toBe(true)
    expect([feed.refused, feed.sst, feed.ads.filter(a => a.account === '701').flatMap(a => a.days.map(d => d[1]))]).toEqual([[], 0.08, [10, 10, 10]])
    // Read-only: nothing is ever sent to Meta.
    expect(vi.mocked(fetch).mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
  })
  it('has the accounts from the rows the page counts its outlets from: the database is asked once for both', async () => {
    await read('2026-12-01', '2026-12-20', undefined, '2026-11-01')
    expect(rpc).toHaveBeenCalledExactlyOnceWith('mkt_perf_outlets', { p_from: '2026-11-01' })
  })
  it('says when Meta was asked: the earliest of what can still change', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-20T07:00:00Z'))
    const usual = graph
    graph = url => {
      if (url.includes('act_702') && url.includes('/ads?')) vi.setSystemTime(new Date('2026-12-20T07:01:00Z'))
      return usual(url)
    }
    expect((await read('2026-11-01', '2026-12-20')).readAt).toBeGreaterThanOrEqual(Date.parse('2026-12-20T07:00:00Z'))
    graph = () => answer({ error: { code: 10, message: 'no' } })
    vi.resetModules()
    expect(await read('2026-12-01', '2026-12-20')).toMatchObject({ readAt: null, unlisted: [{ outlet: 'KJ', account: 'Carres one' }, { outlet: 'KJ', account: '702' }] })
  })
  it('stops at the month that is asked', async () => {
    await read('2026-10-01', '2026-12-20', '2026-10-31')
    expect(asked.filter(u => u.includes('act_701/insights'))).toHaveLength(1)
  })
  it('says what one account was refused, and keeps the other', async () => {
    const usual = graph
    graph = url => (url.includes('act_702') ? answer({ error: { code: 10, message: '(#10) No permission. Refer to https://developers.facebook.com/x' } }) : usual(url))
    const feed = await read('2026-12-01', '2026-12-20')
    expect(new Set(feed.ads.map(a => a.account))).toEqual(new Set(['701']))
    expect(feed.refused).toEqual(['702 · figures, pictures, what runs: (#10) No permission.'])
  })
  it('answers without what is late, and says so', async () => {
    vi.useFakeTimers()
    const usual = graph
    graph = url => (url.includes('act_702') ? new Promise<Response>(() => undefined) : usual(url))
    const feed = read('2026-12-18', '2026-12-20')
    await vi.advanceTimersByTimeAsync(12_001)
    expect((await feed).refused).toEqual(['702 · figures, pictures, what runs: Meta did not answer in time.'])
    expect((await feed).ads.map(a => a.account)).toEqual(['701'])
    // Whose days did not come: the sums are without them.
    expect((await feed).gaps).toEqual([{ of: '702', outlet: 'KJ', from: '2026-12-18', to: '2026-12-20', what: [] }])
    expect((await feed).late).toEqual([])
  })
  it('says why there are none at all', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'no' } })
    expect((await read('2026-12-01', '2026-12-20')).refused).toEqual(['The ad accounts are not open to your account.'])
    vi.resetModules()
    vi.stubEnv('META_SYSTEM_USER_TOKEN', '')
    expect(await read('2026-12-01', '2026-12-20')).toMatchObject({ ads: [], refused: ['Meta is not connected on this server.'] })
    expect(asked).toEqual([])
  })
})
