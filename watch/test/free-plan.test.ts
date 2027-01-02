import { expect, it, vi } from 'vitest'
import { readFaults, takeFault } from '../src/faults'
import { readJobs, takeReport } from '../src/jobs'
import { minute } from '../src/minute'
import { statusPage } from '../src/page'
import { systemHealth } from '../src/system-health'
import { late, makePhone, makeWorld, MIN, WELL } from './world'

// Cloudflare's free plan lets D1 read 5,000,000 rows and write 100,000 a day, for every Worker of the account together (read
// 2027-01-01). The watch keeps to a small corner of it, a year of problems behind it and one going on.
const DAY = 1440

function counted(db: D1Database) {
  const sum = { read: 0, written: 0 }
  const add = <T extends { meta: D1Meta }>(r: T) => {
    sum.read += r.meta.rows_read
    sum.written += r.meta.rows_written
    return r
  }
  const real = new WeakMap<D1PreparedStatement, D1PreparedStatement>()
  const wrap = (s: D1PreparedStatement): D1PreparedStatement => {
    const w = {
      bind: (...v: unknown[]) => wrap(s.bind(...v)),
      run: async () => add(await s.run()),
      all: async () => add(await s.all()),
      first: async (column?: string) => {
        const row = add(await s.all<Record<string, unknown>>()).results[0]
        return row ? (column ? row[column] : row) : null
      },
    } as unknown as D1PreparedStatement
    real.set(w, s)
    return w
  }
  const counting = {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: async (list: D1PreparedStatement[]) => (await db.batch(list.map((s) => real.get(s)!))).map(add),
  } as unknown as D1Database
  return { sum, db: counting }
}

it('a day of it fits the free plan many times over', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const w = await makeWorld()
  w.env.WATCH_LOAD_KEY = 'the-key-of-the-load'
  w.answers.load = () => Response.json({ used: 44, most: 90, busy: 30, api: 31, slow_ms: 9, stuck: 0 })
  await w.accepted(await makePhone())
  await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
  const old = Array.from({ length: 400 }, (_, i) => i + 1)
  await w.env.DB.batch(old.flatMap((id) => [
    w.env.DB.prepare('INSERT INTO incidents (id, started_at, opened_at, ended_at, closed_at) VALUES (?1, ?1, ?1, ?1, ?1)').bind(id),
    w.env.DB.prepare(`INSERT INTO incident_places (incident_id, place, started_at, ended_at, saw) VALUES (?1, 'db', ?1, ?1, '[]')`).bind(id),
    w.env.DB.prepare(`INSERT INTO notices (incident_id, kind, places, made_at, sent_at, done_at) VALUES (?1, 'down', 'db', ?1, ?1, ?1)`).bind(id),
  ]))
  await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 14 * 1440) INSERT INTO runs (minute, until, answers) SELECT ? - i, 0, '{}' FROM n`).bind(w.now / MIN).run()
  await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 14 * 1440) INSERT INTO loads SELECT ? - i, 35, 90, 1, 31, 9, 0 FROM n`).bind(w.now / MIN).run()
  await w.env.DB.batch(old.map((id) => w.env.DB.prepare(`INSERT INTO strains (id, started_at, ended_at, why, worst) VALUES (?1, ?1, ?1, 'full', '{"used":44,"most":90,"busy":30,"api":31,"slow_ms":9,"stuck":0}')`).bind(id)))
  const { sum, db } = counted(w.env.DB)
  const worst = { read: 0, written: 0 }
  for (let i = 0; i < 40; i++) {
    w.answers.db = i >= 5 && i < 30 ? late : WELL.db
    const was = { ...sum }
    await minute({ ...w.env, DB: db }, w.now + i * MIN, w.fetcher, w.now + i * MIN)
    worst.read = Math.max(worst.read, sum.read - was.read)
    worst.written = Math.max(worst.written, sum.written - was.written)
  }
  expect(w.titles().length).toBeGreaterThanOrEqual(4)
  // Were every minute of the day the worst of these.
  expect(worst.read * DAY).toBeLessThan(5_000_000 / 5)
  expect(worst.written * DAY).toBeLessThan(100_000 / 2)
  // And the page left open beside it, reading itself again each minute.
  const before = sum.read
  await statusPage({ ...w.env, DB: db }, w.now + 40 * MIN)
  const page = sum.read - before
  expect(page * DAY).toBeLessThan(5_000_000 / 5)
  // The portal's System Health page is read when somebody opens it, never by itself. It goes through the two weeks of minutes, for the new versions.
  const wrote = sum.written
  await systemHealth({ ...w.env, DB: db }, w.now + 40 * MIN)
  const portal = sum.read - before - page
  expect(portal * 50).toBeLessThan(5_000_000 / 4)
  expect(sum.written).toBe(wrote)
  console.log(`worst minute: ${worst.read} rows read, ${worst.written} written; a day of them: ${worst.read * DAY} / ${worst.written * DAY}; the page: ${page} read, ${page * DAY} a day; the portal's: ${portal} read each time`)
}, 30_000)

