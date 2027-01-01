import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

// The outage alerts' own worker (public/watch-sw.js, 2027-01-01), run in a sandbox with a fake `self`, as
// service-worker.test.ts runs sw.js. What must hold: a push always shows something, whatever it carries — an iPhone takes the
// whole app's notifications away for silent ones, the portal's too — and all of it works with Venture down.

const ROOT = resolve(__dirname, '../../..')
const SW = readFileSync(resolve(ROOT, 'public/watch-sw.js'), 'utf8')
const ORIGIN = 'https://erp.houzsventure.com'
const HOME = 'https://watch.houzsventure.com'
const MESSAGE = {
  title: 'Venture 资料库停了',
  body: '10:43 开始。可能是整台 Supabase 机器停了。',
  url: '/outage-alerts/?n=7',
  tag: 'watch-30000043',
  id: '7',
  watch: { home: HOME, notice: 7, made: 1767235440000, seen: 'a-token' },
}

type Event = Record<string, unknown>
type Shown = { title: string; options: Record<string, unknown> }

/** `tags`: whether a notice takes the place of the last of its tag, as on Android — an iPhone lets them pile up. */
function worker(fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"ok":true}')), { tags = true } = {}) {
  const listeners: Record<string, (event: Event) => void> = {}
  const shown: Shown[] = []
  let tray: Shown[] = []
  const store = new Map<string, string>()
  const cache = {
    put: async (key: string, res: Response) => void store.set(key, await res.text()),
    match: async (key: string) => (store.has(key) ? new Response(store.get(key)) : undefined),
    keys: async () => [...store.keys()],
    delete: async (key: string) => store.delete(key),
  }
  const caches = { open: vi.fn(async () => cache) }
  const clients = { openWindow: vi.fn(async (_url: string) => null), claim: vi.fn() }
  const self = {
    addEventListener: (type: string, fn: (event: Event) => void) => { listeners[type] = fn },
    registration: {
      showNotification: vi.fn(async (title: string, options: Record<string, unknown>) => {
        const notice = { title, options }
        shown.push(notice)
        // The newest first, as iOS lists them; nothing here may lean on the order.
        tray = [notice, ...tray.filter((n) => !tags || n.options.tag !== options.tag)]
      }),
      getNotifications: vi.fn(async ({ tag }: { tag: string }) =>
        tray.filter((n) => n.options.tag === tag).map((n) => ({ data: n.options.data, close: () => { tray = tray.filter((x) => x !== n) } }))),
    },
    clients,
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(),
  }
  new Function('self', 'caches', 'fetch', SW)(self, caches, fetcher)

  const fire = async (type: string, event: Event) => {
    let work: Promise<unknown> = Promise.resolve()
    listeners[type]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p }, respondWith: (p: Promise<unknown>) => { work = p } })
    return work
  }
  return {
    shown, store, caches, cache, clients, fetcher, registration: self.registration,
    /** What still stands on the phone. */
    tray: () => tray.map((n) => n.title),
    push: (data: unknown) => fire('push', { data: data === undefined ? null : { json: () => { if (data instanceof Error) throw data; return data } } }),
    tap: (data: unknown, action = '') => fire('notificationclick', { action, notification: { close: vi.fn(), data } }),
    async open(path: string, mode = 'navigate') {
      return (await fire('fetch', { request: { mode, url: new URL(path, ORIGIN).href } })) as Response | undefined
    },
  }
}

