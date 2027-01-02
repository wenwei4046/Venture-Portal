import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EVERY } from '../../src/lib/system-health/connection-list'
import { JOBS, type JobKey } from '../../src/lib/system-health/job-list'
import { knock, sign, throughAccess } from './access'
import sample from './system-health.sample.json'
import { late, makePhone, makeWorld, MIN, says, T0, WELL, type World } from './world'

// /feed for the portal's System Health page, by its own service token: every fact the page draws, and the prompt it copies.

const PORTAL = 'the-portals-page.access'
const FEED = 'the-feed'
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  Object.assign(w.env, { FEED_AUD: FEED, FEED_PORTAL_CLIENT_ID: PORTAL })
  vi.stubGlobal('fetch', throughAccess(w))
})

type Said = typeof sample
async function read(now = w.now): Promise<Said> {
  vi.spyOn(Date, 'now').mockReturnValue(now)
  const res = await knock(w, '/feed', await sign({ common_name: PORTAL, sub: '' }, FEED))
  expect([res.status, res.headers.get('cache-control'), res.headers.get('content-type')]).toEqual([200, 'no-store', 'application/json'])
  return res.json()
}
/** One of Venture's jobs says that it ran, so many minutes after T0: well, but for what `wrong` names. */
async function ran(job: JobKey, minute: number, ms: number, wrong: Record<string, string> = {}) {
  await said(job, minute, ms, { steps: { ...Object.fromEntries(Object.keys(JOBS[job].steps).map((step) => [step, 'ok'])), ...wrong }, once: [] })
}
async function said(job: string, minute: number, ms: number, more: object) {
  const began = T0 + minute * MIN
  vi.spyOn(Date, 'now').mockReturnValue(began + ms)
  const res = await knock(w, '/feed/jobs', await sign({ common_name: PORTAL, sub: '' }, FEED), { method: 'POST', body: JSON.stringify({ job, began, ms, every: EVERY, ...more }) })
  expect(res.status).toBe(204)
}
/** What Venture is connected to, an hour ago and now: one put right by itself, one cut off, one nothing came from, one that did not answer. */
const NAMES = {
  'lead-page-1000001': 'Carres · Messenger', 'lead-ig-1000002': '@carres · Instagram', 'crm-form-1000003': 'The Conts · Facebook forms', 'crm-wa-1000004': 'The Conts · WhatsApp', 'from-messenger': 'Messenger · what comes in',
  'from-whatsapp': 'WhatsApp · what comes in', 'orders-houzs': 'Houzs orders', 'orders-2990': '2990 orders', 'erp-lists': 'Products, prices, Sales Attending', pos: 'Product stories',
}
const looked = (minute: number, wrong: Record<string, string>, ring: Record<string, string> = {}, every = EVERY) =>
  said('connections', minute, 2400, { every, steps: { ...Object.fromEntries(Object.keys(NAMES).map((key) => [key, 'ok'])), ...wrong }, once: Object.keys(NAMES), names: NAMES, ring })
/** How long a place took to answer is the one thing a test cannot know. A job says itself how long it took. */
const timed = (said: Said): Said => JSON.parse(JSON.stringify(said, function (this: object, name, v: unknown) {
  return name === 'ms' && v !== null && !('job' in this) ? 132 : v
}).replace(/（\d+ ms）/g, '（132 ms）'))
/** The pages, an hour ago and now: every one of them together, one that is slow and one that is well. */
const opened = (minute: number, every = EVERY) => said('pages', minute, 700, {
  every, once: [], steps: { 'every-page': 'ok', 'hr-costing-payroll-period': 'slow', payments: 'ok' },
  names: { 'every-page': 'Every page', 'hr-costing-payroll-period': 'Payroll · /hr-costing/payroll/[period]', payments: 'Payments · /payments' },
  notes: { 'every-page': 'half within 0.8 s · nine in ten within 2.1 s · 1,704 opened in 24 hours', 'hr-costing-payroll-period': 'half within 4.2 s · nine in ten within 9.8 s · 31 opened in 24 hours' },
})
/** Its server could not finish something, so many minutes after T0. */
async function broke(minute: number, more: object) {
  vi.spyOn(Date, 'now').mockReturnValue(T0 + minute * MIN)
  const res = await knock(w, '/feed/faults', await sign({ common_name: PORTAL, sub: '' }, FEED), { method: 'POST', body: JSON.stringify({ digest: null, build: null, ...more }) })
  expect(res.status).toBe(204)
}
const busy = (over: object = {}) => () => Response.json({ used: 35, most: 90, busy: 1, api: 31, slow_ms: 12, stuck: 0, ...over })
const version = (build: string) => () => Response.json({ ok: true, build, at: '2027-01-01T02:43:00.000Z' })

