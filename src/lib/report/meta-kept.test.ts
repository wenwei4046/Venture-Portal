import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asked, forgetAll, letGo, settled } from '@/test/next-cache'

// What Meta answered, kept whole or not at all (27 Dec 2026 — the user: "Meta busy 时 Social Media 从 55,892 掉到 15,246，还显示红色
// ↓47%"): busy, late or half an answer, the page has the last whole one, with the hour it is of.

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => import('@/test/next-cache'))
vi.mock('next/server', () => ({ after: () => undefined }))

const at = (time: string, day = '2026-12-27') => vi.setSystemTime(new Date(`${day}T${time}:00+08:00`))
const hour = (ms: number | null) => (ms === null ? null : new Date(ms + 8 * 3600e3).toISOString().slice(5, 16).replace('T', ' '))
type Views = { views: number; lost?: string }
/** What Meta says, one answer after another; the last stands. */
let says: (Views | Error)[] = []
const read = vi.fn(async () => {
  const x = says.length > 1 ? says.shift()! : says[0]
  if (x instanceof Error) throw x
  return x
})
const ask = async (key = 'dec') => {
  const { metaKept } = await import('./meta-kept')
  const x = await metaKept<Views>({ key: ['posts', key], last: ['posts'], keep: 900, tag: 'posts-now', wait: 15_000, read, lacks: got => got.lost ?? null })
  return { views: x.got?.views ?? null, at: hour(x.at), late: x.late, why: x.why }
}
const BUSY = 'Meta says it is busy — try again in a few minutes.'

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  forgetAll()
  read.mockClear()
  at('16:45')
  return () => { vi.useRealTimers() }
})

describe('one answer of Meta’s', () => {
  it('is kept, and given again without asking', async () => {
    says = [{ views: 55892 }]
    expect(await ask()).toEqual({ views: 55892, at: '12-27 16:45', late: false, why: null })
    at('16:59')
    expect(await ask()).toEqual({ views: 55892, at: '12-27 16:45', late: false, why: null })
    expect(read).toHaveBeenCalledOnce()
  })
  it('asked for again while Meta is busy: the last one stands, with its hour — never less', async () => {
    says = [{ views: 55892 }, new Error(BUSY)]
    await ask()
    at('16:55')
    letGo('posts-now')
    expect(await ask()).toEqual({ views: 55892, at: '12-27 16:45', late: true, why: BUSY })
  })
  it('half of it does not take the whole one’s place, and is kept by nobody', async () => {
    says = [{ views: 55892 }, { views: 15246, lost: BUSY }, { views: 56010 }]
    await ask()
    at('16:55')
    letGo('posts-now')
    expect(await ask()).toEqual({ views: 55892, at: '12-27 16:45', late: true, why: BUSY })
    at('16:57')
    expect(await ask()).toEqual({ views: 56010, at: '12-27 16:57', late: false, why: null })
  })
  it('half of it is what there is, where there was never a whole one: it says itself what it lacks', async () => {
    says = [{ views: 15246, lost: BUSY }]
    expect(await ask()).toEqual({ views: 15246, at: '12-27 16:45', late: false, why: null })
    at('16:47')
    await ask()
    expect(read).toHaveBeenCalledTimes(2)
  })
  it('refused, it is not asked for again within the minute', async () => {
    says = [new Error(BUSY), { views: 9 }]
    expect(await ask()).toEqual({ views: null, at: null, late: false, why: BUSY })
    expect(await ask()).toMatchObject({ views: null, why: BUSY })
    expect(read).toHaveBeenCalledOnce()
    at('16:46')
    expect(await ask()).toMatchObject({ views: 9, late: false })
  })
  it('of a day before is what a new day has while Meta is busy: it is asked anew, and known by the same name', async () => {
    says = [{ views: 55892 }, new Error(BUSY)]
    await ask('dec to the 27th')
    at('09:00', '2026-12-28')
    expect(await ask('dec to the 28th')).toEqual({ views: 55892, at: '12-27 16:45', late: true, why: BUSY })
  })
  it('that is over its time is given and asked for behind; refused there, it stays', async () => {
    says = [{ views: 55892 }, new Error(BUSY)]
    await ask()
    at('17:20')
    expect(await ask()).toEqual({ views: 55892, at: '12-27 16:45', late: false, why: null })
    await settled()
    expect(await ask()).toMatchObject({ views: 55892, at: '12-27 16:45' })
  })
  it('that is late is not waited for: it carries on, and the next has it', async () => {
    const slow = (ms: number, views: number) => new Promise<Views>(done => { setTimeout(() => done({ views }), ms) })
    says = [{ views: 55892 }]
    await ask()
    at('17:00')
    letGo('posts-now')
    read.mockImplementationOnce(() => slow(20_000, 56200))
    const got = ask()
    await vi.advanceTimersByTimeAsync(15_001)
    expect(await got).toEqual({ views: 55892, at: '12-27 16:45', late: true, why: 'Meta did not answer in time.' })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await ask()).toMatchObject({ views: 56200, late: false })
  })
})

