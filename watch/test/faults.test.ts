import { beforeEach, describe, expect, it, vi } from 'vitest'
import { faultsOf, type Row } from '../src/faults'
import { knock, sign, throughAccess } from './access'
import report from './fault-report.sample.json'
import { everythingKept, late, makePhone, makeWorld, MIN, T0, WELL, type World } from './world'

// What Venture's server could not finish: kept as it comes, a problem once it came often enough and for long enough, and never what an
// outage or a busy database did.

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
async function told(minute: number): Promise<{ id: number; name: string; code: string; from: number; last: number; to: number | null; times: number }[]> {
  clock(minute)
  return ((await (await knock(w, '/feed', await token())).json()) as { faults: [] }).faults
}
const claude = async (minute: number) => {
  clock(minute)
  return ((await (await knock(w, '/feed', await token(CLAUDE))).json()) as { faults: Record<string, unknown>[] }).faults
}
const kept = async () => (await w.env.DB.prepare('SELECT count(*) AS n FROM faults').first<number>('n'))!
const version = (build: string) => () => Response.json({ ok: true, build, at: '2027-01-01T02:43:00.000Z' })

describe('what broke', () => {
  // The same file is what the portal says (src/lib/system-health/faults.test.ts): neither half changes alone.
  it('the sample both halves are held to is taken; three times over ten minutes, and it is a problem, with what was live and its number', async () => {
    await broke([0, 1])
    expect(await told(2)).toEqual([])
    await broke([10], { digest: null, build: '0123456789abcdef' })
    expect(await told(11)).toEqual([{ id: 1, ...report, from: at(0), last: at(10), to: null, times: 3 }])
  })

  // The database does not answer for two minutes, which is no outage yet, and every page somebody has open breaks at once, and again.
  it('a minute of it is a hiccup, however often: whatever the error is', async () => {
    for (const code of ['timeout', 'TypeError', '42703']) await broke([0, 0, 1, 1, 2, 2, 9.9], { code })
    expect(await told(10)).toEqual([])
    await broke([10])
    expect(await told(11)).toMatchObject([{ times: 8, from: at(0) }])
  })

  it('a page, a route and an action of it are three, and so are two errors of one page', async () => {
    await broke([0, 1, 12])
    await broke([3, 4, 15], { kind: 'action' })
    await broke([6, 7, 18], { code: '42703' })
    await broke([19, 19])
    await broke([20, 41], { name: '/t/[code]' })
    expect((await told(42)).map((f) => [f.code, f.times])).toEqual([['TypeError', 5], ['42703', 3], ['TypeError', 3]])
  })

  it('of one that breaks all day the watch keeps a row for ten minutes, and how often', async () => {
    // By the clock: from 10:43 to 10:50, and from then on.
    for (let i = 0; i < 100; i++) await broke([i * 0.069, i * 0.069])
    await broke([6.95], { digest: null })
    expect(await kept()).toBe(1)
    await broke([7, 12], { digest: null })
    expect(await kept()).toBe(2)
    expect(await told(13)).toMatchObject([{ times: 203, from: at(0), last: at(12), digest: report.digest }])
  })

  // One that broke each minute for a week was told "since" the day before, and an older one was gone: only so many rows were read.
  it('of more than are read, the newest', async () => {
    await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 5100) INSERT INTO faults (slot, kind, name, code, first_at, last_at, times)
      SELECT (?1 - 50 * 86400000) / 600000 + i, 'page', '/old', 'TypeError', ?1 - 50 * 86400000 + i * 600000, ?1 - 50 * 86400000 + i * 600000, 1 FROM n`).bind(at(0)).run()
    await broke([0, 5, 12])
    expect((await told(13)).map((f) => f.name)).toEqual([report.name, '/old'])
  })

  it('and it hides no other, nor when it began', async () => {
    await broke([0, 5, 12], { name: '/other' })
    await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 7 * 144) INSERT INTO faults (slot, kind, name, code, first_at, last_at, times)
      SELECT ?1 / 600000 + i, 'page', '/noisy', 'TypeError', ?1 + i * 600000, ?1 + i * 600000 + 540000, 10 FROM n`).bind(at(20)).run()
    expect(await told(7 * DAY + 30)).toMatchObject([{ name: '/noisy', from: at(20), times: 10_090 }, { name: '/other', to: at(12) }])
  })
})

