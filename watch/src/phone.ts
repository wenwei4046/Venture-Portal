import type { Env } from './env'
import { seenToken } from './push'
import { WAITS, type NoticeRow, type PhoneRow } from './store'

/**
 * What the phone itself says, from the portal's app: /phone/hello, /phone/off and /phone/seen. It carries no Access cookie, so
 * these three stand outside Access — and none of them gives anything away or makes the watch ring anybody new: a phone that
 * says hello only WAITS, until the owner accepts it on /status.
 */

/** The kinds of device a phone may call itself. Anything else is 其他: the page shows no words a stranger wrote. */
const DEVICES = ['iPhone', 'iPad', 'Android', 'Mac', 'Windows']
/** Phones asking at once. Only an owner's ever do; a stranger's pile stops here. */
const ASKING = 5
const BODY = 4_096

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

type Said = Record<string, unknown>

/**
 * Hello: a phone the watch knows is taken with the address it has now — a push service gives a new one when it likes, and the
 * phone says so the next time the app opens. One it does not know waits if somebody pressed (`ask`), else is told it is off.
 */
async function hello(said: Said, env: Env, at: number): Promise<[number, object]> {
  const { key, endpoint, p256dh, auth, name, ask } = said
  if (typeof key !== 'string' || !KEY.test(key) || !isPushAddress(endpoint)
    || typeof p256dh !== 'string' || !PUSH_KEYS.p256dh.test(p256dh) || typeof auth !== 'string' || !PUSH_KEYS.auth.test(auth)) {
    return [400, { error: 'not a phone' }]
  }
  const db = env.DB
  const hash = await sha256(key)
  const code = codeOf(hash)
  const device = DEVICES.find((d) => d === name) ?? '其他'
  const known = await db.prepare('SELECT * FROM phones WHERE key_hash = ?').bind(hash).first<PhoneRow>()
  const asking = known !== null && known.accepted_at === null
  if (known && !(asking && known.asked_at < at - WAITS && !ask)) {
    await db.prepare('UPDATE phones SET endpoint = ?, p256dh = ?, auth = ?, name = ?, heard_at = ?, asked_at = ?, gone_at = NULL WHERE id = ?')
      .bind(endpoint, p256dh, auth, device, at, asking && ask ? at : known.asked_at, known.id).run()
    return [200, asking ? { state: 'waiting', code } : { state: 'on' }]
  }
  if (!ask) return [200, { state: 'off' }]
  const waiting = await db.prepare('SELECT count(*) AS n FROM phones WHERE accepted_at IS NULL AND asked_at >= ?').bind(at - WAITS).first<number>('n')
  if ((waiting ?? 0) >= ASKING) return [429, { error: 'too many are asking' }]
  await db.prepare('INSERT INTO phones (name, key_hash, endpoint, p256dh, auth, asked_at, heard_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(device, hash, endpoint, p256dh, auth, at, at).run()
  return [200, { state: 'waiting', code }]
}

/** Notifications were turned off on the phone: forget it. */
async function off(said: Said, env: Env): Promise<[number, object]> {
  if (typeof said.key !== 'string' || !KEY.test(said.key)) return [400, { error: 'not a phone' }]
  await env.DB.prepare('DELETE FROM phones WHERE key_hash = ?').bind(await sha256(said.key)).run()
  return [200, { state: 'off' }]
}

/** 收到, pressed on the phone. What it answers with came inside the encrypted notice; the problem is not rung about again. */
async function seen(said: Said, env: Env, at: number): Promise<[number, object]> {
  const { notice, seen: token } = said
  if (typeof notice !== 'number' || !Number.isSafeInteger(notice) || typeof token !== 'string' || !KEY.test(token)) return [400, { error: 'not a notice' }]
  const right = await seenToken(env, notice)
  if (!right || !same(token, right)) return [403, { error: 'not this notice' }]
  const row = await env.DB.prepare('SELECT * FROM notices WHERE id = ?').bind(notice).first<NoticeRow>()
  if (!row) return [404, { error: 'no such notice' }]
  await env.DB.batch([
    env.DB.prepare('UPDATE notices SET seen_at = coalesce(seen_at, ?) WHERE id = ?').bind(at, notice),
    env.DB.prepare('UPDATE incidents SET seen_at = coalesce(seen_at, ?) WHERE id = ?').bind(at, row.incident_id),
  ])
  return [200, { ok: true }]
}

export async function phone(request: Request, env: Env, at: number): Promise<Response> {
  const origin = request.headers.get('origin') ?? ''
  // Only the portal's own pages speak here. (A program can claim to be one; it gains a place in the queue, no more.)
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