// Next lets go of what `unstable_cache` keeps by the paths of the page that reads it, tag or no tag: the root layout is every page's.
it('no write lets go of every page’s answers at once', () => {
  const src = join(process.cwd(), 'src')
  const bad = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f) && /revalidatePath\(\s*['"`]\/(\(portal\))?['"`]\s*,\s*['"`]layout/.test(readFileSync(join(src, f), 'utf8')))
  expect(bad).toEqual([])
})

describe('an account’s days, a month at a time', () => {
  type Day = { day: string; rm: number }
  const days = (since: string, until: string): Day[] => {
    const out: Day[] = []
    for (let t = Date.parse(since); t <= Date.parse(until); t += 864e5) out.push({ day: new Date(t).toISOString().slice(0, 10), rm: 10 })
    return out
  }
  it('Meta busy the day after, are made of what the two last answers have: this morning alone is missing', async () => {
    const [{ metaDays }, { spendRanges }] = await Promise.all([import('./meta-kept'), import('./spend-merge')])
    let busy = false
    const of = (today: string) => metaDays<Day>('spend', '701', spendRanges('2026-12-01', today), {
      keep: () => 600, tags: { recent: 'now', old: 'past' }, wait: 4000,
      read: async (since, until) => { if (busy) throw new Error(BUSY); return days(since, until) },
    })
    expect((await of('2026-12-27')).days.map(d => [d.since, d.until, d.late])).toEqual([['2026-12-01', '2026-12-24', false], ['2026-12-25', '2026-12-27', false]])
    expect(asked.find(a => a.key.includes('recent'))).toBeTruthy()
    busy = true
    at('09:00', '2026-12-28')
    const got = await of('2026-12-28')
    expect(got.whys).toEqual([BUSY])
    // 25 December was one of yesterday's last three days, not of its month so far.
    expect(got.days.map(d => [d.since, d.until, hour(d.at), d.late, d.rows?.length ?? null])).toEqual([
      ['2026-12-01', '2026-12-24', '12-27 16:45', true, 24], ['2026-12-25', '2026-12-25', '12-27 16:45', true, 1],
      ['2026-12-26', '2026-12-27', '12-27 16:45', true, 2], ['2026-12-28', '2026-12-28', null, false, null],
    ])
  })
  // Somebody asks an AI for the report of a week, and Meta is busy the next morning: the month was gone, its last answer that week's.
  it('stay whole when somebody asked for a part of them in between', async () => {
    const { liveSpend } = await import('./live-spend')
    let busy = false
    vi.stubEnv('META_SYSTEM_USER_TOKEN', 'system')
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const [, since, until] = /"since":"([\d-]+)","until":"([\d-]+)"/.exec(decodeURIComponent(url))!
      return { ok: true, json: async () => (busy ? { error: { code: 4, message: 'busy' } } : { data: days(since, until).map(d => ({ campaign_name: 'Sofa', spend: '10', date_start: d.day })) }) } as Response
    }))
    const of = (from: string, today: string) => liveSpend([], [{ id: 'IR', adAccounts: ['701'], sheetUrl: '', brands: [] }], from, today)
    try {
      expect((await of('2026-12-01', '2026-12-27')).rows).toHaveLength(27)
      expect((await of('2026-12-13', '2026-12-27')).rows).toHaveLength(15)
      expect((await of('2026-12-26', '2026-12-27')).rows).toHaveLength(2)
      busy = true
      at('09:00', '2026-12-28')
      const got = await of('2026-12-01', '2026-12-28')
      expect([got.rows.length, got.unspent]).toEqual([27, [{ b: 'IR', since: '2026-12-28', until: '2026-12-28' }]])
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })
})
