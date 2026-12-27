import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The ad spend asked of Meta when the report — and since 2026-12-27 Marketing's Performance — is opened: a month a question,
// none for the months after the days that are wanted, a closed one kept long; and which days nobody's inquiries came for.

vi.mock('server-only', () => ({}))
const kept: { key: string[]; keep: number; tags?: string[] }[] = []
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown, key: string[], { revalidate, tags }: { revalidate: number; tags?: string[] }) => { kept.push({ key, keep: revalidate, tags }); return f } }))
vi.mock('next/server', () => ({ after: () => undefined }))

const answer = (body: unknown) => ({ json: async () => body }) as Response
const asked: string[] = []
let refuse = (_url: string) => false
const BRANCHES = [{ id: 'PJ', adAccounts: ['12', '15'], sheetUrl: '', brands: [] }, { id: 'DC', adAccounts: ['13'], sheetUrl: '', brands: [] }]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T07:00:00Z'))
  vi.stubEnv('META_SYSTEM_USER_TOKEN', 'system')
  refuse = () => false
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(String(input))
    asked.push(url)
    if (refuse(url)) return answer({ error: { code: 10, message: 'no' } })
    return answer({ data: [{ campaign_name: 'Sofa', spend: '10', date_start: /"since":"([\d-]+)/.exec(url)![1], actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '2' }] }] })
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  asked.length = 0
  kept.length = 0
})
const read = async (from: string, to?: string) => (await import('./live-spend')).liveSpend([{ a: '15', day: '2026-11-03', amt: 77 }], BRANCHES, from, '2026-12-20', to)

describe('liveSpend', () => {
  it('asks each account a month at a time and keeps what is over long; the last three days can be let go', async () => {
    const got = await read('2026-10-01')
    expect(asked.filter(u => u.includes('act_13')).map(u => /"since":"([\d-]+)","until":"([\d-]+)"/.exec(u)!.slice(1).join(' '))).toEqual(['2026-10-01 2026-10-31', '2026-11-01 2026-11-30', '2026-12-01 2026-12-17', '2026-12-18 2026-12-20'])
    expect(kept.filter(k => k.key[1] === '13').map(k => [k.keep, k.tags])).toEqual([[604800, ['meta-spend-past']], [86400, ['meta-spend-past']], [3600, ['meta-spend-past']], [600, ['meta-spend-now']]])
    expect([got.gaps, got.readAt]).toEqual([[], Date.parse('2026-12-20T07:00:00Z')])
  })
  it('asks nothing of the months after the days that are wanted', async () => {
    await read('2026-10-01', '2026-10-31')
    expect(asked).toHaveLength(3)
  })
  it('asked from the middle of a month, asks for all of it and hands over the days that were wanted', async () => {
    const got = await read('2026-12-10')
    expect(asked.filter(u => u.includes('act_13')).map(u => /"since":"([\d-]+)","until":"([\d-]+)"/.exec(u)!.slice(1).join(' '))).toEqual(['2026-12-01 2026-12-17', '2026-12-18 2026-12-20'])
    expect([...new Set([...got.rows, ...got.inq].map(r => r.day))].filter(d => d >= '2026-12-01')).toEqual(['2026-12-18'])
    const { liveAds } = await import('./live-spend')
    refuse = url => url.includes('level=ad')
    expect((await liveAds(['13'], '2026-12-10', '2026-12-20')).missing).toEqual([{ a: '13', since: '2026-12-10', until: '2026-12-17' }, { a: '13', since: '2026-12-18', until: '2026-12-20' }])
  })
  it('a month Meta refuses one account keeps the database’s spend — and says nobody counted its inquiries', async () => {
    refuse = url => url.includes('act_15') && url.includes('"since":"2026-11-01"')
    const got = await read('2026-11-01')
    expect(got.rows.filter(r => r.a === '15' && r.day < '2026-12-01')).toEqual([{ a: '15', day: '2026-11-03', amt: 77 }])
    expect(got.inq.some(x => x.b === 'PJ' && x.day < '2026-12-01')).toBe(false)
    expect(got.gaps).toEqual([{ b: 'PJ', since: '2026-11-01', until: '2026-11-30' }])
    // The copy has the 3rd of November alone: of the other days nobody knows what was spent.
    expect([got.unspent, got.late]).toEqual([[{ b: 'PJ', since: '2026-11-01', until: '2026-11-02' }, { b: 'PJ', since: '2026-11-04', until: '2026-11-30' }], []])
  })
})
