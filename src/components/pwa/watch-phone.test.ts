import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { b64url, fromB64url } from '@/lib/push/webpush'

// This phone and the watch outside Venture (2027-01-01). The outage alerts have a service worker and a push key of their own in
// the same app, so what must never happen is that turning them on or off touches the portal's.

const KEY = b64url(new Uint8Array(65).fill(4))
const OLD_KEY = b64url(new Uint8Array(65).fill(5))
vi.mock('@/lib/watch/config', async (actual) => ({
  ...(await actual<typeof import('@/lib/watch/config')>()),
  WATCH_URL: 'https://watch.example',
  WATCH_PUSH_KEY: b64url(new Uint8Array(65).fill(4)),
  WATCH_IS_SET: true,
}))
import { turnWatchOff, turnWatchOn, watchPhone } from './watch-phone'

const ORIGIN = 'https://erp.example'
const MARK = 'vp-watch-phone'
const kept = () => JSON.parse(window.localStorage.getItem(MARK) ?? 'null') as { key: string; state: string; code?: string; join?: string; at: number } | null

function makeReg(scope: string, subscribedWith?: string) {
  let n = 0
  const make = (key: string) => {
    const endpoint = `https://fcm.googleapis.com/fcm/send${scope}${++n}`
    return {
      endpoint,
      options: { applicationServerKey: fromB64url(key).buffer },
      toJSON: () => ({ endpoint, keys: { p256dh: 'BPa1', auth: 'xyz2' } }),
      unsubscribe: vi.fn(async () => { current = null; return true }),
    }
  }
  let current: ReturnType<typeof make> | null = subscribedWith ? make(subscribedWith) : null
  return {
    scope: ORIGIN + scope,
    active: { state: 'activated' },
    update: vi.fn(async () => undefined),
    unregister: vi.fn(async () => true),
    pushManager: {
      getSubscription: vi.fn(async () => current),
      subscribe: vi.fn(async (o: { applicationServerKey: Uint8Array }) => (current = make(b64url(o.applicationServerKey)))),
    },
  }
}

/** The phone's browser: the portal's worker at `/` is there, the alerts' once it is registered. */
function phone(opts: { permission?: NotificationPermission; answer?: NotificationPermission; alerts?: string } = {}) {
  const portal = makeReg('/', OLD_KEY)
  let alerts = opts.alerts ? makeReg('/outage-alerts/', opts.alerts) : null
  const serviceWorker = {
    register: vi.fn(async (_url: string, _o: { scope: string }) => (alerts ??= makeReg('/outage-alerts/'))),
    // As a browser does: the registration whose scope holds this address — the portal's, where there is no other.
    getRegistration: vi.fn(async (at: string) => (alerts && at.startsWith('/outage-alerts/') ? alerts : portal)),
  }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker })
  vi.stubGlobal('PushManager', function PushManager() {})
  const N = { permission: opts.permission ?? 'default', requestPermission: vi.fn(async () => (N.permission = opts.answer ?? 'granted')) }
  vi.stubGlobal('Notification', N)
  return { portal, N, serviceWorker, alerts: () => alerts }
}

const watch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const said = (i = 0) => JSON.parse(String(watch.mock.calls[i][1].body)) as Record<string, unknown>

beforeEach(() => {
  watch.mockReset()
  vi.stubGlobal('fetch', watch)
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  window.localStorage.clear()
})