describe('a push', () => {
  it('is shown with its words, 收到 to press, and its place whole for an iPhone', async () => {
    const w = worker()
    await w.push(MESSAGE)
    expect(w.shown).toEqual([{
      title: MESSAGE.title,
      options: expect.objectContaining({
        body: MESSAGE.body, tag: MESSAGE.tag, renotify: true, silent: false,
        navigate: `${ORIGIN}/outage-alerts/?n=7`,
        actions: [{ action: 'seen', title: '收到' }],
        data: { url: `${ORIGIN}/outage-alerts/?n=7`, watch: MESSAGE.watch, shown: expect.any(String) as string },
      }),
    }])
  })

  it('always shows something — nothing in it, not JSON, null, or every field the wrong kind', async () => {
    for (const data of [undefined, new Error('not JSON'), null, 'words', 7, [], { title: 5, body: {}, url: 9, tag: [], watch: 'x' }, { url: 'https://evil.example/x' }, { url: '//' }]) {
      const w = worker()
      await w.push(data)
      expect(w.shown).toHaveLength(1)
      // `renotify` without a tag is refused by the browser, and then nothing would be shown.
      expect(w.shown[0].options).toMatchObject({ tag: expect.stringMatching(/./), renotify: true, navigate: `${ORIGIN}/outage-alerts/`, actions: [] })
    }
  })

  it('is shown, and rings, when the phone’s storage fails or never answers', async () => {
    for (const open of [() => Promise.reject(new Error('storage is full')), () => new Promise<never>(() => undefined)]) {
      const w = worker()
      w.caches.open.mockImplementation(open)
      void w.push(MESSAGE)
      await vi.waitFor(() => expect(w.shown).toHaveLength(1), { timeout: 3000 })
      expect(w.shown[0].options).toMatchObject({ renotify: true, silent: false })
    }
  })

  // The watch sends a notice again when it never heard that the first was taken (2027-01-01).
  it('the same one twice is shown twice and rings once — in the words of now; the next one rings', async () => {
    const w = worker()
    await w.push(MESSAGE)
    await w.push({ ...MESSAGE, title: 'Venture 登入、资料库停了' })
    await w.push({ ...MESSAGE, id: '8', title: '还没好：Venture 资料库' })
    expect(w.shown.map((n) => [n.options.silent, n.options.renotify])).toEqual([[false, true], [true, false], [false, true]])
    expect(w.shown[1].title).toBe('Venture 登入、资料库停了')
    // A watch begun afresh counts its notices from one again: another under a number the phone has kept is no repeat.
    await w.push({ ...MESSAGE, watch: { ...MESSAGE.watch, made: 1767300000000 } })
    expect(w.shown.at(-1)!.options.silent).toBe(false)
  })

  // Once a week, so that a dead address is found before an alarm finds it (watch/src/push.ts › works).
  it('a check is shown, as every push must be, without a sound — and is gone at once', async () => {
    for (const tags of [true, false]) {
      const w = worker(undefined, { tags })
      await w.push(MESSAGE)
      await w.push({ title: 'Venture 看守', body: '还在看着。', url: '/outage-alerts/', tag: 'watch-check', id: 'check', watch: { home: HOME, notice: 0, made: 1, check: true } })
      expect(w.shown.at(-1)).toMatchObject({ title: 'Venture 看守', options: { silent: true, tag: 'watch-check' } })
      expect(w.tray()).toEqual([MESSAGE.title])
      expect(w.store.size).toBe(1)
    }
  })

  it('takes the last one’s place — on an iPhone too, which knows no tags', async () => {
    for (const tags of [true, false]) {
      const w = worker(undefined, { tags })
      await w.push({ ...MESSAGE, id: '5', tag: 'watch-29999999', title: 'Venture 网页停了' })
      await w.push(MESSAGE)
      await w.push(MESSAGE)
      await w.push({ ...MESSAGE, id: '8', title: 'Venture 资料库恢复了' })
      expect(w.tray()).toEqual(['Venture 资料库恢复了', 'Venture 网页停了'])
    }
  })

  it('an old notice that will not go does not keep the new one from being kept', async () => {
    const w = worker()
    w.registration.getNotifications.mockRejectedValue(new Error('not here'))
    await w.push(MESSAGE)
    expect(w.store.size).toBe(1)
  })

  // Chrome shows a notice only once its pictures have answered, and waits for a server that does not.
  it('asks Venture for nothing: its pictures are in the file, and are the portal’s own', async () => {
    const w = worker()
    await w.push(MESSAGE)
    const picture = (name: string) => `data:image/png;base64,${readFileSync(resolve(ROOT, 'public/icons', name)).toString('base64')}`
    expect(w.shown[0].options).toMatchObject({ icon: picture('icon-192.png'), badge: picture('badge-tile-96.png') })
    expect(w.fetcher).not.toHaveBeenCalled()
  })

  it('a word that needs no answer has no button', async () => {
    const w = worker()
    await w.push({ ...MESSAGE, title: 'Venture 资料库恢复了', watch: { home: HOME, notice: 8 } })
    expect(w.shown[0].options).toMatchObject({ actions: [] })
  })
})

