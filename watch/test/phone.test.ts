import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'
import { minute } from '../src/minute'
import { codeOf, sha256, unseal } from '../src/phone'
import { seenToken } from '../src/push'
import { late, makePhone, makeWorld, MIN, T0, type Phone, type World } from './world'

let w: World
let phone: Phone
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(Date, 'now').mockImplementation(() => w.now)
  w = await makeWorld()
  phone = await makePhone()
  vi.stubGlobal('fetch', (input: RequestInfo, init?: RequestInit) => w.fetcher(input, init))
})

const PORTAL = 'https://erp.houzsventure.com'
const post = async (path: string, body: unknown, origin: string | null = PORTAL) => {
  const res = await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/${path}`, {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: origin ? { origin } : {},
  }) as Parameters<typeof worker.fetch>[0], w.env)
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : null, cors: res.headers.get('access-control-allow-origin') }
}
const hello = (p: Phone, more: object = {}) => post('hello', { key: p.key, name: p.name, endpoint: p.endpoint, p256dh: p.p256dh, auth: p.auth, ...more })
const rows = async () => (await w.env.DB.prepare('SELECT name, endpoint, gone_at FROM phones ORDER BY id').all()).results
/** What the phone carries to /status in its link. */
const ask = async (p: Phone) => (await hello(p, { ask: true })).body as { state: string; code: string; join: string }
const pushes = (p: Phone) => w.calls.filter((c) => c.url.href === p.endpoint).length

describe('a phone asks', () => {
  it('and is given its code and itself, sealed, to carry to the owner’s page — the watch keeps nothing of it', async () => {
    const answer = await hello(phone, { ask: true })
    expect(answer).toMatchObject({ status: 200, cors: PORTAL, body: { state: 'waiting', code: codeOf(await sha256(phone.key)), join: expect.stringMatching(/^[\w-]{300,}$/) as string } })
    const { join } = answer.body as { join: string }
    expect(await unseal(join, w.env, w.now)).toEqual({ name: 'iPhone', key: await sha256(phone.key), endpoint: phone.endpoint, p256dh: phone.p256dh, auth: phone.auth, at: w.now })
    // Sealed: a log that kept the address of the page would not have the phone's.
    expect(atob(join.replace(/-/g, '+').replace(/_/g, '/'))).not.toMatch(/apple|iPhone/)
    expect(await rows()).toEqual([])
    w.phones.push(phone)
    w.answers.db = late
    await w.minutes(3)
    expect(w.rang).toEqual([])
  })

  it('what it carries is good for half an hour, here alone, and not if a letter of it is changed', async () => {
    const { join } = await ask(phone)
    expect(await unseal(join, w.env, w.now + 29 * MIN)).not.toBeNull()
    expect(await unseal(join, w.env, w.now + 30 * MIN)).toBeNull()
    const elsewhere = await makeWorld()
    expect(await unseal(join, elsewhere.env, w.now)).toBeNull()
    for (const bad of ['', 'x', join.slice(1), `${join.slice(0, 40)}${join[40] === 'A' ? 'B' : 'A'}${join.slice(41)}`, 'é', '%%%']) expect(await unseal(bad, w.env, w.now)).toBeNull()
  })

  it('only opening the app asks for nothing: a phone taken off stays off', async () => {
    expect((await hello(phone)).body).toEqual({ state: 'off' })
  })

  // D1's free plan writes 100,000 rows a day, and past that answers nothing: 21,400 hellos would have stopped the watch for the day.
  it('a stranger has the watch write nothing, however often it speaks', async () => {
    const written = { n: 0 }
    const counting = (s: D1PreparedStatement): D1PreparedStatement => new Proxy(s, {
      get: (real, k) => k === 'bind' ? (...v: unknown[]) => counting(real.bind(...v))
        : k === 'run' || k === 'all' ? async () => { const r = await real.all(); written.n += r.meta.rows_written; return r }
          : k === 'first' ? async () => { const r = await real.all(); written.n += r.meta.rows_written; return r.results[0] ?? null }
            : undefined,
    })
    const real = w.env.DB
    w.env.DB = new Proxy(real, { get: (db, k) => k === 'prepare' ? (sql: string) => counting(db.prepare(sql)) : (() => { throw new Error('A stranger reached ' + String(k)) }) })
    for (let i = 0; i < 3; i++) {
      const stranger = await makePhone()
      expect((await hello(stranger, { ask: true })).status).toBe(200)
      expect((await hello(stranger)).status).toBe(200)
      expect((await post('off', { key: stranger.key })).status).toBe(200)
      expect((await post('seen', { notice: 1, seen: stranger.key })).status).toBe(403)
    }
    expect(written.n).toBe(0)
    w.env.DB = real
  })
})

describe('a phone the owner has taken in', () => {
  beforeEach(async () => void (await w.accepted(phone)))

  it('is on, and rings', async () => {
    expect((await hello(phone)).body).toEqual({ state: 'on' })
    w.answers.db = late
    await w.minutes(2)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('with a new address: taken at once, no second asking — and the next alarm goes there', async () => {
    const renewed = { ...(await makePhone()), key: phone.key }
    w.phones.push(renewed)
    expect((await hello(renewed)).body).toEqual({ state: 'on' })
    expect(await rows()).toMatchObject([{ endpoint: renewed.endpoint }])
    // Tried at once, that the next to use it is not an alarm.
    expect(w.rang.map((r) => r.message.watch.check)).toEqual([true])
    w.answers.db = late
    await w.minutes(2)
    expect(w.rang.at(-1)!.message.title).toBe('Venture 资料库停了')
    expect(pushes(phone)).toBe(0)
  })

  // Until 2027-01-01 the same dead address was taken back at each open: both screens said "on", and no outage ever rang.
  it('with a dead address is told to make a new one — and is rung with it, hours into the outage, though another phone was told', async () => {
    await w.accepted(await makePhone('Android', 'fcm.googleapis.com'))
    w.push.reply = (p) => new Response(null, { status: p === phone ? 410 : 201 })
    w.answers.db = late
    await w.minutes(3)
    expect(await rows()).toMatchObject([{ gone_at: T0 + MIN }, { gone_at: null }])
    for (const ask of [false, true]) expect((await hello(phone, { ask })).body).toEqual({ state: 'renew' })
    await w.minutes(180)
    expect(pushes(phone)).toBe(1)
    expect(w.rang.map((r) => r.phone)).toEqual(['Android', 'Android'])

    const renewed = { ...(await makePhone()), key: phone.key }
    w.phones.push(renewed)
    expect((await hello(renewed)).body).toEqual({ state: 'on' })
    await w.minutes(1)
    expect(w.rang.filter((r) => r.phone === 'iPhone' && !r.message.watch.check).map((r) => r.message.title)).toEqual(['还没好：Venture 资料库'])
  })

  it('with an address that arrives while the old one is being refused keeps the new', async () => {
    const renewed = { ...(await makePhone()), key: phone.key }
    w.phones.push(renewed)
    w.answers.db = late
    await w.work(T0)
    const refusedLate = (async (input: RequestInfo, init?: RequestInit) => {
      if (String(input) !== phone.endpoint) return w.fetcher(input, init)
      await hello(renewed)
      return new Response(null, { status: 410 })
    }) as typeof fetch
    await minute(w.env, T0 + MIN, refusedLate, T0 + MIN)
    expect(await rows()).toMatchObject([{ endpoint: renewed.endpoint, gone_at: null }])
    await w.work(T0 + 2 * MIN)
    expect(w.rang.filter((r) => !r.message.watch.check).map((r) => r.message.title)).toEqual(['Venture 资料库停了'])
  })

  // An address dies in a quiet week, and its push service tells nobody until something is sent: the first to know was an alarm.
  it('has its address tried once a week, and learns in time that it is dead', async () => {
    const days = (n: number) => vi.spyOn(Date, 'now').mockReturnValue(T0 + n * 1440 * MIN)
    for (const day of [1, 6]) { days(day); await hello(phone) }
    expect(pushes(phone)).toBe(0)
    days(7)
    expect((await hello(phone)).body).toEqual({ state: 'on' })
    expect(w.rang.map((r) => r.message)).toMatchObject([{ tag: 'watch-check', watch: { check: true } }])
    expect(w.calls.at(-1)!.init.headers).toMatchObject({ Topic: 'watch-check' })
    days(13)
    await hello(phone)
    expect(pushes(phone)).toBe(1)
    // An alarm it took proves it as well.
    await w.env.DB.prepare('UPDATE phones SET proved_at = 0').run()
    w.answers.db = late
    for (const minute of [0, 1]) await w.work(T0 + 13 * 1440 * MIN + minute * MIN)
    await hello(phone)
    expect(pushes(phone)).toBe(2)
    // Refused, a new address is the cure; only one that is gone is not tried any more. Busy, or no answer: not the phone's fault.
    for (const [status, state, gone] of [[503, 'on', false], [429, 'on', false], [410, 'renew', true], [403, 'renew', false]] as const) {
      await w.env.DB.prepare('UPDATE phones SET gone_at = NULL, proved_at = 0').run()
      w.push.reply = () => new Response(null, { status })
      expect((await hello(phone)).body).toEqual({ state })
      expect((await rows())[0]!.gone_at !== null).toBe(gone)
    }
  })

  // It was marked gone, with its new address, for a refusal that had passed a minute later: ten hours of outage and not one push.
  it('with a push service that refuses everything for a moment, is still rung afterwards', async () => {
    await w.env.DB.prepare('UPDATE phones SET proved_at = 0').run()
    w.push.reply = () => new Response(null, { status: 403 })
    expect((await hello(phone)).body).toEqual({ state: 'renew' })
    const renewed = { ...(await makePhone()), key: phone.key }
    w.phones.push(renewed)
    expect((await hello(renewed)).body).toEqual({ state: 'renew' })
    w.push.reply = () => new Response(null, { status: 201 })
    w.answers.db = late
    await w.minutes(2)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('with an address that is refused, though not gone, is asked about it at its next hello', async () => {
    w.push.reply = () => new Response(null, { status: 403 })
    w.answers.db = late
    await w.minutes(5)
    expect(pushes(phone)).toBe(4)
    expect(await rows()).toMatchObject([{ gone_at: null }])
    expect((await hello(phone)).body).toEqual({ state: 'renew' })
  })

  it('nobody can move it without the phone’s own key', async () => {
    const stranger = await makePhone()
    expect((await hello(stranger)).body).toEqual({ state: 'off' })
    expect(await rows()).toMatchObject([{ endpoint: phone.endpoint }])
  })

  it('turned off on the phone, it is forgotten', async () => {
    expect((await post('off', { key: phone.key })).status).toBe(200)
    expect(await rows()).toEqual([])
  })
})

describe('收到 on the phone', () => {
  it('stops the second ring', async () => {
    await w.accepted(phone)
    w.answers.db = late
    await w.minutes(3)
    const { notice, seen } = w.rang[0]!.message.watch
    expect(await post('seen', { notice, seen })).toMatchObject({ status: 200, body: { ok: true } })
    await w.minutes(30)
    expect(w.rang).toHaveLength(1)
  })

  it('answers with what came in the notice, or not at all', async () => {
    await w.accepted(phone)
    w.answers.db = late
    await w.minutes(3)
    const { notice, seen } = w.rang[0]!.message.watch
    const other = (await seenToken(w.env, notice + 1))!
    expect((await post('seen', { notice, seen: other })).status).toBe(403)
    expect((await post('seen', { notice: notice + 1, seen: other })).status).toBe(404)
    expect((await post('seen', { notice, seen: seen!.slice(0, 42) })).status).toBe(400)
    expect(await w.env.DB.prepare('SELECT seen_at FROM notices').first('seen_at')).toBeNull()
  })
})

describe('who may speak here', () => {
  it('the portal’s pages, and no other site’s', async () => {
    const body = { key: phone.key, name: 'iPhone', endpoint: phone.endpoint, p256dh: phone.p256dh, auth: phone.auth, ask: true }
    expect((await post('hello', body, 'https://venture-portal-chi.vercel.app')).status).toBe(200)
    for (const origin of ['https://evil.example', 'https://erp.houzsventure.com.evil.example', null]) {
      expect(await post('hello', body, origin)).toMatchObject({ status: 403, cors: null })
    }
  })

  it('in JSON, of a phone’s size, to a push service the watch knows', async () => {
    expect((await post('hello', 'not json')).status).toBe(400)
    expect((await post('hello', { key: phone.key, junk: 'x'.repeat(5000) })).status).toBe(400)
    for (const endpoint of ['https://evil.example/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', w.env.SUPABASE_URL, 'https://notpush.apple.com/x']) {
      expect((await hello(phone, { ask: true, endpoint })).status).toBe(400)
    }
    expect((await hello(phone, { ask: true, key: 'short' })).status).toBe(400)
    expect(await rows()).toEqual([])
  })

  it('a device’s name is one of ours, never the sender’s words', async () => {
    const { join } = (await hello(phone, { ask: true, name: '<img src=x onerror=alert(1)>' })).body as { join: string }
    expect(await unseal(join, w.env, w.now)).toMatchObject({ name: '其他' })
  })

  it('nothing is answered to a GET, or anywhere else under /phone/', async () => {
    const get = await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/hello`, { headers: { origin: PORTAL } }) as Parameters<typeof worker.fetch>[0], w.env)
    expect(get.status).toBe(405)
    expect((await post('list', {})).status).toBe(404)
  })
})
