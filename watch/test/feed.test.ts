import { beforeEach, describe, expect, it, vi } from 'vitest'
import { knock, sign, throughAccess } from './access'
import { everythingKept, late, makePhone, makeWorld, MIN, says, WELL, type World } from './world'

// /feed: what Claude reads once an hour, by a service token of Access that opens this and nothing else. The portal's page reads it by
// another, and has an answer of its own: system-health.test.ts.

const READER = 'the-hourly-reading.access'
const PORTAL = 'the-portals-page.access'
const FEED = 'the-feed'
let w: World

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  Object.assign(w.env, { FEED_AUD: FEED, FEED_CLIENT_ID: READER, FEED_PORTAL_CLIENT_ID: PORTAL })
  vi.stubGlobal('fetch', throughAccess(w))
})

const key = (claims: Record<string, unknown> = {}, aud = FEED, over?: Parameters<typeof sign>[2]) => sign({ common_name: READER, sub: '', ...claims }, aud, over)

interface Read {
  now: string
  watch: { quiet: boolean; looked: string | null; phones: number }
  places: { place: string; name: string; now: string; lastUp: string | null }[]
  more: boolean
  problems: { id: number; places: string[]; over: boolean; from: string; to: string | null; answered: boolean; evidence: string[]; causes: { sure: boolean; cause: string; look: string; press: string[] }[] }[]
}
async function read(now = w.now): Promise<Read> {
  vi.spyOn(Date, 'now').mockReturnValue(now)
  const res = await knock(w, '/feed', await key())
  expect([res.status, res.headers.get('cache-control'), res.headers.get('content-type')]).toEqual([200, 'no-store', 'application/json'])
  return res.json()
}

describe('the door of /feed', () => {
  it('opens to its two tokens alone — not to another, another application’s, an old one, a forged one, nor to the owner’s sign-in', async () => {
    for (const common_name of [READER, PORTAL]) expect((await knock(w, '/feed', await key({ common_name }))).status).toBe(200)
    const shut = [
      null,
      await key({ common_name: 'another-token.access' }),
      await key({ common_name: undefined }),
      await key({ common_name: '' }),
      await key({}, 'the-status-page'),
      await key({}, FEED, { iss: 'https://evil.example' }),
      await key({}, FEED, { exp: '-1m' }),
      await key({}, FEED, { forged: true }),
      await sign({ email: 'owner@example.com' }, 'the-status-page'),
      await sign({ email: 'owner@example.com' }, FEED),
      'nonsense',
    ]
    for (const jwt of shut) expect((await knock(w, '/feed', jwt)).status).toBe(403)
  })

  it.each([READER, PORTAL])('%s opens nothing else: not the page, not its buttons, whichever application it is signed for', async (common_name) => {
    w.answers.db = late
    await w.minutes(3)
    const before = await everythingKept(w.env.DB)
    for (const aud of [FEED, 'the-status-page']) {
      for (const path of ['/', '/status', '/status/seen', '/status/phone', '/feed/', '/feed/x', '/feed/jobs/', '/feed/faults/', '/Feed']) {
        for (const method of ['GET', 'POST']) {
          const init = method === 'POST' ? { method, headers: { origin: w.env.WATCH_URL }, body: new URLSearchParams({ id: '1', do: 'remove' }) } : {}
          expect((await knock(w, path, await key({ common_name }, aud), init)).status, `${method} ${path}`).toBe(403)
        }
      }
    }
    expect(await everythingKept(w.env.DB)).toBe(before)
  })

  it('reads, and only reads', async () => {
    await w.accepted(await makePhone())
    w.answers.db = late
    await w.minutes(3)
    const before = await everythingKept(w.env.DB)
    const pushed = w.calls.length
    for (const common_name of [READER, PORTAL]) {
      expect((await knock(w, '/feed', await key({ common_name }))).status).toBe(200)
      for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) expect((await knock(w, '/feed', await key({ common_name }), { method })).status).toBe(405)
    }
    expect(await everythingKept(w.env.DB)).toBe(before)
    expect(w.calls).toHaveLength(pushed)
  })

  it('not set up, it is shut — and the page is not', async () => {
    const without = { ...w.env, FEED_CLIENT_ID: undefined, FEED_PORTAL_CLIENT_ID: undefined }
    for (const env of [without, { ...w.env, FEED_AUD: undefined }, { ...w.env, ACCESS_TEAM_DOMAIN: undefined }]) {
      expect((await knock(w, '/feed', await key(), {}, env)).status).toBe(503)
    }
    expect((await knock(w, '/status', await sign({ email: 'owner@example.com' }, 'the-status-page'), {}, without)).status).toBe(200)
  })

  it('one of the two taken back is shut, and the other reads on', async () => {
    const opens = async (common_name: string, env: Partial<typeof w.env>) => (await knock(w, '/feed', await key({ common_name }), {}, { ...w.env, ...env })).status
    expect([await opens(READER, { FEED_PORTAL_CLIENT_ID: undefined }), await opens(PORTAL, { FEED_PORTAL_CLIENT_ID: undefined })]).toEqual([200, 403])
    expect([await opens(READER, { FEED_CLIENT_ID: undefined }), await opens(PORTAL, { FEED_CLIENT_ID: undefined })]).toEqual([403, 200])
  })
})