// Five jobs every five minutes, and the long one every hour (vercel.json).
it('a day of the jobs’ reports does too, with a year of what went wrong behind them', async () => {
  const w = await makeWorld()
  const { sum, db } = counted(w.env.DB)
  await w.env.DB.prepare('WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 400) INSERT INTO incidents (id, started_at, opened_at, ended_at, closed_at) SELECT i, i, i, i, i FROM n').run()
  await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000) INSERT INTO job_troubles (job, step, started_at, opened_at, ended_at) SELECT 'push', 'send', i, i, i FROM n`).run()
  const every = { push: 5, sheets: 5, chats: 5, 'follow-ups': 5, 'conts-orders': 5, hourly: 60 }
  const steps = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`s${i}`, 'timeout']))
  const report = (began: number) => new Request('https://watch.example/feed/jobs', { method: 'POST', body: JSON.stringify({ job: 'hourly', began, ms: 1, steps, every }) })
  const worst = { read: 0, written: 0 }
  for (let i = 0; i < 4; i++) {
    const was = { ...sum }
    expect((await takeReport(report(w.now + i), { ...w.env, DB: db }, w.now + i)).status).toBe(204)
    worst.read = Math.max(worst.read, sum.read - was.read)
    worst.written = Math.max(worst.written, sum.written - was.written)
  }
  const DAILY = 5 * 288 + 24
  expect(worst.read * DAILY).toBeLessThan(5_000_000 / 10)
  expect(worst.written * DAILY).toBeLessThan(100_000)
  const before = sum.read
  await readJobs(db, w.now)
  const page = sum.read - before
  expect(page).toBeLessThan(200)
  console.log(`worst report: ${worst.read} rows read, ${worst.written} written; a day of them: ${worst.read * DAILY} / ${worst.written * DAILY}; read for a page: ${page}`)
})

// Twenty servers, and a version that breaks on every page for a whole day: each says forty in ten minutes (src/lib/system-health/faults.ts).
it('what breaks does too, were it everything', async () => {
  const w = await makeWorld()
  const { sum, db } = counted(w.env.DB)
  const env = { ...w.env, DB: db }
  const fault = () => new Request('https://watch.example/feed/faults', { method: 'POST', body: JSON.stringify({ kind: 'page', name: '/x', code: 'TypeError', digest: null, build: null }) })
  // One of them has broken all day long for two months.
  await w.env.DB.prepare(`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60 * 144) INSERT INTO faults (slot, kind, name, code, first_at, last_at, times)
    SELECT ?1 / 600000 - i, 'page', '/x', 'TypeError', ?1 - i * 600000, ?1 - i * 600000 + 540000, 9 FROM n`).bind(w.now).run()
  const worst = { read: 0, written: 0 }
  for (let i = 0; i < 4; i++) {
    const was = { ...sum }
    expect((await takeFault(fault(), env, w.now + i)).status).toBe(204)
    worst.read = Math.max(worst.read, sum.read - was.read)
    worst.written = Math.max(worst.written, sum.written - was.written)
  }
  const DAILY = 20 * 40 * 144
  expect(worst.read * DAILY).toBeLessThan(5_000_000 / 2)
  // The account is on Workers Paid (2027-01-02): a day of it writes more than the free plan's hundred thousand, and nothing stops.
  expect(worst.written * DAILY).toBeLessThan(1_000_000)
  const before = sum.read
  await readFaults(db, w.now)
  const page = sum.read - before
  // Read by Claude once an hour, and when somebody opens the page.
  expect(page * 74).toBeLessThan(5_000_000 / 4)
  console.log(`worst fault: ${worst.read} rows read, ${worst.written} written; a day of everything: ${worst.read * DAILY} / ${worst.written * DAILY}; read for a page: ${page}`)
}, 30_000)
