import { beforeEach, describe, expect, it, vi } from 'vitest'
import worker from '../src/index'
import { minute } from '../src/minute'
import { codeOf, sha256 } from '../src/phone'
import { seenToken } from '../src/push'
import { late, makePhone, makeWorld, MIN, T0, type Phone, type World } from './world'

let w: World
let phone: Phone
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.spyOn(Date, 'now').mockImplementation(() => w.now)
  w = await makeWorld()
  phone = await makePhone()
})

const PORTAL = 'https://erp.houzsventure.com'
const post = async (path: string, body: unknown, origin: string | null = PORTAL) => {
  const res = await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/${path}`, {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: origin ? { origin } : {},
  }) as Parameters<typeof worker.fetch>[0], w.env)
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : null, cors: res.headers.get('access-control-allow-origin') }
}
const hello = (p: Phone, more: object = {}) => post('hello', { key: p.key, name: p.name, endpoint: p.endpoint, p256dh: p.p256dh, auth: p.auth, ...more })
const rows = async () => (await w.env.DB.prepare('SELECT name, endpoint, accepted_at, gone_at FROM phones ORDER BY id').all()).results
const accept = () => w.env.DB.prepare('UPDATE phones SET accepted_at = ?').bind(w.now).run()

describe('a phone asks', () => {
  it('and waits, with the code both screens show — it is sent nothing yet', async () => {
    expect(await hello(phone, { ask: true })).toMatchObject({ status: 200, body: { state: 'waiting', code: codeOf(await sha256(phone.key)) }, cors: PORTAL })
    expect(await rows()).toEqual([{ name: 'iPhone', endpoint: phone.endpoint, accepted_at: null, gone_at: null }])
    w.phones.push(phone)
    w.answers.db = late
    await w.minutes(3)
    expect(w.rang).toEqual([])
  })

  it('is on once the owner accepted it, and rings', async () => {
    await hello(phone, { ask: true })
    await accept()
    expect((await hello(phone)).body).toEqual({ state: 'on' })
    w.phones.push(phone)
    w.answers.db = late
    await w.minutes(2)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('only opening the app asks for nothing: a phone taken off stays off', async () => {
    expect((await hello(phone)).body).toEqual({ state: 'off' })
    expect(await rows()).toEqual([])
  })

  it('not accepted within half an hour, it asks again', async () => {
    await hello(phone, { ask: true })
    await w.env.DB.prepare('UPDATE phones SET asked_at = ?').bind(T0 - 31 * MIN).run()
    expect((await hello(phone)).body).toEqual({ state: 'off' })
    expect((await hello(phone, { ask: true })).body).toMatchObject({ state: 'waiting' })
    expect(await rows()).toHaveLength(1)
  })

  it('a crowd of strangers does not keep the owner’s out: the five newest wait', async () => {
    for (let i = 0; i < 9; i++) expect((await hello(await makePhone('Android'), { ask: true })).status).toBe(200)
    expect((await hello(phone, { ask: true })).body).toMatchObject({ state: 'waiting' })
    expect((await rows()).map((p) => p.name)).toEqual(['Android', 'Android', 'Android', 'Android', 'iPhone'])
    // Nor do they push out one that was accepted.
    await accept()
    for (let i = 0; i < 9; i++) await hello(await makePhone(), { ask: true })
    expect((await hello(phone)).body).toEqual({ state: 'on' })
  })
})

describe('the phone’s push address changes', () => {
  it('the same phone, a new address: taken at once, no second asking — and the next alarm goes there', async () => {
    await hello(phone, { ask: true })
    await accept()
    const renewed = { ...(await makePhone()), key: phone.key }
    expect((await hello(renewed)).body).toEqual({ state: 'on' })
    expect(await rows()).toMatchObject([{ endpoint: renewed.endpoint }])
    w.phones.push(renewed)
    w.answers.db = late
    await w.minutes(2)
    expect(w.rang).toHaveLength(1)
  })

  // Until 2027-01-01 the same dead address was taken back at each open: both screens said "on", and no outage ever rang.
  it('a dead address is not taken back: the phone is told to make a new one — and is rung with it, hours into the outage', async () => {
    await hello(phone, { ask: true })
    await accept()
    w.phones.push(phone)
    w.push.reply = (p) => new Response(null, { status: p === phone ? 410 : 201 })
    w.answers.db = late
    await w.minutes(3)
    expect(await rows()).toMatchObject([{ gone_at: T0 + MIN }])
    for (const ask of [false, true]) expect((await hello(phone, { ask })).body).toEqual({ state: 'renew' })
    expect(await rows()).toMatchObject([{ gone_at: T0 + MIN }])
    await w.minutes(180)
    expect(w.rang).toEqual([])

    const renewed = { ...(await makePhone()), key: phone.key }
    w.phones.push(renewed)
    expect((await hello(renewed)).body).toEqual({ state: 'on' })
    expect(await rows()).toMatchObject([{ endpoint: renewed.endpoint, gone_at: null }])
    await w.minutes(1)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('a new address that arrives while the old one is being refused stays good', async () => {
    await hello(phone, { ask: true })
    await accept()
    const renewed = { ...(await makePhone()), key: phone.key }
    w.phones.push(renewed)
    w.answers.db = late
    await minute(w.env, T0, w.fetcher)
    const refusedLate = (async (input: RequestInfo, init?: RequestInit) => {
      if (String(input) !== phone.endpoint) return w.fetcher(input, init)
      await hello(renewed)
      return new Response(null, { status: 410 })
    }) as typeof fetch
    await minute(w.env, T0 + MIN, refusedLate)
    expect(await rows()).toMatchObject([{ endpoint: renewed.endpoint, gone_at: null }])
    await minute(w.env, T0 + 2 * MIN, w.fetcher)
    expect(w.titles()).toEqual(['Venture 资料库停了'])
  })

  it('nobody can move it without the phone’s own key', async () => {
    await hello(phone, { ask: true })
    await accept()
    const stranger = await makePhone()
    expect((await hello(stranger)).body).toEqual({ state: 'off' })
    expect(await rows()).toMatchObject([{ endpoint: phone.endpoint }])
  })

  it('turned off on the phone, it is forgotten', async () => {
    await hello(phone, { ask: true })
    await accept()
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
    await hello(phone, { ask: true, name: '<img src=x onerror=alert(1)>' })
    expect(await rows()).toMatchObject([{ name: '其他' }])
  })

  it('nothing is answered to a GET, or anywhere else under /phone/', async () => {
    const get = await worker.fetch(new Request(`${w.env.WATCH_URL}/phone/hello`, { headers: { origin: PORTAL } }) as Parameters<typeof worker.fetch>[0], w.env)
    expect(get.status).toBe(405)
    expect((await post('list', {})).status).toBe(404)
  })
})
