import { b64url, fromB64url } from '../../src/lib/push/webpush'
import type { Env } from './env'
import { secretFor, seenToken, works } from './push'
import { markSeen, type PhoneRow } from './store'

/**
 * What the phone itself says, from the portal's app: /phone/hello, /phone/off and /phone/seen. It carries no Access cookie, so
 * these three stand outside Access — and none of them gives anything away, makes the watch ring anybody new, or has it write a
 * word for anybody it does not know.
 */

/** The kinds of device a phone may call itself. Anything else is 其他: the page shows no words a stranger wrote. */
const DEVICES = ['iPhone', 'iPad', 'Android', 'Mac', 'Windows']
const BODY = 4_096
/** An address nothing was sent to for this long is tried, or the first to find it dead would be an alarm. */
const TRIED = 7 * 24 * 3_600_000

const KEY = /^[\w-]{43}$/
const PUSH_KEYS = { p256dh: /^[\w-]{80,100}$/, auth: /^[\w-]{16,30}$/ }

/** Google's and Apple's push services — every phone the portal knows is with one of them. The watch calls nobody else's. */
function isPushAddress(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 1000) return false
  try {
    const url = new URL(v)
    return url.protocol === 'https:' && !url.port && (url.host === 'fcm.googleapis.com' || url.host.endsWith('.push.apple.com'))
  } catch {
    return false
  }
}

export async function sha256(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Four digits both screens show, so the owner accepts the phone in their hand and no other. */
export const codeOf = (keyHash: string) => String(parseInt(keyHash.slice(0, 8), 16) % 10_000).padStart(4, '0')

const same = (a: string, b: string) => {
  let differ = a.length ^ b.length
  for (let i = 0; i < a.length; i++) differ |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1))
  return differ === 0
}

/**
 * A phone that asks, as 是我的 on /status takes it in. The phone carries it there itself, sealed, in the link it opens: until the
 * owner presses, the watch keeps nothing of it — so strangers have no queue to fill, and no row to make it write.
 */
export interface Asking {
  name: string
  key: string
  endpoint: string
  p256dh: string
  auth: string
  at: number
}
/** How long its link is good for. components/pwa/watch-phone.ts waits as long. */
const WAITS = 30 * 60_000
const IV = 12

async function sealer(env: Env): Promise<CryptoKey | null> {
  const secret = await secretFor(env, 'join')
  return secret && crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function seal(asking: Asking, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(asking))))
  return b64url(new Uint8Array([...iv, ...sealed]))
}

/** Null: not sealed here, changed on the way, or too old. */
export async function unseal(join: string, env: Env, at: number): Promise<Asking | null> {
  const key = await sealer(env)
  if (!key) return null
  try {
    const bytes = fromB64url(join)
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV) }, key, bytes.subarray(IV))
    const asking = JSON.parse(new TextDecoder().decode(text)) as Asking
    return asking.at > at - WAITS ? asking : null
  } catch {
    return null
  }
}

type Said = Record<string, unknown>

/**
 * Hello: a phone the watch knows is taken with the address it has now — a push service gives a new one when it likes, and the
 * phone says so the next time the app opens. One whose push service takes nothing for its address any more is told to make a new
 * one (`renew`): the phone cannot tell by itself, and would call itself on for ever. One the watch does not know is off — or,
 * if somebody pressed (`ask`), is given the link to where the owner takes it in.
 */
async function hello(said: Said, env: Env, at: number): Promise<[number, object]> {
  const { key, endpoint, p256dh, auth, name, ask } = said
  if (typeof key !== 'string' || !KEY.test(key) || !isPushAddress(endpoint)
    || typeof p256dh !== 'string' || !PUSH_KEYS.p256dh.test(p256dh) || typeof auth !== 'string' || !PUSH_KEYS.auth.test(auth)) {
    return [400, { error: 'not a phone' }]
  }
  const hash = await sha256(key)
  const device = DEVICES.find((d) => d === name) ?? '其他'
  const known = await env.DB.prepare('SELECT * FROM phones WHERE key_hash = ?').bind(hash).first<PhoneRow>()
  if (!known) {
    if (!ask) return [200, { state: 'off' }]
    const sealing = await sealer(env)
    if (!sealing) return [503, { error: 'not set up' }]
    return [200, { state: 'waiting', code: codeOf(hash), join: await seal({ name: device, key: hash, endpoint, p256dh, auth, at }, sealing) }]
  }
  const moved = known.endpoint !== endpoint
  if (known.gone_at !== null && !moved) return [200, { state: 'renew' }]
  const phone: PhoneRow = { ...known, name: device, endpoint, p256dh, auth, heard_at: at, proved_at: moved ? null : known.proved_at, gone_at: null }
  await env.DB.prepare('UPDATE phones SET name = ?, endpoint = ?, p256dh = ?, auth = ?, heard_at = ?, proved_at = ?, gone_at = NULL WHERE id = ?')
    .bind(device, endpoint, p256dh, auth, at, phone.proved_at, known.id).run()
  const tried = phone.proved_at !== null && phone.proved_at > at - TRIED
  return [200, { state: tried || (await works(env, phone, at)) ? 'on' : 'renew' }]
}

/** Notifications were turned off on the phone: forget it. */
async function off(said: Said, env: Env): Promise<[number, object]> {
  if (typeof said.key !== 'string' || !KEY.test(said.key)) return [400, { error: 'not a phone' }]
  await env.DB.prepare('DELETE FROM phones WHERE key_hash = ?').bind(await sha256(said.key)).run()
  return [200, { state: 'off' }]
}

/** 收到, pressed on the phone. What it answers with came inside the encrypted notice; what that one said is not rung about again. */
async function seen(said: Said, env: Env, at: number): Promise<[number, object]> {
  const { notice, seen: token } = said
  if (typeof notice !== 'number' || !Number.isSafeInteger(notice) || typeof token !== 'string' || !KEY.test(token)) return [400, { error: 'not a notice' }]
  const right = await seenToken(env, notice)
  if (!right || !same(token, right)) return [403, { error: 'not this notice' }]
  const { meta } = await markSeen(env.DB, notice, at)
  return meta.changes ? [200, { ok: true }] : [404, { error: 'no such notice' }]
}

export async function phone(request: Request, env: Env, at: number): Promise<Response> {
  const origin = request.headers.get('origin') ?? ''
  // Only the portal's own pages speak here. (A program can claim to be one; it gets its own words back, sealed, and no more.)
  if (!env.PORTAL_ORIGINS.split(',').includes(origin)) return new Response(null, { status: 403 })
  const headers = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } })
  const text = Number(request.headers.get('content-length') ?? 0) > BODY ? '' : await request.text()
  let said: unknown
  try {
    said = text.length > BODY ? null : JSON.parse(text)
  } catch {
    said = null
  }
  if (!said || typeof said !== 'object') return Response.json({ error: 'not JSON' }, { status: 400, headers })
  const path = new URL(request.url).pathname
  const [status, body] =
    path === '/phone/hello' ? await hello(said as Said, env, at)
      : path === '/phone/off' ? await off(said as Said, env)
        : path === '/phone/seen' ? await seen(said as Said, env, at)
          : [404, { error: 'nothing here' }]
  return Response.json(body, { status: status as number, headers })
}
