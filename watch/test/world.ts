import { env } from 'cloudflare:workers'
import { expect } from 'vitest'
import { b64url } from '../../src/lib/push/webpush'
import type { Env } from '../src/env'
import { minute } from '../src/minute'
import type { Place } from '../src/places'
import { sha256 } from '../src/phone'
import type { WatchMessage } from '../src/push'
import { markSeen } from '../src/store'

/** 1 Jan 2027, 10:43 in the office. */
export const T0 = Date.UTC(2027, 0, 1, 2, 43)
export const MIN = 60_000

const enc = new TextEncoder()
const xy = (p: Uint8Array) => ({ x: b64url(p.subarray(1, 33)), y: b64url(p.subarray(33, 65)) })

/** A push identity made for this run — no key is ever written into a test. */
async function pushKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey
  return { WATCH_VAPID_PUBLIC_KEY: b64url(new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)), WATCH_VAPID_PRIVATE_KEY: jwk.d! }
}

/** A phone: its own keys, and what it reads out of an encrypted push (RFC 8291, the device's side). */
export async function makePhone(name = 'iPhone', host = 'web.push.apple.com') {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const pub = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const hk = async (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, n: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8))
  return {
    name,
    key: b64url(crypto.getRandomValues(new Uint8Array(32))),
    endpoint: `https://${host}/${crypto.randomUUID()}`,
    p256dh: b64url(pub),
    auth: b64url(auth),
    async open(body: Uint8Array): Promise<WatchMessage> {
      const salt = body.subarray(0, 16)
      const from = body.subarray(21, 21 + body[20]!)
      const theirs = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...xy(from), ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs } as Parameters<SubtleCrypto['deriveBits']>[0], pair.privateKey, 256))
      const ikm = await hk(shared, auth, new Uint8Array([...enc.encode('WebPush: info\0'), ...pub, ...from]), 32)
      const cek = await hk(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16)
      const iv = await hk(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12)
      const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
      const record = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body.subarray(21 + from.length)))
      return JSON.parse(new TextDecoder().decode(record.subarray(0, record.lastIndexOf(2)))) as WatchMessage
    },
  }
}
export type Phone = Awaited<ReturnType<typeof makePhone>>

export type Reply = () => Response | Promise<Response>
export const late: Reply = () => Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
export const lost: Reply = () => Promise.reject(new TypeError('Network connection lost.'))
export const says = (status: number, body = '', headers: Record<string, string> = {}): Reply => () => new Response(body || null, { status, headers })
export const WELL: Readonly<Record<Place, Reply>> = {
  web: () => Response.json({ ok: true, build: 'dpl_old', at: '2027-01-01T02:43:00.000Z' }),
  auth: () => Response.json({ version: 'v2.201.0', name: 'GoTrue', description: 'GoTrue is a user registration and authentication API' }),
  db: () => Response.json('2027-01-01T02:43:00.123456+00:00'),
}

/** Venture, the push services and the phones, as the watch meets them. */
export async function makeWorld() {
  const e: Env = { ...env, ...(await pushKeys()) }
  const answers: Record<Place, Reply> & { load: Reply } = { ...WELL, load: () => Response.json({ used: 35, most: 90, busy: 1, api: 31, slow_ms: 12, stuck: 0 }) }
  const calls: { url: URL; init: RequestInit }[] = []
  const phones: Phone[] = []
  const rang: { phone: string; message: WatchMessage; at: number }[] = []
  const push = { reply: (_: Phone): Response => new Response(null, { status: 201 }) }
  let now = T0

  const fetcher = (async (input: RequestInfo, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    calls.push({ url, init })
    if (url.origin === e.PORTAL_URL) return answers.web()
    if (url.origin === e.SUPABASE_URL) return url.pathname.startsWith('/auth/') ? answers.auth() : url.pathname.endsWith('/health_load') ? answers.load() : answers.db()
    const phone = phones.find((p) => p.endpoint === url.href)
    if (!phone) throw new Error(`The watch called ${url.host}, which nobody here answers for`)
    const res = push.reply(phone)
    if (res.ok) rang.push({ phone: phone.name, message: await phone.open(init.body as Uint8Array), at: now })
    return res
  }) as typeof fetch

  return {
    env: e,
    answers,
    calls,
    phones,
    /** Everything that reached a phone, opened. */
    rang,
    push,
    fetcher,
    get now() {
      return now
    },
    /** A phone the owner has already accepted. */
    async accepted(phone: Phone) {
      phones.push(phone)
      await e.DB.prepare('INSERT INTO phones (name, key_hash, endpoint, p256dh, auth, joined_at, heard_at, proved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(phone.name, await sha256(phone.key), phone.endpoint, phone.p256dh, phone.auth, T0, T0, T0).run()
      return phone
    },
    /** One minute of the cron — handed over when it is due, or at another time by the clock. */
    work: (at: number, clock = at, over: Partial<Env> = {}) => minute({ ...e, ...over }, at, fetcher, clock),
    /** So many more minutes of it. */
    async minutes(n: number) {
      for (let i = 0; i < n; i++) {
        await minute(e, now, fetcher, now)
        now += MIN
      }
    },
    /** What the phones were told, newest last. */
    titles: () => rang.map((r) => r.message.title),
    /** 收到, on the last notice a phone was told of — or on the nth. */
    press: (n = -1) => markSeen(e.DB, rang.at(n)!.message.watch.notice, now),
  }
}
export type World = Awaited<ReturnType<typeof makeWorld>>

/** Every cell of every table, as one text: what the watch has kept. */
export async function everythingKept(db: D1Database): Promise<string> {
  const { results } = await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`).all<{ name: string }>()
  expect(results.length).toBeGreaterThan(5)
  const rows = await Promise.all(results.map(({ name }) => db.prepare(`SELECT * FROM "${name}"`).all()))
  return JSON.stringify(rows.map((r) => r.results))
}
