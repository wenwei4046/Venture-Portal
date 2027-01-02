import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Load, Strain } from '../src/load'
import { feed } from '../src/feed'
import { share, wrong } from '../src/load'
import { minute } from '../src/minute'
import { readProblems } from '../src/store'
import { knock, sign, throughAccess } from './access'
import { everythingKept, late, lost, makePhone, makeWorld, MIN, says, T0, WELL, type Phone, type Reply, type World } from './world'

// How hard the database works: kept each minute, rung when it is too much for five minutes — and never in the way of an outage.

const KEY = 'the-key-of-the-load'
const CALM: Load = { used: 35, most: 90, busy: 1, api: 31, slow_ms: 12, stuck: 0 }
const load = (over: Partial<Load> = {}): Reply => () => Response.json({ ...CALM, ...over })

let w: World
let phone: Phone
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  w = await makeWorld()
  w.env.WATCH_LOAD_KEY = KEY
  phone = await w.accepted(await makePhone())
})
const asked = () => w.calls.filter((c) => c.url.pathname === '/rest/v1/rpc/health_load')
const looks = async () => (await w.env.DB.prepare('SELECT * FROM loads ORDER BY minute').all<Load & { minute: number }>()).results
const strains = async () => (await w.env.DB.prepare('SELECT * FROM strains ORDER BY id').all<Strain>()).results
const after = (n: number) => T0 + n * MIN
/** So many minutes of each. */
const through = async (...parts: [number, Reply][]) => {
  for (const [n, reply] of parts) {
    w.answers.load = reply
    await w.minutes(n)
  }
}

describe('what is too much', () => {
  it('seven in ten of the connections the portal and the apps have, or of all there are; or a read of over three seconds', () => {
    const of = (over: Partial<Load>) => wrong({ ...CALM, ...over })
    expect(of({})).toEqual([])
    expect([of({ busy: 20 }), of({ busy: 21 })]).toEqual([[], ['full']])
    expect([of({ used: 62 }), of({ used: 63 })]).toEqual([[], ['full']])
    expect([of({ slow_ms: 3000 }), of({ slow_ms: 3001 })]).toEqual([[], ['slow']])
    expect(of({ busy: 30, slow_ms: 7000 })).toEqual(['full', 'slow'])
    // Given more connections, it is of those.
    expect(of({ busy: 30, api: 61 })).toEqual([])
    // Few are open while there is little to do: that is no end in sight.
    expect(share({ ...CALM, used: 12, api: 4, busy: 3 })).toBeCloseTo(12 / 90)
    // A transaction left open is kept, and rings nobody.
    expect(of({ stuck: 3 })).toEqual([])
  })
})

describe('every minute', () => {
  it('is asked once, after the three places, with a key of its own that no address shows', async () => {
    await w.minutes(2)
    expect(w.calls.map((c) => c.url.pathname).slice(0, 4).at(-1)).toBe('/rest/v1/rpc/health_load')
    expect(asked()).toHaveLength(2)
    const { url, init } = asked()[0]!
    expect(url.href).not.toContain(KEY)
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ p_key: KEY }), redirect: 'manual', signal: expect.any(AbortSignal) as AbortSignal })
    expect((init.headers as Record<string, string>).apikey).toBe(w.env.SUPABASE_ANON_KEY)
    expect(await looks()).toEqual([{ minute: T0 / MIN, ...CALM }, { minute: T0 / MIN + 1, ...CALM }])
    expect(w.rang).toEqual([])
    expect(await everythingKept(w.env.DB)).not.toContain(KEY)
  })

  it('without its key, or with no public key to knock with, nothing is asked and the rest goes on', async () => {
    for (const [i, over] of [{ WATCH_LOAD_KEY: undefined }, { WATCH_LOAD_KEY: ' ' }, { SUPABASE_ANON_KEY: 'sb_secret_x' }].entries()) await w.work(after(i), after(i), over)
    // The portal, each time, and Supabase while there is a key for it.
    expect(w.calls).toHaveLength(3 + 3 + 1)
    expect(asked()).toEqual([])
    expect(await looks()).toEqual([])
  })

  it('keeps nothing of an answer that is none', async () => {
    const none: Reply[] = [late, lost, says(403, '{"code":"42501","message":"Not open to you."}'), says(200, 'null'), says(200, '<html>'), () => Response.json({ ...CALM, busy: 'many' }), () => Response.json({ ...CALM, most: 0 }), () => Response.json({ ...CALM, used: -1 })]
    for (const reply of none) await through([1, reply])
    expect(asked()).toHaveLength(none.length)
    expect(await looks()).toEqual([])
    expect(w.rang).toEqual([])
  })

  it('two weeks of it are kept', async () => {
    const old = (minute: number) => w.env.DB.prepare('INSERT INTO loads (minute, used, most, busy, api, slow_ms, stuck) VALUES (?, 1, 90, 0, 1, 0, 0)').bind(minute).run()
    const hour = Math.ceil(T0 / (60 * MIN)) * 60
    for (const minute of [hour - 14 * 1440 - 1, hour - 14 * 1440]) await old(minute)
    await w.work(hour * MIN)
    expect((await looks()).map((l) => l.minute)).toEqual([hour - 14 * 1440, hour])
  })
})