describe('turning the outage alerts on', () => {
  it('signs the phone up with the watch’s key, says hello to the watch alone, and waits with its code', async () => {
    const p = phone()
    watch.mockResolvedValue(Response.json({ state: 'waiting', code: '4821', join: 'sealed' }))
    expect(await turnWatchOn()).toEqual({ state: 'waiting', code: '4821', join: 'sealed' })
    expect(p.serviceWorker.register).toHaveBeenCalledWith('/watch-sw.js', { scope: '/outage-alerts/' })
    expect(watch.mock.calls.map((c) => c[0])).toEqual(['https://watch.example/phone/hello'])
    expect(said()).toMatchObject({ ask: true, p256dh: 'BPa1', auth: 'xyz2', endpoint: 'https://fcm.googleapis.com/fcm/send/outage-alerts/1' })
    expect(said().key).toMatch(/^[\w-]{43}$/)
    expect(kept()).toEqual({ key: said().key, state: 'waiting', code: '4821', join: 'sealed', at: expect.any(Number) as number })
    // The portal's own sign-up is as it was.
    expect(p.portal.pushManager.subscribe).not.toHaveBeenCalled()
    expect((await p.portal.pushManager.getSubscription())?.unsubscribe).not.toHaveBeenCalled()
  })

  it('asks the phone inside the tap, before anything is awaited', async () => {
    const { N } = phone()
    watch.mockResolvedValue(Response.json({ state: 'waiting' }))
    const done = turnWatchOn()
    expect(N.requestPermission).toHaveBeenCalledTimes(1)
    await done
  })

  it('a no is a no; a phone that did not ask may be tapped again', async () => {
    const p = phone({ answer: 'denied' })
    expect(await turnWatchOn()).toEqual({ state: 'denied' })
    expect(p.serviceWorker.register).not.toHaveBeenCalled()
    const q = phone()
    q.N.requestPermission.mockImplementation(async () => 'denied')
    expect(await turnWatchOn()).toEqual({ state: 'off', reason: 'This phone did not ask. Tap once more.' })
    expect(watch).not.toHaveBeenCalled()
  })

  it('a watch that cannot be reached is said, and nothing is remembered', async () => {
    phone()
    for (const answer of [() => Promise.reject(new TypeError('Failed to fetch')), () => Promise.resolve(new Response('', { status: 429 }))]) {
      watch.mockImplementation(answer)
      expect(await turnWatchOn()).toEqual({ state: 'off', reason: 'The watch could not be reached. Please try again.' })
      expect(kept()).toBeNull()
    }
  })
})

describe('the app opens', () => {
  const mark = (state = 'on', more: object = {}) => window.localStorage.setItem(MARK, JSON.stringify({ key: 'k'.repeat(43), state, at: 0, ...more }))

  it('a phone that never asked says nothing to anybody', async () => {
    phone({ permission: 'granted' })
    expect(await watchPhone()).toEqual({ state: 'off' })
    expect(watch).not.toHaveBeenCalled()
  })

  it('says hello with the same key and whatever address it has now — without asking', async () => {
    phone({ permission: 'granted', alerts: KEY })
    mark('waiting')
    watch.mockResolvedValue(Response.json({ state: 'on' }))
    expect(await watchPhone()).toMatchObject({ state: 'on' })
    expect(said()).toMatchObject({ key: 'k'.repeat(43), ask: false })
    expect(kept()).toMatchObject({ state: 'on' })
  })

  it('a lost sign-up is made again, and one made with the watch’s old key is made with the new', async () => {
    mark()
    watch.mockImplementation(async () => Response.json({ state: 'on' }))
    const lost = phone({ permission: 'granted' })
    await watchPhone()
    expect(lost.alerts()!.pushManager.subscribe).toHaveBeenCalledTimes(1)

    const stale = phone({ permission: 'granted', alerts: OLD_KEY })
    const old = await stale.alerts()!.pushManager.getSubscription()
    await watchPhone()
    expect(old!.unsubscribe).toHaveBeenCalled()
    expect(stale.alerts()!.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: fromB64url(KEY) })
  })

  it('a browser that does not say which key a sign-up was made with keeps it', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    const sub = (await p.alerts()!.pushManager.getSubscription())!
    Object.assign(sub, { options: { applicationServerKey: null } })
    watch.mockResolvedValue(Response.json({ state: 'on' }))
    await watchPhone()
    expect(sub.unsubscribe).not.toHaveBeenCalled()
    expect(said()).toMatchObject({ endpoint: sub.endpoint })
  })

  // The phone cannot tell that its push service has dropped it: every open said "on", and no alarm came (2027-01-01).
  it('an address the push service has dropped is made anew, and the watch is told at once', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    const dead = (await p.alerts()!.pushManager.getSubscription())!
    watch.mockImplementation(async (_url, init) => Response.json({ state: String(init.body).includes(dead.endpoint) ? 'renew' : 'on' }))
    expect(await watchPhone()).toMatchObject({ state: 'on' })
    expect(dead.unsubscribe).toHaveBeenCalled()
    expect(watch).toHaveBeenCalledTimes(2)
    expect(said(1)).toMatchObject({ key: 'k'.repeat(43), ask: false })
    expect(said(1).endpoint).not.toBe(dead.endpoint)
  })

  it('asked twice at once — by the app as it opens, and by its row — it says hello once', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    const dead = (await p.alerts()!.pushManager.getSubscription())!
    watch.mockImplementation(async (_url, init) => Response.json({ state: String(init.body).includes(dead.endpoint) ? 'renew' : 'on' }))
    expect(await Promise.all([watchPhone(), watchPhone()])).toMatchObject([{ state: 'on' }, { state: 'on' }])
    expect(watch).toHaveBeenCalledTimes(2)
    expect(await watchPhone()).toMatchObject({ state: 'on' })
    expect(watch).toHaveBeenCalledTimes(3)
  })

  it('a browser that never answers keeps nobody waiting for good', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    watch.mockResolvedValue(Response.json({ state: 'on' }))
    p.alerts()!.pushManager.getSubscription.mockImplementationOnce(() => new Promise<never>(() => undefined))
    const began = Date.now()
    void watchPhone()
    vi.spyOn(Date, 'now').mockReturnValue(began + 31_000)
    expect(await watchPhone()).toMatchObject({ state: 'on' })
    vi.mocked(Date.now).mockRestore()
  })

  it('made anew and still dropped, it says so and does not go on for ever', async () => {
    phone({ permission: 'granted', alerts: KEY })
    mark()
    watch.mockImplementation(async () => Response.json({ state: 'renew' }))
    expect(await watchPhone()).toEqual({ state: 'off', reason: 'Alerts cannot reach this phone. Please try again.' })
    expect(watch).toHaveBeenCalledTimes(2)
    // It is still one of the watch's phones: the next open tries again.
    expect(kept()).toMatchObject({ state: 'on' })
  })

  it('looks for a newer worker each time, and waits for none', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    watch.mockResolvedValue(Response.json({ state: 'on' }))
    p.alerts()!.update.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await watchPhone()).toMatchObject({ state: 'on' })
    expect(p.alerts()!.update).toHaveBeenCalledTimes(1)
  })

  it('a watch that is down changes nothing: the phone stays as it was', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    watch.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await watchPhone()).toMatchObject({ state: 'on', reason: expect.stringContaining('could not be reached') as string })
    expect(kept()).toMatchObject({ state: 'on' })
    expect(p.alerts()!.unregister).not.toHaveBeenCalled()
  })

  // The watch keeps nothing of a phone that only asks, so it answers "off" to one that waits.
  it('waits half an hour for the owner, by its own memory; then it lets go', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    watch.mockImplementation(async () => Response.json({ state: 'off' }))
    mark('waiting', { code: '4821', join: 'sealed', at: Date.now() - 29 * 60_000 })
    expect(await watchPhone()).toEqual({ state: 'waiting', code: '4821', join: 'sealed' })
    expect(p.alerts()!.unregister).not.toHaveBeenCalled()
    mark('waiting', { code: '4821', join: 'sealed', at: Date.now() - 31 * 60_000 })
    expect(await watchPhone()).toEqual({ state: 'off' })
    expect(kept()).toBeNull()
  })

  it('taken off on the watch’s page, it lets go', async () => {
    const p = phone({ permission: 'granted', alerts: KEY })
    mark()
    watch.mockResolvedValue(Response.json({ state: 'off' }))
    expect(await watchPhone()).toEqual({ state: 'off' })
    expect(kept()).toBeNull()
    expect(p.alerts()!.unregister).toHaveBeenCalled()
  })
})