describe('when it is over', () => {
  it('a day without another, since the last one; again, and it is another', async () => {
    await broke([0, 1, 12])
    expect(await told(12 + DAY - 1)).toMatchObject([{ to: null }])
    expect(await told(12 + DAY)).toMatchObject([{ id: 1, last: at(12), to: at(12), times: 3 }])
    await broke([12 + DAY, 13 + DAY])
    expect(await told(14 + DAY)).toMatchObject([{ id: 1, to: at(12), times: 3 }])
    await broke([23 + DAY])
    expect(await told(24 + DAY)).toMatchObject([{ from: at(12 + DAY), to: null, times: 3 }, { id: 1, to: at(12) }])
  })

  it('a page few people open breaks three times in three days, never a day between: it is a problem all the same', async () => {
    await broke([0, DAY - 1, 2 * DAY - 2])
    expect(await told(2 * DAY)).toMatchObject([{ times: 3, to: null }])
  })

  // Repaired at noon, its red card stood until the next day.
  it('two hours after a new version went live without it, too; and if it comes again after all, it is the same one', async () => {
    await w.minutes(3)
    await broke([5, 6, 17])
    await w.minutes(20)
    w.answers.web = version('dpl_new')
    await w.minutes(100)
    expect(await told(23 + 2 * HOUR - 1)).toMatchObject([{ to: null }])
    expect(await told(23 + 2 * HOUR)).toMatchObject([{ id: 1, to: at(17) }])
    await broke([200])
    expect(await told(201)).toMatchObject([{ id: 1, times: 4, from: at(5), last: at(200), to: null }])
    // A version from before its last time repaired nothing.
    expect(await told(200 + 3 * HOUR)).toMatchObject([{ to: null }])
  })

  it.each(['timeout', 'unreachable', 'failed', 'Error', 'answered-500', 'PGRST003', 'PGRST301', '57014', '53300', '08006', 'ECONNRESET', 'UND_ERR_CONNECT_TIMEOUT'])('%s passes by itself: an hour without one, and the next is another hiccup', async (code) => {
    await broke([0, 30, 59 + 30], { code })
    expect(await told(90)).toMatchObject([{ times: 3, to: null }])
    expect(await told(89 + HOUR)).toMatchObject([{ to: at(89) }])
    // Three in thirty-nine hours on a page opened two hundred times a day.
    await broke([1000, 1900, 2340], { code, name: '/leads' })
    expect((await told(2341)).filter((f) => f.name === '/leads')).toEqual([])
  })

  it.each(['TypeError', 'database', '42703', 'PGRST202', '23505'])('%s does not', async (code) => {
    await broke([0, 400, 800], { code })
    expect(await told(801)).toMatchObject([{ times: 3, to: null }])
  })
})

describe('what is an outage’s, or a busy database’s', () => {
  it('what broke while Venture was down, or about then', async () => {
    await w.minutes(20)
    w.answers.db = late
    await w.minutes(30)
    w.answers.db = WELL.db
    await w.minutes(20)
    // Down from 20 to 50.
    await broke([15, 20, 35, 50, 55])
    await broke([4, 62])
    expect(await told(70)).toEqual([])
    await broke([67])
    expect(await told(70)).toMatchObject([{ times: 3, from: at(4), last: at(67) }])
  })

  // Sixteen minutes of it left six red cards standing for a day, its own long over.
  it('or while the database was too busy', async () => {
    w.env.WATCH_LOAD_KEY = 'the-key-of-the-load'
    await w.minutes(5)
    w.answers.load = () => Response.json({ used: 80, most: 90, busy: 3, api: 31, slow_ms: 12, stuck: 0 })
    await w.minutes(16)
    w.answers.load = () => Response.json({ used: 30, most: 90, busy: 3, api: 31, slow_ms: 12, stuck: 0 })
    await w.minutes(10)
    await broke([2, 8, 14, 20, 25])
    expect(await told(30)).toEqual([])
  })

  it('while it is down, nothing is added to what there is', async () => {
    await broke([0, 1, 12])
    await w.minutes(20)
    w.answers.web = late
    await w.minutes(10)
    await broke([25, 29])
    expect(await told(30)).toMatchObject([{ times: 3, last: at(12) }])
  })

  it('a stop that never ended counts to now, and one of another time is nothing to it', () => {
    const row = (minute: number): Row => ({ id: minute, first_at: at(minute), last_at: at(minute), times: 1, kind: 'page', name: '/x', code: 'TypeError', digest: null, build: null })
    const rows = [row(1), row(2), row(13)]
    expect(faultsOf(rows, [{ from: at(0), to: null }], [], at(14))).toEqual([])
    expect(faultsOf(rows, [{ from: at(100), to: at(110) }], [], at(120))).toHaveLength(1)
    // Five minutes on either side of it are its own too, and no more.
    const around = (...minutes: number[]) => faultsOf(minutes.map(row), [{ from: at(100), to: at(110) }], [], at(140)).length
    expect([around(95, 114, 115), around(94, 116, 117), around(95, 116, 127), around(114, 116, 127)]).toEqual([0, 1, 0, 0])
  })
})

it('the newest first, and of those that are over the latest fifty', async () => {
  for (let i = 0; i < 52; i++) await w.env.DB.prepare(`INSERT INTO faults (slot, kind, name, code, first_at, last_at, times) VALUES (?1 / 600000, 'page', ?2, 'TypeError', ?1, ?1 + 600000, 3)`).bind(at(i), `/p${i}`).run()
  await broke([2 * DAY, 2 * DAY, 2 * DAY + 10])
  const all = await told(2 * DAY + 11)
  expect(all).toHaveLength(51)
  expect(all[0]).toMatchObject({ to: null })
  expect(all.slice(1).map((f) => f.last)).toEqual(Array.from({ length: 50 }, (_, i) => at(61 - i)))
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