describe('too much for five minutes', () => {
  it('rings once, says how much and since when; and once more when three looks are good', async () => {
    await through([1, load()], [4, load({ busy: 24 })])
    expect(w.rang).toEqual([])
    await through([1, load({ busy: 22 })])
    expect(w.rang.map((r) => [r.message.title, r.message.body])).toEqual([['Venture 资料库很忙', '连接用到 80%。10:44 开始。还没有停。']])
    await through([10, load({ busy: 29, slow_ms: 4200 })])
    expect(w.rang).toHaveLength(1)
    expect(await strains()).toMatchObject([{ started_at: after(1), ended_at: null, why: 'full,slow', told_at: after(5) }])
    await through([2, load()], [1, load({ busy: 25 })], [2, load()])
    expect(w.rang).toHaveLength(1)
    await through([1, load()])
    expect(w.titles()).toEqual(['Venture 资料库很忙', 'Venture 资料库不忙了'])
    expect(w.rang[1]!.message.body).toBe('忙了 18 分钟（10:44–11:02）。')
    const [s] = await strains()
    expect(s).toMatchObject({ started_at: after(1), ended_at: after(19) })
    expect(JSON.parse(s!.worst)).toMatchObject({ busy: 29, slow_ms: 4200 })
    await through([5, load()])
    expect(w.rang).toHaveLength(2)
  })

  it('a read that goes on says how long', async () => {
    await through([5, load({ slow_ms: 5210 })])
    expect(w.rang.map((r) => r.message.body)).toEqual(['最久的读取 5.2 秒。10:43 开始。还没有停。'])
  })

  it('one good look among them, and it is not', async () => {
    for (let i = 0; i < 4; i++) await through([4, load({ busy: 30 })], [1, load()])
    expect(w.rang).toEqual([])
    expect(await strains()).toEqual([])
  })

  it('a look may be missing, for the busiest does not answer at all: three of five are enough, two are not', async () => {
    await through([1, load({ busy: 30 })], [3, late], [1, load({ busy: 30 })])
    expect(w.rang).toEqual([])
    await through([1, load()], [1, load({ busy: 30 })], [1, late], [1, load({ busy: 30 })], [1, late], [1, load({ busy: 30 })])
    expect(w.titles()).toEqual(['Venture 资料库很忙'])
    expect((await strains())[0]!.started_at).toBe(after(6))
  })

  it('comes again later: another of its own', async () => {
    await through([5, load({ busy: 30 })], [3, load()], [5, load({ busy: 30 })])
    expect(w.titles()).toEqual(['Venture 资料库很忙', 'Venture 资料库不忙了', 'Venture 资料库很忙'])
    expect(new Set(w.rang.map((r) => r.message.id)).size).toBe(3)
    expect(await strains()).toHaveLength(2)
  })
})

describe('the phone', () => {
  it('reads it as public/watch-sw.js expects, with nothing to press, and the end takes its place', async () => {
    await through([5, load({ busy: 30 })], [3, load()])
    const [busy, eased] = w.rang.map((r) => r.message)
    expect(busy).toEqual({
      title: 'Venture 资料库很忙', body: '连接用到 100%。10:43 开始。还没有停。', url: `/outage-alerts/?n=${busy!.id}`, tag: 'watch-load', id: `load-${T0 / MIN + 4}`,
      watch: { home: w.env.WATCH_URL, notice: 0, made: after(4) },
    })
    expect(eased!.tag).toBe(busy!.tag)
  })

  it('refused, it is tried each minute while the database answers, and is the same notice each time', async () => {
    w.push.reply = () => new Response(null, { status: 503 })
    await through([7, load({ busy: 30 })])
    expect(w.rang).toEqual([])
    w.push.reply = () => new Response(null, { status: 201 })
    await through([1, late])
    expect(w.rang).toEqual([])
    await through([3, load({ busy: 30 })])
    expect(w.rang.map((r) => [r.message.id, r.message.watch.made])).toEqual([[`load-${T0 / MIN + 4}`, after(4)]])
  })

  it('told nothing of the strain, it is told nothing of its end', async () => {
    w.push.reply = () => new Response(null, { status: 503 })
    await through([5, load({ busy: 30 })], [2, load()])
    w.push.reply = () => new Response(null, { status: 201 })
    await through([4, load()])
    expect(w.rang).toEqual([])
    expect((await strains())[0]!.ended_at).toBe(after(5))
  })

  it('one that is gone for good is not tried again, and the other is told', async () => {
    await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    w.push.reply = (p) => new Response(null, { status: p === phone ? 410 : 201 })
    await through([6, load({ busy: 30 })])
    expect(w.rang.map((r) => r.phone)).toEqual(['Android'])
    expect(await w.env.DB.prepare('SELECT gone_at FROM phones WHERE name = ?').bind('iPhone').first('gone_at')).toBe(after(4))
  })
})