describe('turning them off', () => {
  it('tells the watch and lets go of its own sign-up — even when the watch does not hear', async () => {
    for (const answer of [() => Promise.resolve(Response.json({ state: 'off' })), () => Promise.reject(new TypeError('Failed to fetch'))]) {
      const p = phone({ permission: 'granted', alerts: KEY })
      const sub = await p.alerts()!.pushManager.getSubscription()
      window.localStorage.setItem(MARK, JSON.stringify({ key: 'k'.repeat(43), state: 'on' }))
      watch.mockImplementation(answer)
      expect(await turnWatchOff()).toEqual({ state: 'off' })
      expect(watch.mock.lastCall![0]).toBe('https://watch.example/phone/off')
      expect(sub!.unsubscribe).toHaveBeenCalled()
      expect(p.alerts()!.unregister).toHaveBeenCalled()
      expect(kept()).toBeNull()
    }
  })

  // `getRegistration('/outage-alerts/')` answers with the portal's own worker where the alerts' is not there.
  it('never lets go of the portal’s own notifications', async () => {
    const p = phone({ permission: 'granted' })
    const own = await p.portal.pushManager.getSubscription()
    window.localStorage.setItem(MARK, JSON.stringify({ key: 'k'.repeat(43), state: 'on' }))
    watch.mockResolvedValue(Response.json({ state: 'off' }))
    await turnWatchOff()
    expect(own!.unsubscribe).not.toHaveBeenCalled()
    expect(p.portal.unregister).not.toHaveBeenCalled()
  })
})
