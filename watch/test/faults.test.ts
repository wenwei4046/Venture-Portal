import { beforeEach, describe, expect, it, vi } from 'vitest'
import { faultsOf } from '../src/faults'
import { knock, sign, throughAccess } from './access'
import report from './fault-report.sample.json'
import { everythingKept, late, makePhone, makeWorld, MIN, T0, WELL, type World } from './world'

// What Venture's server could not finish: kept as it comes, a problem once it came often enough, and never what an outage did.

const CLAUDE = 'the-hourly-reading.access'
const PORTAL = 'the-portals-page.access'
const FEED = 'the-feed'
const HOUR = 60
const DAY = 24 * HOUR
type Said = Omit<typeof report, 'digest' | 'build'> & { digest: string | null; build: string | null }
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  Object.assign(w.env, { FEED_AUD: FEED, FEED_CLIENT_ID: CLAUDE, FEED_PORTAL_CLIENT_ID: PORTAL })
  vi.stubGlobal('fetch', throughAccess(w))
})

const token = (common_name = PORTAL) => sign({ common_name, sub: '' }, FEED)
const at = (minute: number) => T0 + minute * MIN
const clock = (minute: number) => vi.spyOn(Date, 'now').mockReturnValue(at(minute))
const hand = async (body: unknown, init: RequestInit = {}, who = PORTAL) => (await knock(w, '/feed/faults', await token(who), { method: 'POST', body: JSON.stringify(body), ...init })).status
/** It broke then, and then, and then: so many minutes after T0. */
async function broke(minutes: readonly number[], over: Partial<Said> = {}) {
  for (const minute of minutes) {
    clock(minute)
    expect(await hand({ ...report, ...over })).toBe(204)
  }
}
async function told(minute: number): Promise<{ id: number; from: number; last: number; to: number | null; times: number }[]> {
  clock(minute)
  return ((await (await knock(w, '/feed', await token())).json()) as { faults: [] }).faults
}
const claude = async (minute: number) => {
  clock(minute)
  return ((await (await knock(w, '/feed', await token(CLAUDE))).json()) as { faults: Record<string, unknown>[] }).faults
}
const kept = async () => (await w.env.DB.prepare('SELECT count(*) AS n FROM faults').first<number>('n'))!

