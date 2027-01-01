import { b64url, fromB64url } from '@/lib/push/webpush'
import { WATCH_MARK, WATCH_PUSH_KEY, WATCH_SCOPE, WATCH_URL } from '@/lib/watch/config'
import { askable, type PushState } from './push-client'

/**
 * This phone and the watch outside Venture (2027-01-01): the outage alerts come from Cloudflare, not from the portal, so the
 * phone signs up with the watch itself — its own service worker (public/watch-sw.js), its own push key, in the same installed app.
 *
 * The phone says hello to the watch directly, and the watch keeps the address: with Venture down nothing here is asked. A phone
 * that asks only WAITS: it is given a link (`join`) to the watch's page, behind Cloudflare Access, that carries the phone itself,
 * sealed; the owner opens it here and takes the phone in (`code`: four digits both screens show). Until then the watch keeps
 * nothing of it. From then on every open of the app says hello again, so an address the push service changed is known.
 *
 * Nothing of the portal waits on any of it: no Server Action, no cookie, nothing in the database, and every failure stays here.
 */
export type WatchState = PushState | 'waiting'
export interface WatchPhone {
  state: WatchState
  /** Waiting: what the watch's page shows beside this phone, and what carries the phone there. */
  code?: string
  join?: string
  reason?: string
}

/** What the phone remembers: the key it made for itself — by it the watch knows the phone, whatever its address — and how it stood. */
interface Mark {
  key: string
  state: 'on' | 'waiting'
  code?: string
  join?: string
  /** When it asked. */
  at: number
}
/** How long what it carries is good for (watch/src/phone.ts › WAITS). */
const WAITS = 30 * 60_000
const UNREACHED = 'The watch could not be reached. Please try again.'
const DEAD = 'Alerts cannot reach this phone. Please try again.'

function mark(): Mark | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(WATCH_MARK) ?? 'null') as Mark | null
    return typeof kept?.key === 'string' ? kept : null
  } catch {
    return null
  }
}

const device = () => /iPhone|iPad|Android|Mac|Windows/.exec(navigator.userAgent)?.[0] ?? ''

/** The outage alerts' own registration, never the portal's: asked for a scope nobody registered, a browser answers with `/`. */
async function registered(): Promise<ServiceWorkerRegistration | null> {
  const reg = await navigator.serviceWorker.getRegistration(WATCH_SCOPE)
  return reg && new URL(reg.scope).pathname === WATCH_SCOPE ? reg : null
}

/** The worker, active: a phone can be signed up only then. */
async function activeWorker(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register('/watch-sw.js', { scope: WATCH_SCOPE })
  // Registered already, a browser hands it back without looking for a newer one; no page lives under its scope to make it look.
  void reg.update().catch(() => undefined)
  const coming = reg.active ? null : reg.installing ?? reg.waiting
  if (coming && coming.state !== 'activated') {
    await new Promise<void>((done, fail) => {
      const timer = setTimeout(() => fail(new Error('The worker did not start.')), 8000)
      coming.addEventListener('statechange', () => {
        if (coming.state !== 'activated') return
        clearTimeout(timer)
        done()
      })
    })
  }
  return reg
}

/** This phone's sign-up with the watch's key — made again when it is gone, or was made with a key the watch no longer has. */
async function signedUp(): Promise<PushSubscription> {
  const reg = await activeWorker()
  const had = await reg.pushManager.getSubscription()
  if (had) {
    // A browser that does not say which key it was keeps its sign-up: made anew at every open, it would be a new address each time.
    const key = had.options?.applicationServerKey
    if (!key || b64url(new Uint8Array(key)) === WATCH_PUSH_KEY) return had
    await had.unsubscribe()
  }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(WATCH_PUSH_KEY) as BufferSource })
}