describe('what it says', () => {
  it('a problem that goes on: where, since when, the evidence, why — and whether it is sure', async () => {
    await w.accepted(await makePhone())
    await w.minutes(1)
    w.answers.auth = w.answers.db = says(522)
    await w.minutes(4)
    const said = await read()
    expect(said).toMatchObject({
      now: '2027-01-01T10:48:00+08:00',
      watch: { quiet: false, looked: '2027-01-01T10:47:00+08:00', phones: 1 },
      places: [
        { place: 'web', name: '网页', now: 'up', lastUp: '2027-01-01T10:47:00+08:00' },
        { place: 'auth', name: '登入', now: 'down', lastUp: '2027-01-01T10:43:00+08:00' },
        { place: 'db', name: '资料库', now: 'down', lastUp: '2027-01-01T10:43:00+08:00' },
      ],
      more: false,
      problems: [{ places: ['auth', 'db'], over: false, from: '2027-01-01T10:44:00+08:00', to: null, answered: false }],
    })
    const [problem] = said.problems
    expect(problem!.evidence).toContainEqual(expect.stringMatching(/^资料库：10:44 HTTP 522；停之前最后一次正常 10:43（\d+ ms）$/))
    expect(problem!.causes).toMatchObject([{ sure: false, cause: expect.stringContaining('整台 Supabase 机器停了'), look: expect.stringContaining('edge_logs'), press: [expect.stringContaining('Restart project'), expect.any(String)] }])
    await w.press()
    expect((await read()).problems[0]!.answered).toBe(true)
  })

  // It says to open a worktree and a PR: whoever reads this every hour on its own might.
  it('has no prompt in it, and is the same with the portal’s token there or not', async () => {
    w.answers.db = late
    await w.minutes(3)
    const said = await read()
    expect(Object.keys(said)).toEqual(['now', 'watch', 'places', 'load', 'faults', 'jobs', 'more', 'problems'])
    expect(Object.keys(said.problems[0]!)).toEqual(['id', 'places', 'over', 'from', 'to', 'answered', 'evidence', 'causes'])
    expect(JSON.stringify(said)).not.toMatch(/请做|worktree|PR/)
    w.env.FEED_PORTAL_CLIENT_ID = undefined
    expect(await read()).toEqual(said)
  })

  it('two at once: each says that the other place is down too, and its cause is its own', async () => {
    w.answers.db = says(504, '{"code":"PGRST003"}')
    await w.minutes(15)
    w.answers.web = says(500)
    await w.minutes(3)
    const { problems } = await read()
    expect(problems.map((p) => p.places)).toEqual([['web'], ['db']])
    expect(problems[0]!.evidence).toContain('资料库：另外停了，10:43 到现在')
    expect(problems.map((p) => p.causes.map((c) => c.sure))).toEqual([[false], [true]])
  })

  it('one that is over stays a week', async () => {
    w.answers.db = says(504, '{"code":"PGRST003"}')
    await w.minutes(2)
    w.answers.db = WELL.db
    await w.minutes(3)
    const week = 7 * 24 * 60 * MIN
    expect((await read()).problems).toMatchObject([{ over: true, from: '2027-01-01T10:43:00+08:00', to: '2027-01-01T10:45:00+08:00', causes: [{ sure: true }] }])
    expect((await read(w.now + week - 2 * MIN)).problems).toHaveLength(1)
    expect((await read(w.now + week)).problems).toEqual([])
  })

  it('says when there were more in the week than it reads', async () => {
    const ended = (n: number, at: number) => w.env.DB.prepare(`WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?1)
      INSERT INTO incidents (id, started_at, opened_at, ended_at, closed_at) SELECT ?2 + i, ?2 + i, ?2 + i, ?2 + i, ?2 + i FROM k`).bind(n, at).run()
    await ended(49, w.now - MIN)
    expect(await read()).toMatchObject({ more: false, problems: { length: 49 } })
    await ended(1, w.now - 2 * MIN)
    expect(await read()).toMatchObject({ more: true, problems: { length: 50 } })
    await w.env.DB.prepare('DELETE FROM incidents WHERE id < ?').bind(w.now - MIN).run()
    await ended(30, w.now - 30 * 24 * 60 * MIN)
    expect(await read()).toMatchObject({ more: false, problems: { length: 49 } })
  })

  // Nobody else watches the watch.
  it('says when the watch itself has stopped, and then nothing of how Venture is', async () => {
    expect(await read()).toMatchObject({ watch: { quiet: true, looked: null, phones: 0 }, places: [{ now: 'unknown' }, { now: 'unknown' }, { now: 'unknown' }] })
    await w.minutes(1)
    expect(await read(w.now + 2 * MIN)).toMatchObject({ watch: { quiet: false }, places: [{ now: 'up' }, { now: 'up' }, { now: 'up' }] })
    // A run that began and never had its answers is no look.
    await w.env.DB.prepare('INSERT INTO runs (minute, until) VALUES (?, 0)').bind((w.now + 3 * MIN) / MIN).run()
    expect(await read(w.now + 3 * MIN)).toMatchObject({ watch: { quiet: true, looked: '2027-01-01T10:43:00+08:00' }, places: [{ now: 'unknown' }, { now: 'unknown' }, { now: 'unknown' }] })
  })

  it('counts the phones that can be rung, and tells nothing of them, nor any key', async () => {
    const phone = await w.accepted(await makePhone())
    await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    await w.env.DB.prepare(`UPDATE phones SET gone_at = 1 WHERE name = 'Android'`).run()
    w.answers.db = late
    await w.minutes(3)
    const said = await read()
    expect(said.watch.phones).toBe(1)
    const text = JSON.stringify(said)
    for (const secret of [phone.endpoint, phone.p256dh, phone.auth, phone.key, w.env.SUPABASE_ANON_KEY!, w.env.WATCH_VAPID_PRIVATE_KEY!, 'owner@example.com', 'iPhone', 'apple', 'sb_']) expect(text).not.toContain(secret)
  })
})