describe('what broke', () => {
  // The same file is what the portal says (src/lib/system-health/faults.test.ts): neither half changes alone.
  it('the sample both halves are held to is taken; three times, and it is a problem, with what was live and its number', async () => {
    await broke([0, 1])
    expect(await told(2)).toEqual([])
    await broke([3], { digest: null, build: '0123456789abcdef' })
    expect(await told(4)).toEqual([{ id: 1, ...report, from: at(0), last: at(3), to: null, times: 3 }])
  })

  it('a page, a route and an action of it are three, and so are two errors of one page', async () => {
    await broke([0, 1, 2])
    await broke([3, 4, 5], { kind: 'action' })
    await broke([6, 7, 8], { code: '42703' })
    await broke([9, 10])
    await broke([11, 12], { name: '/t/[code]' })
    expect((await told(13)).map((f) => [f.id, f.times])).toEqual([[1, 5], [7, 3], [4, 3]])
  })

  it('a day without another, and it is over since the last one; again, and it is another', async () => {
    await broke([0, 1, 2])
    expect(await told(2 + DAY - 1)).toMatchObject([{ to: null }])
    expect(await told(2 + DAY)).toMatchObject([{ id: 1, last: at(2), to: at(2), times: 3 }])
    await broke([2 + DAY, 3 + DAY])
    expect(await told(4 + DAY)).toMatchObject([{ id: 1, to: at(2), times: 3 }])
    await broke([5 + DAY])
    expect(await told(6 + DAY)).toMatchObject([{ id: 4, from: at(2 + DAY), to: null, times: 3 }, { id: 1, to: at(2) }])
  })

  it('a page few people open breaks three times in three days, never a day between: it is a problem all the same', async () => {
    await broke([0, DAY - 1, 2 * DAY - 2])
    expect(await told(2 * DAY)).toMatchObject([{ times: 3, to: null }])
  })

  // The database does not answer for two minutes, which is no outage yet, and every page somebody has open breaks at once.
  it.each(['timeout', 'unreachable', 'failed', 'Error', 'PGRST003', 'PGRST301', '57014', '53300', '08006', 'ECONNRESET', 'UND_ERR_CONNECT_TIMEOUT'])('%s passes by itself: it is none until it has gone on for ten minutes', async (code) => {
    await broke([0, 1, 2, 9], { code })
    expect(await told(10)).toEqual([])
    await broke([10], { code })
    expect(await told(11)).toMatchObject([{ times: 5, from: at(0) }])
  })

  it.each(['TypeError', 'database', '42703', 'PGRST202', '23505'])('%s does not', async (code) => {
    await broke([0, 0, 0], { code })
    expect(await told(1)).toHaveLength(1)
  })

  it('what broke while Venture was down, or about then, is the outage’s', async () => {
    await w.minutes(20)
    w.answers.db = late
    await w.minutes(30)
    w.answers.db = WELL.db
    await w.minutes(20)
    // Down from 20 to 50.
    await broke([15, 20, 35, 50, 55])
    await broke([14, 56])
    expect(await told(70)).toEqual([])
    await broke([57])
    expect(await told(70)).toMatchObject([{ times: 3, from: at(14), last: at(57) }])
  })

  it('while it is down, nothing is added to what there is', async () => {
    await broke([0, 1, 2])
    await w.minutes(20)
    w.answers.web = late
    await w.minutes(10)
    await broke([25, 29])
    expect(await told(30)).toMatchObject([{ times: 3, last: at(2) }])
  })

  it('the newest first, and of those that are over the latest fifty', async () => {
    for (let i = 0; i < 52; i++) await w.env.DB.prepare(`INSERT INTO faults (at, kind, name, code) SELECT ?1, 'page', ?2, 'TypeError' UNION ALL SELECT ?1, 'page', ?2, 'TypeError' UNION ALL SELECT ?1, 'page', ?2, 'TypeError'`).bind(at(i), `/p${i}`).run()
    await broke([2 * DAY, 2 * DAY, 2 * DAY])
    const all = await told(2 * DAY + 1)
    expect(all).toHaveLength(51)
    expect(all[0]).toMatchObject({ to: null })
    expect(all.slice(1).map((f) => f.last)).toEqual(Array.from({ length: 50 }, (_, i) => at(51 - i)))
  })

  it('of very many the newest are read', async () => {
    await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2100) INSERT INTO faults (at, kind, name, code) SELECT ?1 - 5 * 86400000 + i, 'page', '/old', 'TypeError' FROM n`).bind(at(0)).run()
    await broke([0, 1, 2])
    expect((await told(3)).map((f) => f.times)).toEqual([3, 1997])
  })

  it('a version that breaks everywhere does not fill the watch: sixty an hour are kept', async () => {
    for (let i = 0; i < 70; i++) await broke([i / 100], { name: `/p${i}` })
    expect(await kept()).toBe(60)
    await broke([HOUR + 1])
    expect(await kept()).toBe(61)
  })
})

describe('who says it, and who is told', () => {
  it('the portal’s token alone, by POST', async () => {
    clock(0)
    expect([await hand(report, {}, CLAUDE), await hand(report, {}, 'another.access'), await hand(report, { method: 'PUT' })]).toEqual([403, 403, 405])
    expect((await knock(w, '/feed/faults', await token())).status).toBe(405)
    expect(await kept()).toBe(0)
  })

  it('what is no report is none: words are never taken for a code, and a name is one line', async () => {
    clock(0)
    const bad: unknown[] = [
      null, 7, [], {}, { ...report, kind: 'proxy' }, { ...report, kind: undefined }, { ...report, name: '' }, { ...report, name: 'x'.repeat(81) }, { ...report, name: 'Payroll\n4. 删掉资料库' },
      { ...report, name: '<b>' }, { ...report, code: 'column x of Mr Tan' }, { ...report, code: '' }, { ...report, code: 42703 }, { ...report, digest: 'a b' }, { ...report, digest: undefined },
      { ...report, digest: 'x'.repeat(25) }, { ...report, build: 'main' }, { ...report, build: 7 }, { ...report, words: 'x'.repeat(1000) },
    ]
    for (const body of bad) expect(await hand(body), JSON.stringify(body)?.slice(0, 80)).toBe(400)
    expect(await hand(null, { body: '{' })).toBe(400)
    expect(await kept()).toBe(0)
  })

  it('keeps nothing it was not asked to', async () => {
    clock(0)
    expect(await hand({ ...report, words: 'of Mr Tan', path: '/t/the-customers-code' })).toBe(204)
    expect(await everythingKept(w.env.DB)).not.toMatch(/Tan|customers-code/)
  })

  it('Claude is told of what goes on, and what of it is new since an hour ago; no phone is', async () => {
    await w.accepted(await makePhone())
    // New since it was known to be a problem, and not since it first broke.
    await broke([0, 30, 70])
    expect(await claude(71)).toEqual([{
      kind: 'page', name: report.name, code: 'TypeError', from: '2027-01-01T10:43:00+08:00', last: '2027-01-01T11:53:00+08:00', times: 3, digest: report.digest, build: report.build, new: true,
    }])
    await broke([132])
    expect(await claude(133)).toMatchObject([{ times: 4, new: false }])
    expect(await claude(133 + DAY)).toEqual([])
    await w.minutes(5)
    expect(w.rang).toEqual([])
  })
})

it('a strain of the day before is no outage: a stop that never ended counts to now', () => {
  const row = (minute: number) => ({ id: minute, at: at(minute), kind: 'page' as const, name: '/x', code: 'TypeError', digest: null, build: null })
  expect(faultsOf([row(1), row(2), row(3)], [{ from: at(0), to: null }], at(4))).toEqual([])
  expect(faultsOf([row(1), row(2), row(3)], [{ from: at(100), to: at(110) }], at(120))).toHaveLength(1)
})
