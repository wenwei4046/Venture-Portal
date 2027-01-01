// @vitest-environment node
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A real server stands in for the watch, so that what is tried is what the portal's server does: a slow one, one that hangs half way,
// one that sends the key on elsewhere.
vi.mock('server-only', () => ({}))

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const ID = 'the-portals-page.access'
const SECRET = 'a-secret-only-the-server-holds'

let answer: (req: IncomingMessage, res: ServerResponse) => void
let asked: { method?: string; url?: string; headers: IncomingMessage['headers'] }[]
let base: string
let logged: string
const server = createServer((req, res) => {
  asked.push({ method: req.method, url: req.url, headers: req.headers })
  answer(req, res)
})

beforeEach(async () => {
  asked = []
  logged = ''
  for (const way of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, way).mockImplementation((...said: unknown[]) => { logged += said.map(String).join(' ') })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  vi.stubEnv('NEXT_PUBLIC_WATCH_URL', `${base}/`)
  vi.stubEnv('WATCH_FEED_CLIENT_ID', ID)
  vi.stubEnv('WATCH_FEED_CLIENT_SECRET', SECRET)
  vi.resetModules()
})
afterEach(async () => {
  server.closeAllConnections()
  await new Promise(done => server.close(done))
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const read = async () => (await import('./watch')).readWatch()
const set = (name: string, value: string) => {
  vi.stubEnv(name, value)
  vi.resetModules()
}
const says = (status: number, body = '', headers: Record<string, string> = {}) => { answer = (_, res) => res.writeHead(status, headers).end(body) }
/** The sample, said now. */
const fresh = () => JSON.stringify({ ...(JSON.parse(SAMPLE) as object), now: Date.now() })
/** The three seconds, made short. */
const hurry = (ms: number) => {
  const real = AbortSignal.timeout.bind(AbortSignal)
  return vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(ms))
}

describe('the portal’s one question to the watch', () => {
  it('is one GET of /feed with the portal’s own key, and the answer is what it said', async () => {
    says(200, fresh())
    const from = Date.now()
    const reading = await read()
    expect(reading).toMatchObject({ state: 'said', said: { watch: { phones: 1 }, problems: [{ over: false }, { over: true }] } })
    expect(reading.at).toBeGreaterThanOrEqual(from)
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ method: 'GET', url: '/feed', headers: { 'cf-access-client-id': ID, 'cf-access-client-secret': SECRET } })
  })

  it('is not asked without an address or a key: not connected yet', async () => {
    says(200, fresh())
    for (const [name, value, had] of [['NEXT_PUBLIC_WATCH_URL', '', base], ['WATCH_FEED_CLIENT_ID', '', ID], ['WATCH_FEED_CLIENT_SECRET', '  ', SECRET]]) {
      set(name, value)
      expect(await read(), name).toMatchObject({ state: 'unset' })
      set(name, had)
    }
    expect(asked).toEqual([])
    expect(await read()).toMatchObject({ state: 'said' })
  })

  it('a key that is not taken is told from a watch that does not answer', async () => {
    for (const status of [401, 403]) {
      says(status)
      expect(await read(), String(status)).toMatchObject({ state: 'refused' })
    }
    for (const status of [204, 404, 429, 500, 503, 522]) {
      says(status)
      expect(await read(), String(status)).toMatchObject({ state: 'silent' })
    }
  })

  it('sent on to a sign-in page, it does not carry the key there', async () => {
    says(302, '', { location: `${base}/cdn-cgi/access/login` })
    expect(await read()).toMatchObject({ state: 'refused' })
    expect(asked.map(a => a.url)).toEqual(['/feed'])
  })

  it('waits three seconds, its whole answer included, and asks once', async () => {
    const limit = hurry(60)
    answer = () => undefined
    expect(await read()).toMatchObject({ state: 'silent' })
    expect(limit).toHaveBeenCalledWith(3_000)
    answer = (_, res) => { res.writeHead(200); res.write(fresh().slice(0, 200)) }
    expect(await read()).toMatchObject({ state: 'silent' })
    expect(asked).toHaveLength(2)
  })

  it('never throws: a broken line, a page in its place, an old copy, or more than it ever says', async () => {
    answer = req => void req.socket.destroy()
    expect(await read()).toMatchObject({ state: 'silent' })
    says(200, '<!doctype html><title>Sign in</title>')
    expect(await read()).toMatchObject({ state: 'silent' })
    says(200, SAMPLE)
    expect(await read()).toMatchObject({ state: 'silent' })
    says(200, JSON.stringify({ ...(JSON.parse(fresh()) as object), more_words: 'x'.repeat(1_000_001) }))
    expect(await read()).toMatchObject({ state: 'silent' })
    set('NEXT_PUBLIC_WATCH_URL', 'http://127.0.0.1:1')
    expect(await read()).toMatchObject({ state: 'silent' })
  })

  it('says what went wrong in the server’s log, and never the key, nor what it was told', async () => {
    const told: unknown[] = []
    for (const way of [() => says(403), () => says(500, `no: ${SECRET}`), () => says(200, `{"prompt":"${SECRET}"}`), () => { answer = req => void req.socket.destroy() }]) {
      way()
      told.push(await read())
    }
    expect(logged).toContain('[system-health] the watch answered 403')
    for (const kept of [logged, JSON.stringify(told)]) for (const key of [ID, SECRET]) expect(kept).not.toContain(key)
  })

  it('knows the watch’s own page, for when Venture is down', async () => {
    expect((await import('./watch')).WATCH_PAGE).toBe(`${base}/status`)
    set('NEXT_PUBLIC_WATCH_URL', '')
    expect((await import('./watch')).WATCH_PAGE).toBe('')
  })
})
