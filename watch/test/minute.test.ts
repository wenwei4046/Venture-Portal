import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PATH } from '../src/places'
import { readProblems } from '../src/store'
import { minute } from '../src/minute'
import { seenToken } from '../src/push'
import { beside } from '../src/problem'
import { evidence } from '../src/words'
import { everythingKept, late, lost, makePhone, makeWorld, MIN, says, T0, WELL, type Phone, type World } from './world'

let w: World
let phone: Phone
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  phone = await w.accepted(await makePhone())
})
const open = () => readProblems(w.env.DB, 'open')
const closed = () => readProblems(w.env.DB, 'closed')
const worked = async () => (await w.env.DB.prepare('SELECT minute FROM runs WHERE answers IS NOT NULL ORDER BY minute').all<{ minute: number }>()).results.map((r) => r.minute - T0 / MIN)
/** The watch's D1, one of its ways in changed. */
const db = (over: Partial<Pick<D1Database, 'batch'>>) =>
  new Proxy(w.env.DB, { get: (real, k) => (over as Record<PropertyKey, unknown>)[k] ?? ((v: unknown) => (typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(real) : v))(Reflect.get(real, k)) })

describe('every minute', () => {
  it('asks the three places once each — five seconds, no second try — and nobody else', async () => {
    w.answers.db = late
    await w.minutes(1)
    expect(w.calls.map((c) => c.url.href).sort()).toEqual([
      w.env.PORTAL_URL + PATH.web, w.env.SUPABASE_URL + PATH.auth, w.env.SUPABASE_URL + PATH.db,
    ].sort())
    for (const { init } of w.calls) expect(init).toMatchObject({ redirect: 'manual', signal: expect.any(AbortSignal) as AbortSignal, headers: { 'User-Agent': 'uptime-watch' } })
  })

  it('sends the publishable key to Supabase alone', async () => {
    await w.minutes(1)
    const keyed = w.calls.filter((c) => JSON.stringify(c.init.headers ?? {}).includes('apikey')).map((c) => c.url.origin)
    expect(keyed).toEqual([w.env.SUPABASE_URL, w.env.SUPABASE_URL])
  })

  it('works a minute Cloudflare delivers twice only once', async () => {
    w.answers.db = late
    await Promise.all([minute(w.env, T0, w.fetcher), minute(w.env, T0 + 20_000, w.fetcher)])
    expect(w.calls).toHaveLength(3)
    await minute(w.env, T0 + MIN, w.fetcher)
    await minute(w.env, T0 + MIN, w.fetcher)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('works several handed over together one at a time, and never goes back to an earlier one', async () => {
    w.answers.db = late
    await minute(w.env, T0, w.fetcher)
    await Promise.all([1, 2, 3].map((i) => minute(w.env, T0 + i * MIN, w.fetcher)))
    await minute(w.env, T0 + 9 * MIN, w.fetcher)
    await minute(w.env, T0 + 8 * MIN, w.fetcher)
    expect(w.calls.filter((c) => c.url.pathname === PATH.db)).toHaveLength(3)
    expect(await worked()).toEqual([0, 1, 9])
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    w.answers.db = WELL.db
    for (let i = 10; i < 14; i++) await minute(w.env, T0 + i * MIN, w.fetcher)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 资料库恢复了'])
    expect(await open()).toEqual([])
  })

  it('gives a minute that died in the middle fifty seconds, then goes on without it', async () => {
    const died = (ago: number) => w.env.DB.prepare('INSERT OR REPLACE INTO runs (minute, until) VALUES (?, ?)').bind(T0 / MIN, Date.now() + 50_000 - ago).run()
    await died(5_000)
    await minute(w.env, T0 + MIN, w.fetcher)
    expect(w.calls).toEqual([])
    await died(60_000)
    await minute(w.env, T0 + MIN, w.fetcher)
    expect(w.calls).toHaveLength(3)
  })

  it('a minute so slow that the next has had its turn writes nothing, and rings nobody', async () => {
    w.answers.db = late
    await minute(w.env, T0, w.fetcher)
    let go!: () => void
    const held = new Promise<void>((done) => { go = done })
    const slow = db({ batch: async <T,>(list: D1PreparedStatement[]) => { if (list.length > 3) await held; return w.env.DB.batch<T>(list) } })
    const first = minute({ ...w.env, DB: slow }, T0 + MIN, w.fetcher)
    await vi.waitFor(() => expect(w.calls).toHaveLength(6))
    await w.env.DB.prepare('UPDATE runs SET until = 0').run()
    w.answers.db = WELL.db
    await minute(w.env, T0 + 2 * MIN, w.fetcher)
    go()
    await expect(first).rejects.toThrow(/UNIQUE|constraint/i)
    expect(await worked()).toEqual([0, 2])
    expect(w.rang).toEqual([])
    expect(await open()).toEqual([])
  })

  it('says nothing while all is well', async () => {
    await w.minutes(30)
    expect(w.rang).toEqual([])
    expect(await open()).toEqual([])
  })
})

describe('two missed answers and it is down; three good ones and it is back', () => {
  it('one missed answer is a hiccup', async () => {
    w.answers.db = late
    await w.minutes(1)
    w.answers.db = WELL.db
    await w.minutes(1)
    w.answers.db = late
    await w.minutes(1)
    w.answers.db = WELL.db
    await w.minutes(5)
    expect(w.rang).toEqual([])
    expect([...(await open()), ...(await closed())]).toEqual([])
  })

  it('a miss before the watch itself stood still and one after it are not two in a row', async () => {
    w.answers.db = late
    await minute(w.env, T0, w.fetcher)
    await minute(w.env, T0 + 300 * MIN, w.fetcher)
    expect(w.rang).toEqual([])
    await minute(w.env, T0 + 301 * MIN, w.fetcher)
    expect(await open()).toMatchObject([{ startedAt: T0 + 300 * MIN }])
  })

  it('rings once at the second, and once when it is back', async () => {
    await w.minutes(1)
    w.answers.db = says(522)
    await w.minutes(1)
    expect(w.rang).toEqual([])
    await w.minutes(1)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    await w.minutes(8)
    expect(w.rang).toHaveLength(1)

    w.answers.db = WELL.db
    await w.minutes(2)
    expect(w.rang).toHaveLength(1)
    await w.minutes(1)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 资料库恢复了'])
    await w.minutes(20)
    expect(w.rang).toHaveLength(2)
    // From the first missed answer to the first of the three good ones.
    expect(w.rang[1]!.message.body).toBe('停了 10 分钟（10:44–10:54）。')
    expect(await closed()).toMatchObject([{ startedAt: T0 + MIN, openedAt: T0 + 2 * MIN, endedAt: T0 + 11 * MIN, closedAt: T0 + 13 * MIN }])
  })

  it('two good answers and a miss is not back', async () => {
    w.answers.db = late
    await w.minutes(2)
    for (let i = 0; i < 4; i++) {
      w.answers.db = WELL.db
      await w.minutes(2)
      w.answers.db = late
      await w.minutes(1)
    }
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    expect(await open()).toHaveLength(1)
  })
})

describe('the same thing is not said twice', () => {
  it('the sign-in and the database go together: one problem, one ring', async () => {
    w.answers.auth = w.answers.db = late
    await w.minutes(5)
    expect(w.titles()).toEqual(['Venture 登入、资料库停了'])
    expect((await open()).map((p) => p.parts.map((x) => x.place))).toEqual([['auth', 'db']])
  })

  it('what follows within ten minutes belongs to it: it rings at once, says what is new, and there is one end', async () => {
    w.answers.db = late
    await w.minutes(4)
    w.answers.auth = late
    await w.minutes(6)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 登入、资料库停了'])
    expect(w.rang[1]).toMatchObject({ at: T0 + 5 * MIN, message: { body: '登入 10:47 也停了。可能是整台 Supabase 机器停了，像 12 Dec 2026 那次。', tag: w.rang[0]!.message.tag } })
    expect((await open()).map((p) => p.parts.map((x) => x.place))).toEqual([['db', 'auth']])
    // It is over when all of it is.
    w.answers.db = WELL.db
    await w.minutes(4)
    expect(w.rang).toHaveLength(2)
    w.answers.auth = WELL.auth
    await w.minutes(3)
    expect(w.titles().at(-1)).toBe('Venture 登入、资料库恢复了')
    expect(w.rang).toHaveLength(3)
  })

  it('what stops later than that is another problem, with its own ring and its own end', async () => {
    w.answers.db = late
    await w.minutes(3)
    await w.press()
    await w.minutes(9)
    w.answers.web = lost
    await w.minutes(2)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 网页停了'])
    expect(w.rang[0]!.message.tag).not.toBe(w.rang[1]!.message.tag)
    await w.press()
    w.answers.db = WELL.db
    await w.minutes(3)
    // Not "Venture is back": one thing is, and the phone says what is not.
    expect(w.rang[2]!.message).toMatchObject({ title: 'Venture 资料库恢复了', body: '停了 14 分钟（10:43–10:57）。网页还停着。' })
    w.answers.web = WELL.web
    await w.minutes(3)
    expect(w.rang[3]!.message).toMatchObject({ title: 'Venture 网页恢复了', body: '停了 5 分钟（10:55–11:00）。' })
  })

  it('a place that comes back and falls again within the ten minutes rings again, in the same problem', async () => {
    w.answers.auth = w.answers.db = late
    await w.minutes(2)
    w.answers.auth = WELL.auth
    await w.minutes(3)
    w.answers.auth = late
    await w.minutes(3)
    expect(w.rang.map((r) => r.message.title)).toEqual(['Venture 登入、资料库停了', 'Venture 登入、资料库停了'])
    expect(w.rang[1]!.message.body).toMatch(/^登入 10:48 又停了。/)
    const [problem] = await open()
    expect(problem!.parts.find((p) => p.place === 'auth')).toMatchObject({ startedAt: T0, endedAt: null, saw: [{ at: T0, why: 'timeout' }, { at: T0 + 5 * MIN, why: 'timeout' }] })
  })

  // Silent for ever until 2027-01-01: it fell back into a problem somebody had pressed 收到 on.
  it('falling again later it is a problem of its own — and neither says the other is well', async () => {
    w.answers.auth = w.answers.db = late
    await w.minutes(2)
    await w.press()
    w.answers.db = WELL.db
    await w.minutes(300)
    w.answers.db = lost
    await w.minutes(2)
    expect(w.titles()).toEqual(['Venture 登入、资料库停了', 'Venture 资料库停了'])
    // The sign-in is silent too, in the other problem: the whole machine is the likelier cause.
    expect(w.rang[1]!.message.body).toBe('15:45 开始。可能是整台 Supabase 机器停了，像 12 Dec 2026 那次。')
    const all = await open()
    expect(all.map((p) => evidence(p, w.now, beside(p, all)).map((e) => `${e.what}：${e.words}`).slice(1))).toEqual([
      ['登入：另外停了，10:43 到现在', '网页：没有停'],
      [expect.stringMatching(/^资料库：10:43 .*；10:45 恢复$/) as string, '网页：没有停'],
    ])
    w.answers.auth = WELL.auth
    await w.minutes(3)
    expect(w.rang[2]!.message).toMatchObject({ title: 'Venture 登入恢复了', body: expect.stringMatching(/资料库还停着。$/) as string })
  })
})

describe('收到', () => {
  it('not pressed for fifteen minutes: one more ring, and only one', async () => {
    w.answers.db = late
    await w.minutes(2)
    const first = w.now - MIN
    await w.minutes(14)
    expect(w.rang).toHaveLength(1)
    await w.minutes(1)
    expect(w.titles()).toEqual(['Venture 资料库停了', '还没好：Venture 资料库'])
    expect(w.rang[1]!.at - first).toBe(15 * MIN)
    expect(w.rang[1]!.message.body).toBe('10:43 停到现在，还没有人按「收到」。')
    await w.minutes(60)
    expect(w.rang).toHaveLength(2)
  })

  it('the second ring names what is still down, not what has come back', async () => {
    w.answers.auth = w.answers.db = late
    await w.minutes(3)
    w.answers.auth = WELL.auth
    await w.minutes(15)
    expect(w.titles()).toEqual(['Venture 登入、资料库停了', '还没好：Venture 资料库'])
  })

  // The first ring said the database, and was answered. The portal stopped five minutes later, and nobody was ever told.
  it('answers for what had stopped by then: whatever stops afterwards rings, and waits for a 收到 of its own', async () => {
    w.answers.db = says(522)
    await w.minutes(3)
    await w.press()
    await w.minutes(3)
    w.answers.web = says(500)
    await w.minutes(4)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 网页、资料库停了'])
    await w.minutes(13)
    expect(w.titles().slice(2)).toEqual(['还没好：Venture 网页、资料库'])
    await w.minutes(60)
    expect(w.rang).toHaveLength(3)
  })

  it('pressed on an old notice, it does not answer for a newer one', async () => {
    w.answers.db = late
    await w.minutes(4)
    w.answers.auth = late
    await w.minutes(3)
    expect(w.rang).toHaveLength(2)
    await w.press(0)
    await w.minutes(15)
    expect(w.titles().slice(2)).toEqual(['还没好：Venture 登入、资料库'])
  })

  it('pressed: no second ring, and still told when it is back', async () => {
    w.answers.db = late
    await w.minutes(5)
    await w.press()
    await w.minutes(40)
    expect(w.rang).toHaveLength(1)
    w.answers.db = WELL.db
    await w.minutes(3)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 资料库恢复了'])
    expect((await w.env.DB.prepare('SELECT kind FROM notices ORDER BY id').all()).results).toEqual([{ kind: 'down' }, { kind: 'up' }])
  })

  it('pressed while the second ring could not get through: it does not come late', async () => {
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 503 })
    await w.minutes(20)
    await w.press()
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(10)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('back before the fifteen minutes: no second ring', async () => {
    w.answers.db = late
    await w.minutes(3)
    w.answers.db = WELL.db
    await w.minutes(30)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 资料库恢复了'])
  })
})

describe('the phone', () => {
  it('reads the notice as public/watch-sw.js expects it', async () => {
    w.answers.auth = w.answers.db = late
    await w.minutes(2)
    const notice = w.rang[0]!.message.watch.notice
    expect(w.rang[0]!.message).toEqual({
      title: 'Venture 登入、资料库停了',
      body: '10:43 开始。可能是整台 Supabase 机器停了，像 12 Dec 2026 那次。',
      url: `/outage-alerts/?n=${notice}`,
      tag: `watch-${(T0 + MIN) / MIN}`,
      id: String(notice),
      watch: { home: w.env.WATCH_URL, notice, seen: await seenToken(w.env, notice) },
    })
    // Urgent: a phone asleep is woken. By topic: one that was off all night hears the last word of each problem, not all of them.
    expect(w.calls.at(-1)!.init.headers).toMatchObject({ Urgency: 'high', Topic: w.rang[0]!.message.tag })
  })

  it('is rung from the watch’s own copy: with Venture down, Venture is asked for nothing but the three answers', async () => {
    w.answers.web = w.answers.auth = w.answers.db = lost
    await w.minutes(20)
    expect(w.rang).toHaveLength(2)
    const asked = new Set(w.calls.map((c) => c.url.host === new URL(phone.endpoint).host ? 'the push service' : c.url.pathname))
    expect([...asked].sort()).toEqual([PATH.web, PATH.auth, PATH.db, 'the push service'].sort())
  })

  it('a phone that only asked hears nothing', async () => {
    await w.env.DB.prepare('UPDATE phones SET accepted_at = NULL').run()
    w.answers.db = late
    await w.minutes(20)
    expect(w.rang).toEqual([])
    expect(w.calls.every((c) => c.url.host !== new URL(phone.endpoint).host)).toBe(true)
  })

  it('two phones each hear it once, however often one of them is refused', async () => {
    const android = await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    let busy = 3
    w.push.reply = (p) => (p === android && busy-- > 0 ? new Response('try later', { status: 503 }) : new Response(null, { status: 201 }))
    w.answers.db = late
    await w.minutes(10)
    expect(w.rang.map((r) => [r.phone, r.at - T0])).toEqual([['iPhone', MIN], ['Android', 4 * MIN]])
    const { results } = await w.env.DB.prepare('SELECT phone, tries, ok FROM sends ORDER BY phone').all()
    expect(results).toEqual([{ phone: 'Android', tries: 4, ok: 1 }, { phone: 'iPhone', tries: 1, ok: 1 }])
  })

  it('a phone its push service no longer knows is not tried again', async () => {
    w.push.reply = () => new Response(null, { status: 410 })
    w.answers.db = late
    await w.minutes(10)
    expect(w.calls.filter((c) => c.url.href === phone.endpoint)).toHaveLength(1)
    expect(await w.env.DB.prepare('SELECT gone_at FROM phones').first('gone_at')).toBe(T0 + MIN)
  })

  it('a push that is refused is tried each minute for an hour, then each quarter of an hour — while it is down it is news', async () => {
    w.push.reply = () => new Response('{"reason":"BadJwtToken"}', { status: 403 })
    w.answers.db = late
    await w.minutes(90)
    const tries = () => w.calls.filter((c) => c.url.href === phone.endpoint).length
    // 10:44 to 11:43; 11:45, 12:00.
    expect(tries()).toBe(62)
    expect(await w.env.DB.prepare('SELECT status, reason, tries FROM sends').first()).toEqual({ status: 403, reason: '{"reason":"BadJwtToken"}', tries: 62 })
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(15)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('that it is back is no news a day later: it is not sent then', async () => {
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.db = WELL.db
    await w.minutes(4)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.env.DB.prepare(`UPDATE notices SET made_at = made_at - 86400000 WHERE kind = 'up'`).run()
    await w.minutes(3)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    expect(await w.env.DB.prepare('SELECT count(*) AS n FROM notices WHERE done_at IS NULL').first('n')).toBe(0)
  })

  // Shown once more and not rung twice: public/watch-sw.js knows it by being the very same.
  it('one that was taken, but never written down as taken, goes out once more — word for word', async () => {
    w.answers.db = late
    await minute(w.env, T0, w.fetcher)
    const lossy = db({ batch: async <T,>(list: D1PreparedStatement[]) => { if (w.rang.length) throw new Error('D1_ERROR: Network connection lost.'); return w.env.DB.batch<T>(list) } })
    await expect(minute({ ...w.env, DB: lossy }, T0 + MIN, w.fetcher)).rejects.toThrow('Network connection lost')
    for (let i = 2; i < 6; i++) await minute(w.env, T0 + i * MIN, w.fetcher)
    expect(w.rang).toHaveLength(2)
    expect(w.rang[1]!.message).toEqual(w.rang[0]!.message)
  })

  it('back before it could be said: the phone hears that it is back, not that it stopped', async () => {
    w.push.reply = () => new Response(null, { status: 500 })
    w.answers.db = late
    await w.minutes(3)
    w.answers.db = WELL.db
    await w.minutes(2)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(5)
    expect(w.titles()).toEqual(['Venture 资料库恢复了'])
  })

  it('a test is the page’s button’s to send: the cron leaves it alone', async () => {
    await w.env.DB.prepare(`INSERT INTO notices (phone_id, kind, title, body, made_at) SELECT id, 'test', 't', 'b', ? FROM phones`).bind(T0).run()
    await w.minutes(3)
    expect(w.rang).toEqual([])
  })

  it('with no push keys set the record is kept all the same', async () => {
    w.env.WATCH_VAPID_PRIVATE_KEY = undefined
    w.answers.db = late
    await w.minutes(3)
    expect(w.rang).toEqual([])
    expect(await open()).toHaveLength(1)
  })
})

describe('the record', () => {
  it('keeps each new kind of wrong answer with its minute, and the last good one', async () => {
    await w.minutes(3)
    w.answers.db = late
    await w.minutes(4)
    w.answers.db = says(504, '{"code":"PGRST003","message":"Timed out acquiring connection from connection pool."}', { 'proxy-status': 'PostgREST; error=PGRST003' })
    await w.minutes(4)
    w.answers.db = late
    await w.minutes(2)
    const [problem] = await open()
    expect(problem).toMatchObject({ startedAt: T0 + 3 * MIN, build: 'dpl_old', buildAt: null })
    expect(problem!.parts).toMatchObject([{
      place: 'db', startedAt: T0 + 3 * MIN, lastOk: T0 + 2 * MIN,
      saw: [{ at: T0 + 3 * MIN, why: 'timeout' }, { at: T0 + 7 * MIN, why: 'status', status: 504, code: 'PGRST003' }],
    }])
  })

  it('remembers a build that went live just before', async () => {
    await w.minutes(2)
    w.answers.web = () => Response.json({ ok: true, build: 'dpl_new' })
    await w.minutes(2)
    w.answers.web = says(500, 'FUNCTION_INVOCATION_FAILED', { 'x-vercel-error': 'FUNCTION_INVOCATION_FAILED' })
    await w.minutes(2)
    expect(await open()).toMatchObject([{ build: 'dpl_new', buildAt: T0 + 2 * MIN }])
    expect(w.rang[0]!.message.body).toBe('10:47 开始。可能是新的 build 坏了。')
  })

  it('never keeps a word of an answer, nor a key', async () => {
    const secret = 'Puan Aminah 012-3456789'
    w.answers.web = says(500, `<html>${secret}</html>`, { 'x-vercel-error': `oops ${secret}` })
    w.answers.auth = says(500, JSON.stringify({ code: secret, msg: secret }))
    w.answers.db = says(500, JSON.stringify({ code: 'P0001', message: secret, hint: `Perhaps you meant ${secret}` }))
    await w.minutes(20)
    const kept = await everythingKept(w.env.DB)
    expect(kept).toContain('P0001')
    for (const word of [secret, 'Aminah', '3456789', w.env.SUPABASE_ANON_KEY!, w.env.WATCH_VAPID_PRIVATE_KEY!, w.env.OWNER_EMAIL!]) expect(kept).not.toContain(word)
  })

  it('is tidied on the hour: two weeks of minutes, and no phone that only asked', async () => {
    const hour = Math.ceil(T0 / 3_600_000) * 3_600_000
    await w.env.DB.batch([
      w.env.DB.prepare('INSERT INTO runs (minute, answers) VALUES (?, ?)').bind(hour / MIN - 14 * 1440 - 1, '{}'),
      w.env.DB.prepare('INSERT INTO runs (minute, answers) VALUES (?, ?)').bind(hour / MIN - 14 * 1440, '{}'),
      w.env.DB.prepare(`INSERT INTO phones (name, key_hash, endpoint, p256dh, auth, asked_at, heard_at) VALUES ('iPhone', 'x', 'e', 'p', 'a', ?, 0)`).bind(hour - 31 * MIN),
    ])
    await minute(w.env, hour, w.fetcher)
    expect((await w.env.DB.prepare('SELECT minute FROM runs ORDER BY minute').all()).results).toEqual([{ minute: hour / MIN - 14 * 1440 }, { minute: hour / MIN }])
    expect(await w.env.DB.prepare('SELECT count(*) AS n FROM phones').first('n')).toBe(1)
  })
})