describe('what the portal’s page is told', () => {
  // The same file is what the page's own test reads (src/lib/system-health/reading.test.ts): neither half changes alone.
  it('is the sample both halves are held to: one that is over, and one that goes on', async () => {
    w.env.WATCH_LOAD_KEY = 'the-key-of-the-load'
    for (const minute of [-3000, -2990, -2975]) await broke(minute, { kind: 'route', name: '/t/[code]/f/[key]', code: 'timeout' })
    await looked(-43, {}, {}, { connections: 60, pages: 60 })
    await opened(-42, { connections: 60, pages: 60 })
    await w.accepted(await makePhone())
    await w.minutes(3)
    w.answers.web = version('dpl_new')
    await w.minutes(1)
    w.answers.web = says(500, '', { 'x-vercel-error': 'FUNCTION_INVOCATION_FAILED' })
    await w.minutes(4)
    w.answers.web = version('dpl_newer')
    // Too busy for a while, and too busy again as the database stops.
    w.answers.load = busy({ busy: 27, slow_ms: 4200 })
    await w.minutes(6)
    w.answers.load = busy()
    await w.minutes(10)
    w.answers.load = busy({ used: 70 })
    await w.minutes(4)
    for (const minute of [17, 18, 20]) await broke(minute, { kind: 'page', name: 'Payments · /payments/[id]', code: 'TypeError', digest: '2718281828', build: 'd6799699c' })
    // Venture's own jobs meanwhile: one that failed for a while, one that still does, one that failed once, and three that are well.
    for (const minute of [11, 16, 21]) await ran('push', minute, 2100, { send: 'PGRST003' })
    await ran('push', 26, 400)
    for (const minute of [14, 19, 24]) await ran('chats', minute, 31_000, { chats: 'no-answer' })
    await ran('conts-orders', 25, 1900, { read: 'failed' })
    await ran('hourly', 17, 41_000, { 'conts-skus': 'skipped' })
    await looked(17, { 'lead-page-1000001': 'no-access', 'lead-ig-1000002': 'skipped', 'crm-form-1000003': 'mended', 'orders-2990': 'quiet' }, { 'lead-page-1000001': 'Meta 不再让我们用' })
    await opened(18)
    await ran('sheets', 23, 3200)
    await ran('follow-ups', 22, 300, { 'follow-ups-sent': 'skipped' })
    w.answers.auth = late
    w.answers.db = says(504, '{"code":"PGRST003"}')
    await w.minutes(3)
    w.answers.auth = WELL.auth
    await w.minutes(3)
    w.answers.db = late
    await w.minutes(1)
    const answer = timed(await read())
    expect(answer, JSON.stringify(answer, null, 2)).toEqual(sample)
  })

  it('a place that missed once is not down yet, and the watch that has stopped knows nothing of any', async () => {
    await w.minutes(1)
    w.answers.db = late
    await w.minutes(1)
    const now = async (at?: number) => (await read(at)).places.map((p) => p.now)
    expect(await now()).toEqual(['up', 'up', 'missed'])
    expect(await now(w.now + 3 * MIN)).toEqual(['unknown', 'unknown', 'unknown'])
    expect(await read(w.now + 3 * MIN)).toMatchObject({ watch: { quiet: true, looked: T0 + MIN, phones: 0 }, problems: [] })
  })

  it('a watch that never looked says so', async () => {
    expect(await read()).toEqual({ now: T0, watch: { quiet: true, looked: null, phones: 0 }, releases: [], more: false, problems: [], load: { now: null, strains: [] }, faults: [], jobs: [], troubles: [], places: ['web', 'auth', 'db'].map((place) => ({ place, now: 'unknown', lastUp: null, ms: null })) })
  })

  it('what was down beside a problem, in one of its own', async () => {
    w.answers.db = says(504, '{"code":"PGRST003"}')
    await w.minutes(15)
    w.answers.web = says(500)
    await w.minutes(3)
    const { problems } = await read()
    expect(problems.map((p) => p.beside)).toEqual([[{ place: 'db', from: T0, to: null }], [{ place: 'web', from: T0 + 15 * MIN, to: null }]])
  })

  it('a new version is the minute it first answered: not the one it began with, nor the same one after an outage — and a version put back is', async () => {
    await w.minutes(2)
    w.answers.web = late
    await w.minutes(3)
    w.answers.web = WELL.web
    await w.minutes(3)
    expect((await read()).releases).toEqual([])
    w.answers.web = version('dpl_new')
    await w.minutes(2)
    w.answers.web = WELL.web
    await w.minutes(1)
    expect((await read()).releases).toEqual([T0 + 10 * MIN, T0 + 8 * MIN])
  })

  it('reads the latest fifty that are over, and says when there may be more', async () => {
    const ended = (n: number) => w.env.DB.prepare(`WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?1)
      INSERT OR IGNORE INTO incidents (id, started_at, opened_at, ended_at, closed_at) SELECT i, i, i, i, i FROM k`).bind(n).run()
    await ended(49)
    expect(await read()).toMatchObject({ more: false, problems: { length: 49 } })
    await ended(60)
    const said = await read()
    expect(said.more).toBe(true)
    expect(said.problems.map((p) => p.id)).toEqual(Array.from({ length: 50 }, (_, i) => 60 - i))
  })

  it('tells nothing of the phones but how many ring, and no key', async () => {
    const phone = await w.accepted(await makePhone())
    w.answers.db = late
    await w.minutes(3)
    const text = JSON.stringify(await read())
    for (const secret of [phone.endpoint, phone.p256dh, phone.auth, phone.key, w.env.SUPABASE_ANON_KEY!, w.env.WATCH_VAPID_PRIVATE_KEY!, PORTAL, 'owner@example.com', 'iPhone', 'apple', 'sb_']) expect(text).not.toContain(secret)
  })
})
