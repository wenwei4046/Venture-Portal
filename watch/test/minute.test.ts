import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PATH } from '../src/places'
import { minute } from '../src/minute'
import { readProblems } from '../src/store'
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
    await Promise.all([w.work(T0), w.work(T0 + 20_000, T0)])
    expect(w.calls).toHaveLength(3)
    await w.work(T0 + MIN)
    await w.work(T0 + MIN)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('works several handed over together one at a time, and never goes back to an earlier one', async () => {
    w.answers.db = late
    await w.work(T0)
    await Promise.all([1, 2, 3].map((i) => w.work(T0 + i * MIN, T0 + 3 * MIN)))
    await w.work(T0 + 9 * MIN)
    await w.work(T0 + 8 * MIN, T0 + 10 * MIN)
    expect(w.calls.filter((c) => c.url.pathname === PATH.db)).toHaveLength(3)
    expect(await worked()).toEqual([0, 1, 9])
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    w.answers.db = WELL.db
    for (let i = 10; i < 14; i++) await w.work(T0 + i * MIN)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 资料库恢复了'])
    expect(await open()).toEqual([])
  })

  // One late minute and the next on time would make two misses of one hiccup.
  it('never checks twice within seconds: a minute handed over late is the next one’s too', async () => {
    w.answers.db = late
    await w.work(T0, T0 + 50_000)
    await w.work(T0 + MIN, T0 + MIN + 2_000)
    expect(w.calls).toHaveLength(3)
    await w.work(T0 + 2 * MIN)
    expect(w.calls.filter((c) => c.url.pathname === PATH.db)).toHaveLength(2)
  })

  it('goes on without a minute that died in the middle — and whatever a run left behind, the next has its turn', async () => {
    const left = (minute: number, until: number) => w.env.DB.prepare('INSERT OR REPLACE INTO runs (minute, until) VALUES (?, ?)').bind(minute / MIN, until).run()
    await left(T0, T0 + 40_000)
    await w.work(T0 + MIN)
    expect(w.calls).toHaveLength(3)
    // An end no turn can have.
    await left(T0 + MIN, T0 + 900 * MIN)
    await w.work(T0 + 2 * MIN)
    expect(w.calls).toHaveLength(6)
    // A minute that has not come yet is not worked, or none before it would be.
    await w.work(T0 + 500 * MIN, T0 + 3 * MIN)
    await w.work(T0 + 3 * MIN)
    expect(await worked()).toEqual([2, 3])
  })

  it('a minute so slow that the next has had its turn writes nothing, and rings nobody', async () => {
    w.answers.db = late
    await w.work(T0)
    let go!: () => void
    const held = new Promise<void>((done) => { go = done })
    const slow = db({ batch: async <T,>(list: D1PreparedStatement[]) => { if (list.length > 3) await held; return w.env.DB.batch<T>(list) } })
    const first = w.work(T0 + MIN, T0 + MIN, { DB: slow })
    await vi.waitFor(() => expect(w.calls).toHaveLength(6))
    w.answers.db = WELL.db
    await w.work(T0 + 2 * MIN)
    go()
    await expect(first).rejects.toThrow(/UNIQUE|constraint/i)
    expect(await worked()).toEqual([0, 2])
    expect(w.rang).toEqual([])
    expect(await open()).toEqual([])
  })

  it('nor does one so slow to send wake what later ones have finished', async () => {
    // The other phone is refused all the while, so the slow run ends with something still to send.
    await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.db = late
    await w.work(T0)
    let go!: () => void
    const held = new Promise<void>((done) => { go = done })
    const slow = minute(w.env, T0 + MIN, (async (input: RequestInfo, init?: RequestInit) => {
      if (String(input) !== phone.endpoint) return w.fetcher(input, init)
      await held
      return new Response(null, { status: 201 })
    }) as typeof fetch, T0 + MIN)
    await vi.waitFor(async () => expect(await open()).toHaveLength(1))
    w.answers.db = WELL.db
    for (let i = 2; i < 5; i++) await w.work(T0 + i * MIN)
    go()
    await slow
    w.push.reply = () => new Response(null, { status: 201 })
    for (let i = 5; i < 9; i++) await w.work(T0 + i * MIN)
    expect(w.titles()).toEqual(['Venture 资料库恢复了', 'Venture 资料库恢复了'])
    expect(await w.env.DB.prepare('SELECT count(*) AS n FROM notices WHERE done_at IS NULL').first('n')).toBe(0)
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

  // "停了 5 小时 2 分钟", of two hiccups with the watch standing still between them.
  it('a miss before the watch itself stood still and one after it are not yet an outage; one more is, and began there', async () => {
    w.answers.db = late
    await w.work(T0)
    await w.work(T0 + 300 * MIN)
    expect(w.rang).toEqual([])
    await w.work(T0 + 301 * MIN)
    expect(w.rang.map((r) => r.message)).toMatchObject([{ title: 'Venture 资料库停了', body: expect.stringMatching(/^15:43 开始。/) as string }])
  })

  it('but a cron that only comes seldom still rings, one look later', async () => {
    w.answers.db = late
    for (const i of [0, 7, 14]) await w.work(T0 + i * MIN)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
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
    expect(w.rang[1]).toMatchObject({ at: T0 + 5 * MIN, message: { body: '登入 10:47，资料库 10:43 开始。可能是整台 Supabase 机器停了，像 12 Dec 2026 那次。', tag: w.rang[0]!.message.tag } })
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
    expect(w.rang[1]!.message.body).toMatch(/^登入 10:48，资料库 10:43 开始。/)
    const [problem] = await open()
    expect(problem!.parts.find((p) => p.place === 'auth')).toMatchObject({
      startedAt: T0 + 5 * MIN, endedAt: null, lastOk: T0 + 4 * MIN, saw: [{ at: T0, why: 'timeout' }, { at: T0 + 5 * MIN, why: 'timeout' }],
    })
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
    const stoppedFor = async () => w.rang.at(-1)!.message.body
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
    // The sign-in's own time, from its first miss to its first good answer.
    expect(await stoppedFor()).toBe('停了 5 小时 4 分钟（10:43–15:47）。资料库还停着。')
  })

  it('恢复了 of only some of a problem’s places tells their time, not the problem’s', async () => {
    w.answers.db = late
    await w.minutes(4)
    w.answers.auth = late
    await w.minutes(2)
    w.answers.auth = WELL.auth
    await w.minutes(30)
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.db = WELL.db
    await w.minutes(3)
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(2)
    expect(w.rang.map((r) => r.message).find((m) => m.title === 'Venture 登入恢复了')!.body).toBe('停了 2 分钟（10:47–10:49）。资料库还停着。')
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
    expect(w.rang[1]!.message.body).toBe('10:43 开始，还没有人按「收到」。')
    await w.minutes(60)
    expect(w.rang).toHaveLength(2)
  })

  it('the second ring names what is still down, not what has come back — and since when that is', async () => {
    w.answers.db = late
    await w.minutes(3)
    w.answers.auth = late
    await w.minutes(2)
    w.answers.db = WELL.db
    await w.minutes(15)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 登入、资料库停了', '还没好：Venture 登入'])
    expect(w.rang[2]!.message.body).toBe('10:46 开始，还没有人按「收到」。')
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

  it('pressed on the page before the first ring could get through: it does not come late either', async () => {
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.db = late
    await w.minutes(3)
    await w.env.DB.prepare('UPDATE notices SET seen_at = ?').bind(w.now).run()
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(30)
    expect(w.rang).toEqual([])
    w.answers.db = WELL.db
    await w.minutes(3)
    expect(w.titles()).toEqual(['Venture 资料库恢复了'])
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
      watch: { home: w.env.WATCH_URL, notice, made: T0 + MIN, seen: await seenToken(w.env, notice) },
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

  it('two phones each hear it once, however often one of them is refused', async () => {
    const android = await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    let busy = 3
    w.push.reply = (p) => (p === android && busy-- > 0 ? new Response('try later', { status: 503 }) : new Response(null, { status: 201 }))
    w.answers.db = late
    await w.minutes(10)
    expect(w.rang.map((r) => [r.phone, r.at - T0])).toEqual([['iPhone', MIN], ['Android', 4 * MIN]])
    const { results } = await w.env.DB.prepare('SELECT phone, tries, ok FROM sends ORDER BY phone').all()
    expect(results).toEqual([{ phone: 'Android', tries: 4, ok: 1 }, { phone: 'iPhone', tries: 1, ok: 1 }])
    // The quarter of an hour counts from the first phone that rang.
    await w.minutes(10)
    expect(w.rang.slice(2).map((r) => [r.message.title, r.at - T0])).toEqual([['还没好：Venture 资料库', 16 * MIN], ['还没好：Venture 资料库', 16 * MIN]])
  })

  it('a phone its push service no longer knows is not tried again', async () => {
    w.push.reply = () => new Response(null, { status: 410 })
    w.answers.db = late
    await w.minutes(10)
    expect(w.calls.filter((c) => c.url.href === phone.endpoint)).toHaveLength(1)
    expect(await w.env.DB.prepare('SELECT gone_at FROM phones').first('gone_at')).toBe(T0 + MIN)
  })

  it('a push that is refused is tried each minute: while it is down it is news', async () => {
    w.push.reply = () => new Response('{"reason":"BadJwtToken"}', { status: 403 })
    w.answers.db = late
    await w.minutes(90)
    expect(await w.env.DB.prepare('SELECT status, reason, tries FROM sends').first()).toEqual({ status: 403, reason: '{"reason":"BadJwtToken"}', tries: 89 })
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(1)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('told late, it is told how things stand now: what is back by then is not named, and another day says its date', async () => {
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.auth = w.answers.db = late
    await w.minutes(4)
    w.answers.auth = WELL.auth
    for (let hour = 1; hour <= 15; hour++) await w.work(T0 + hour * 60 * MIN)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.work(T0 + 16 * 60 * MIN)
    expect(w.rang.map((r) => r.message)).toMatchObject([{ title: 'Venture 资料库停了', body: expect.stringMatching(/^1 Jan 10:43 开始。/) as string }])
  })

  // 12:03 停了, 12:15 恢复了 — of the time before. It stood there for ten hours while the database was down.
  it('恢复了 waits while the place is down again, and comes when it is true', async () => {
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.db = WELL.db
    await w.minutes(10)
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(5)
    expect(w.titles()).toEqual(['Venture 资料库停了', 'Venture 资料库停了'])
    w.answers.db = WELL.db
    await w.minutes(3)
    expect(w.titles().slice(2)).toEqual(['Venture 资料库恢复了', 'Venture 资料库恢复了'])
    expect(new Set(w.rang.slice(2).map((r) => r.message.tag))).toEqual(new Set(w.rang.slice(0, 2).map((r) => r.message.tag)))
  })

  it('however many of them wait, they do not hide one that is true', async () => {
    w.answers.web = lost
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.web = WELL.web
    await w.minutes(4)
    for (let i = 0; i < 14; i++) {
      w.answers.db = late
      await w.minutes(2)
      w.answers.db = WELL.db
      await w.minutes(3)
    }
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(3)
    expect(w.titles()).toEqual(['Venture 网页停了', 'Venture 资料库停了', 'Venture 网页恢复了'])
  }, 20_000)

  it('a phone is not told of what was over before it came', async () => {
    await w.env.DB.prepare('DELETE FROM phones').run()
    w.answers.db = late
    await w.minutes(3)
    w.answers.db = WELL.db
    await w.minutes(4)
    await w.accepted(await makePhone())
    await w.env.DB.prepare('UPDATE phones SET joined_at = ?').bind(w.now).run()
    await w.minutes(3)
    expect(w.rang).toEqual([])
  })

  it('what is down goes first, however much there is to say of what is back', async () => {
    w.push.reply = () => new Response(null, { status: 503 })
    for (let i = 0; i < 7; i++) {
      w.answers.web = lost
      await w.minutes(2)
      w.answers.web = WELL.web
      await w.minutes(3)
    }
    w.answers.db = late
    await w.minutes(2)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.minutes(1)
    expect(w.titles()).toHaveLength(3)
    expect(w.titles()[0]).toBe('Venture 资料库停了')
    await w.minutes(2)
    expect(w.titles().filter((t) => t === 'Venture 网页恢复了')).toHaveLength(7)
  })

  // Six connections at once is what Cloudflare gives a run. Two phones on a push service that hangs, each owed two 恢复了, had them all,
  // and the third phone's 停了 died in the queue behind them, minute after minute.
  it('a push service that hangs cannot keep what is down from a phone on another', async () => {
    for (const name of ['iPad', 'Mac']) await w.accepted(await makePhone(name))
    await w.env.DB.prepare(`UPDATE phones SET name = 'well' WHERE id = 1`).run()
    const well = phone.endpoint
    w.push.reply = () => new Response(null, { status: 503 })
    for (const place of ['auth', 'db'] as const) {
      w.answers[place] = lost
      await w.minutes(2)
      w.answers[place] = WELL[place]
      await w.minutes(3)
    }
    w.answers.web = lost
    await w.minutes(1)
    w.push.reply = () => new Response(null, { status: 201 })
    let [open, most] = [0, 0]
    await minute(w.env, w.now, (async (input: RequestInfo, init?: RequestInit) => {
      const href = String(input)
      if (!w.phones.some((p) => p.endpoint === href)) return w.fetcher(input, init)
      most = Math.max(most, ++open)
      try {
        // Beyond six it would wait for one of them to end.
        if (most > 6) throw new DOMException('queued till its time was up', 'TimeoutError')
        await new Promise((done) => setTimeout(done, 5))
        if (href !== well) throw new DOMException('no answer', 'TimeoutError')
        return await w.fetcher(input, init)
      } finally {
        open--
      }
    }) as typeof fetch, w.now)
    expect(w.titles()).toContain('Venture 网页停了')
    // One each; and only the phone that took its first is sent the rest.
    expect(most).toBe(3)
  })

  it('a phone that comes while something is down is told of it, though the others were told long ago', async () => {
    w.answers.db = late
    await w.minutes(5)
    await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    await w.minutes(1)
    expect(w.rang.map((r) => [r.phone, r.message.title])).toEqual([['iPhone', 'Venture 资料库停了'], ['Android', 'Venture 资料库停了']])
    // Not once somebody has answered.
    await w.press()
    await w.accepted(await makePhone('iPad'))
    await w.minutes(5)
    expect(w.rang).toHaveLength(2)
  })

  it('a phone that is gone for good, or refused for hours, does not keep the others from what they are owed', async () => {
    const busy = await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    await w.env.DB.prepare(`INSERT INTO phones (name, key_hash, endpoint, p256dh, auth, joined_at, heard_at, gone_at) VALUES ('iPad', 'x', 'https://web.push.apple.com/x', 'p', 'a', 0, 0, 1)`).run()
    w.push.reply = () => new Response(null, { status: 503 })
    for (let i = 0; i < 25; i++) {
      w.answers.web = lost
      await w.minutes(2)
      w.answers.web = WELL.web
      await w.minutes(3)
    }
    w.push.reply = (p) => new Response(null, { status: p === busy ? 503 : 201 })
    await w.minutes(10)
    expect(w.rang.map((r) => r.phone)).toEqual(Array.from({ length: 25 }, () => 'iPhone'))
  }, 20_000)

  it('a push service that hangs holds up no other phone', async () => {
    await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    w.answers.db = late
    await w.work(T0)
    const began: string[] = []
    let go!: () => void
    const held = new Promise<void>((done) => { go = done })
    const run = minute(w.env, T0 + MIN, (async (input: RequestInfo, init?: RequestInit) => {
      const host = new URL(String(input)).host
      if (/push|fcm/.test(host)) began.push(host)
      if (host === new URL(phone.endpoint).host) await held
      return w.fetcher(input, init)
    }) as typeof fetch, T0 + MIN)
    await vi.waitFor(() => expect(w.rang.map((r) => r.phone)).toEqual(['Android']))
    expect(began).toHaveLength(2)
    go()
    await run
  })

  it('that it is back is no news a day later: it is not sent then', async () => {
    w.answers.db = late
    await w.minutes(3)
    w.push.reply = () => new Response(null, { status: 503 })
    w.answers.db = WELL.db
    await w.minutes(4)
    w.push.reply = () => new Response(null, { status: 201 })
    await w.env.DB.batch([
      w.env.DB.prepare(`UPDATE notices SET made_at = made_at - 86400000 WHERE kind = 'up'`),
      w.env.DB.prepare('UPDATE phones SET joined_at = 0'),
    ])
    await w.minutes(3)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    expect(await w.env.DB.prepare('SELECT count(*) AS n FROM notices WHERE done_at IS NULL').first('n')).toBe(0)
  })

  // Shown once more and not rung twice: public/watch-sw.js knows it by its number and the minute it was made.
  it('one that was taken, but never written down as taken, goes out once more as the same', async () => {
    w.answers.db = late
    await w.work(T0)
    const lossy = db({ batch: async <T,>(list: D1PreparedStatement[]) => { if (w.rang.length) throw new Error('D1_ERROR: Network connection lost.'); return w.env.DB.batch<T>(list) } })
    await expect(w.work(T0 + MIN, T0 + MIN, { DB: lossy })).rejects.toThrow('Network connection lost')
    for (let i = 2; i < 6; i++) await w.work(T0 + i * MIN)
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

  // Half an hour of 500s was not in the evidence, and Vercel was blamed for it: the same answer had been seen before it came back.
  it('keeps what a place answers once it has fallen again, though it had answered so before', async () => {
    w.answers.auth = late
    w.answers.web = says(500)
    await w.minutes(2)
    w.answers.web = WELL.web
    await w.minutes(3)
    w.answers.web = late
    await w.minutes(2)
    w.answers.web = says(500)
    await w.minutes(3)
    const web = (await open())[0]!.parts.find((p) => p.place === 'web')!
    expect(web.saw.map((s) => [(s.at - T0) / MIN, s.status ?? s.why])).toEqual([[0, 500], [5, 'timeout'], [7, 500]])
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

  it('is tidied on the hour: two weeks of minutes', async () => {
    const hour = Math.ceil(T0 / 3_600_000) * 3_600_000
    const kept = (minute: number) => w.env.DB.prepare('INSERT INTO runs (minute, until, answers) VALUES (?, 0, ?)').bind(minute, '{}')
    await w.env.DB.batch([kept(hour / MIN - 14 * 1440 - 1), kept(hour / MIN - 14 * 1440)])
    await w.work(hour)
    expect((await w.env.DB.prepare('SELECT minute FROM runs ORDER BY minute').all()).results).toEqual([{ minute: hour / MIN - 14 * 1440 }, { minute: hour / MIN }])
  })
})