describe('a tap', () => {
  it('opens its page; 收到 tells the watch and opens nothing', async () => {
    const w = worker()
    await w.push(MESSAGE)
    await w.tap(w.shown[0].options.data)
    expect(w.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/outage-alerts/?n=7`)
    expect(w.fetcher).not.toHaveBeenCalled()

    w.clients.openWindow.mockClear()
    await w.tap(w.shown[0].options.data, 'seen')
    expect(w.fetcher).toHaveBeenCalledWith(`${HOME}/phone/seen`, { method: 'POST', body: JSON.stringify({ notice: 7, seen: 'a-token' }) })
    expect(w.clients.openWindow).not.toHaveBeenCalled()
  })

  it('收到 that could not get through opens the page, where it can be pressed again', async () => {
    for (const answer of [async () => { throw new TypeError('Failed to fetch') }, async () => new Response('', { status: 403 })]) {
      const w = worker(vi.fn(answer))
      await w.push(MESSAGE)
      await w.tap(w.shown[0].options.data, 'seen')
      expect(w.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/outage-alerts/?n=7`)
    }
  })
})

describe('the page a tap opens', () => {
  it('is drawn on the phone from the push: with Venture down, nothing is asked of it', async () => {
    const w = worker()
    await w.push(MESSAGE)
    const res = (await w.open('/outage-alerts/?n=7'))!
    const page = await res.text()
    for (const words of [`<h1>${MESSAGE.title}</h1>`, MESSAGE.body, '>收到</button>', `href="${HOME}/status"`, 'href="/"', '"seen":"a-token"']) expect(page).toContain(words)
    expect(page).not.toMatch(/<(img|link)\b|\ssrc=/)
    expect(res.headers.get('content-security-policy')).toMatch(new RegExp(`^default-src 'none'; style-src 'nonce-[\\w-]+'; script-src 'nonce-[\\w-]+'; connect-src ${HOME};`))
    expect(w.fetcher).not.toHaveBeenCalled()
  })

  it('of a notice it has not kept still opens, and leads back into Venture', async () => {
    const page = await (await worker().open('/outage-alerts/?n=99'))!.text()
    expect(page).toContain('href="/"')
    expect(page).not.toContain('<button')
  })

  it('writes the message as text, never as markup', async () => {
    const w = worker()
    await w.push({ ...MESSAGE, title: '<img src=x onerror=alert(1)>', watch: { ...MESSAGE.watch, seen: '</script><script>alert(1)' } })
    const page = await (await w.open('/outage-alerts/?n=7'))!.text()
    expect(page).not.toMatch(/<img|<script>alert/)
  })

  it('keeps ten notices, no more', async () => {
    const w = worker()
    for (let i = 1; i <= 13; i++) await w.push({ ...MESSAGE, id: String(i) })
    expect(w.store.size).toBe(10)
    expect([...w.store.keys()][0]).toBe(`${ORIGIN}/outage-alerts/notice/4`)
  })

  it('leaves every other request alone', async () => {
    const w = worker()
    expect(await w.open('/dashboard')).toBeUndefined()
    expect(await w.open('/outage-alerts/?n=7', 'cors')).toBeUndefined()
    expect(await w.open(`${HOME}/outage-alerts/`)).toBeUndefined()
  })
})

describe('the portal’s own worker', () => {
  it('knows nothing of this one', () => {
    expect(readFileSync(resolve(ROOT, 'public/sw.js'), 'utf8')).not.toMatch(/outage|watch-sw/)
  })
})