describe('beside an outage', () => {
  it('the database stops in the middle of it: that rings as ever, and nobody hears that it is only busy, or busy no more', async () => {
    w.push.reply = () => new Response(null, { status: 503 })
    await through([5, load({ busy: 30 })])
    w.push.reply = () => new Response(null, { status: 201 })
    w.answers.db = late
    await through([20, late])
    expect(w.titles()).toEqual(['Venture 资料库停了', '还没好：Venture 资料库'])
    // Out of sight for a quarter of an hour: whether it still goes on is not known, and not said.
    expect((await strains())[0]!.ended_at).toBe(after(5))
    w.answers.db = WELL.db
    await through([4, load()])
    expect(w.titles().at(-1)).toBe('Venture 资料库恢复了')
    expect(w.titles()).toHaveLength(3)
  })

  it('told that it is busy, and then it stops: nobody hears that it is busy no more, which nobody saw', async () => {
    await through([5, load({ busy: 30 })])
    w.answers.db = late
    await through([20, late])
    expect((await strains())[0]!.ended_at).toBe(after(5))
    w.answers.db = WELL.db
    await through([6, load()])
    expect(w.titles()).toEqual(['Venture 资料库很忙', 'Venture 资料库停了', '还没好：Venture 资料库', 'Venture 资料库恢复了'])
  })

  it('whatever breaks in here, what has stopped is rung and recorded all the same', async () => {
    w.answers.db = late
    const real = w.env.DB
    const broken = new Proxy(real, { get: (t, k) => (k === 'prepare'
      ? (sql: string) => { if (/\b(loads|strains)\b/.test(sql)) throw new Error('D1_ERROR: no such table: loads'); return t.prepare(sql) }
      : ((v: unknown) => (typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v))(Reflect.get(t, k))) })
    for (let i = 0; i < 3; i++) await minute({ ...w.env, DB: broken }, after(i), w.fetcher, after(i))
    expect(w.titles()).toEqual(['Venture 资料库停了'])
    expect(await readProblems(real, 'open')).toHaveLength(1)
  })
})

describe('where it is read', () => {
  beforeEach(() => vi.stubGlobal('fetch', throughAccess(w)))
  it('Claude’s reading says it in words, a week of it, and tells no prompt', async () => {
    const read = async (now: number) => {
      const res = await feed(w.env, now)
      return ((await res.json()) as { load: { now: string | null; strains: { from: string; to: string | null; evidence: string }[] } }).load
    }
    await through([5, load({ busy: 24, slow_ms: 3900 })])
    expect(await read(after(5))).toEqual({ now: '连接 35 / 90 · 在跑 24 · 最久 3.9 秒 · 卡住 0', strains: [{ from: '2027-01-01T10:43:00+08:00', to: null, evidence: '连接用到 80%，最久的读取 3.9 秒' }] })
    await through([3, load()])
    expect((await read(after(8))).strains[0]!.to).toBe('2027-01-01T10:48:00+08:00')
    expect(await read(after(8) + 7 * 1440 * MIN)).toEqual({ now: null, strains: [] })
    expect(JSON.stringify(await read(after(8)))).not.toMatch(/请做|worktree|PR/)
  })
  const page = async (now: number) => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
    return (await knock(w, '/status', await sign({ email: 'Owner@example.com' }, 'the-status-page'), {}, w.env)).text()
  }

  it('/status says it while it is fresh, the strain that goes on with its prompt, and the ones before', async () => {
    await through([1, load({ used: 41, busy: 3, slow_ms: 240 })])
    expect(await page(after(1))).toContain('资料库：连接 41 / 90 · 在跑 3 · 最久 0.2 秒 · 卡住 0')
    expect(await page(after(9))).not.toContain('连接 41 / 90')
    await through([5, load({ busy: 27 })])
    const busy = await page(after(6))
    expect(busy).toContain('<h1>资料库很忙</h1>')
    expect(busy).toContain('连接用到 90%')
    expect(busy).toContain('要停掉一条连线、改 production 资料库或 env 之前，先停下来问我。')
    await through([3, load()])
    const eased = await page(after(9))
    expect(eased).toContain('<h1>都正常</h1>')
    expect(eased).toContain('资料库忙过')
  })
})