/** Sent as plain text, so no question goes ahead of it (CORS preflight). */
const tell = (path: 'hello' | 'off', body: object) =>
  fetch(`${WATCH_URL}/phone/${path}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(8000) })

/**
 * `ask`: somebody pressed — a phone the watch does not know may wait to be accepted. Without it, it is told it is off.
 * `renewed`: its address has just been made anew, because the push service had dropped the last one (the browser does not say so).
 */
async function hello(key: string, sub: PushSubscription, ask: boolean, renewed = false): Promise<WatchPhone> {
  const { keys } = sub.toJSON()
  const res = await tell('hello', { key, name: device(), endpoint: sub.endpoint, p256dh: keys?.p256dh, auth: keys?.auth, ask })
  if (!res.ok) throw new Error(`The watch answered ${res.status}`)
  const { state, code, join } = (await res.json()) as { state: 'on' | 'waiting' | 'off' | 'renew'; code?: string; join?: string }
  if (state === 'renew') {
    if (renewed) return { state: 'off', reason: DEAD }
    await sub.unsubscribe()
    return hello(key, await signedUp(), ask, true)
  }
  if (state === 'off') {
    // The watch knows nothing of a phone before the owner has taken it in: that it asked, only the phone remembers.
    const had = mark()
    if (had?.state === 'waiting' && Date.now() - had.at < WAITS) return { state: 'waiting', code: had.code, join: had.join }
    await forget()
    return { state }
  }
  window.localStorage.setItem(WATCH_MARK, JSON.stringify({ key, state, code, join, at: Date.now() } satisfies Mark))
  return { state, code, join }
}

async function forget(): Promise<void> {
  try {
    window.localStorage.removeItem(WATCH_MARK)
    const reg = await registered()
    await (await reg?.pushManager.getSubscription())?.unsubscribe()
    await reg?.unregister()
  } catch {
    // What is left rings nowhere: the watch has forgotten this phone, or will at its next push.
  }
}

let looking: { since: number; phone: Promise<WatchPhone> } | null = null

/**
 * How this phone stands. A phone that was signed up says hello on the way — once, whoever asks meanwhile: two would each renew its
 * address. Not for ever, though: should the browser never answer, the next to ask half a minute later begins again.
 */
export function watchPhone(): Promise<WatchPhone> {
  if (!looking || Date.now() - looking.since > 30_000) {
    const phone = look().finally(() => { if (looking?.phone === phone) looking = null })
    looking = { since: Date.now(), phone }
  }
  return looking.phone
}

async function look(): Promise<WatchPhone> {
  const may = askable()
  if (may !== 'ask') return { state: may }
  const had = mark()
  if (!had || Notification.permission !== 'granted') return { state: 'off' }
  try {
    return await hello(had.key, await signedUp(), false)
  } catch {
    return { state: had.state, code: had.code, join: had.join, reason: UNREACHED }
  }
}

/** Pressed: the phone's own question comes first, inside the tap (push-client.ts › turnPushOn), then the watch is asked. */
export async function turnWatchOn(): Promise<WatchPhone> {
  const may = askable()
  if (may !== 'ask') return { state: may }
  let sub: PushSubscription
  try {
    const answer = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    if (answer !== 'granted') {
      // "Denied" while the phone's own setting is still unset: it did not ask — not a no.
      const unasked = answer === 'denied' && Notification.permission === 'default'
      return unasked ? { state: 'off', reason: 'This phone did not ask. Tap once more.' } : { state: answer === 'denied' ? 'denied' : 'off' }
    }
    sub = await signedUp()
  } catch (e) {
    return { state: 'off', reason: `This phone could not sign up for notifications (${e instanceof Error ? e.name : 'unknown'}).` }
  }
  try {
    return await hello(mark()?.key ?? b64url(crypto.getRandomValues(new Uint8Array(32))), sub, true)
  } catch {
    return { state: 'off', reason: UNREACHED }
  }
}

/** Off for this phone. Should the watch not hear it, its next push finds nobody here and it forgets the phone then. */
export async function turnWatchOff(): Promise<WatchPhone> {
  const had = mark()
  if (had) await tell('off', { key: had.key }).catch(() => undefined)
  await forget()
  return { state: 'off' }
}
