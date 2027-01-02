// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Instrumentation } from 'next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// What the server could not finish, told to the watch. The ways of breaking, and what Next hands over for each, were tried with a real build
// (2027-01-02, Next 16.4.6): `routePath` has the folders in it, and a button pressed before its page was ready is the page's, by POST.
vi.mock('server-only', () => ({}))
const m = vi.hoisted(() => ({ after: vi.fn(), fetch: vi.fn() }))
vi.mock('next/server', () => ({ after: m.after }))
vi.mock('@/lib/watch/config', () => ({ WATCH_URL: 'https://watch.example' }))

type Context = Parameters<Instrumentation.onRequestError>[2]
const page = (over: Partial<Context> = {}): Context => ({ routerKind: 'App Router', routePath: '/(portal)/hr-costing/payroll/[period]/page', routeType: 'render', renderSource: 'react-server-components', revalidateReason: undefined, ...over })
const action = page({ routeType: 'action', renderSource: 'react-server-components-payload' })
let onRequestError: Instrumentation.onRequestError
let clock = 0
/** Each a few minutes after the last: the same again within a second is the same. */
const broke = (error: unknown, context = page(), method = 'GET') => {
  vi.setSystemTime(clock += 4 * 60_000)
  return onRequestError(error, { path: '/hr-costing/payroll/2026-12?who=mr-tan', method, headers: { cookie: 'the-session' } }, context)
}
const told = () => m.fetch.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body) as Record<string, unknown>)
const codes = async (errors: readonly unknown[], context?: Context) => {
  m.fetch.mockClear()
  for (const error of errors) await broke(error, context)
  return told().map(t => t.code)
}

beforeEach(async () => {
  clock = Date.parse('2027-01-05T07:00:00Z')
  vi.useFakeTimers({ now: clock, toFake: ['Date'] })
  m.after.mockReset()
  m.fetch.mockReset().mockImplementation(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', m.fetch)
  vi.stubEnv('WATCH_FEED_CLIENT_ID', 'the-portals-page.access')
  vi.stubEnv('WATCH_FEED_CLIENT_SECRET', 'its-secret')
  vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'd6799699c0123456789abcdef0123456789abcde')
  vi.resetModules()
  ;({ onRequestError } = await import('@/instrumentation') as { onRequestError: Instrumentation.onRequestError })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('what the server could not finish', () => {
  // The same file is what the watch takes (watch/test/faults.test.ts): neither half changes alone.
  it('as the sample both halves are held to, to the watch’s own door and by the portal’s key', async () => {
    await broke(Object.assign(new TypeError('Cannot read properties of undefined (reading ‘salary’)'), { digest: '2718281828' }))
    expect(told()).toEqual([JSON.parse(readFileSync(resolve(process.cwd(), 'watch/test/fault-report.sample.json'), 'utf8'))])
    const [url, init] = m.fetch.mock.calls[0] as [string, RequestInit]
    expect([url, init.method, init.redirect, (init.headers as Record<string, string>)['CF-Access-Client-Id']]).toEqual(['https://watch.example/feed/faults', 'POST', 'manual', 'the-portals-page.access'])
  })

  it('never the address, a word of the error, nor anything of who asked', async () => {
    await broke(new Error('no such staff: Mr Tan 901231-10-1234'))
    await broke({ message: 'of Mr Tan', details: 'salary 9000', code: 'of Mr Tan' })
    await broke('Mr Tan')
    await broke(null)
    await broke(Object.assign(new Error('x'), { name: 'Mr Tan’s', digest: 'NEXT of Mr Tan' }))
    expect(JSON.stringify(m.fetch.mock.calls)).not.toMatch(/Tan|9000|901231|2026-12|the-session/)
    expect(told().map(t => [t.code, t.digest])).toEqual([['Error', null], ['failed', null], ['failed', null], ['failed', null], ['Error', null]])
  })

  it('a page, a route of it and a button on it, each by its pattern', async () => {
    await broke(new TypeError('x'), page({ routePath: '/(guest)/t/[code]/page' }))
    await broke(new TypeError('x'), page({ routePath: '/(guest)/t/[code]/f/[key]/route', routeType: 'route', renderSource: undefined }))
    await broke(new TypeError('x'), action)
    await broke(new TypeError('x'), page({ routePath: '/page' }))
    await broke(new TypeError('x'), page({ routePath: '/(member)/member/page' }))
    expect(told().map(t => [t.kind, t.name])).toEqual([
      ['page', '/t/[code]'], ['route', '/t/[code]/f/[key]'], ['action', 'Payroll · /hr-costing/payroll/[period]'], ['page', '/'], ['page', 'Revenue app · /member'],
    ])
  })

  it('by the database’s code, or by which of its words the portal handed on', async () => {
    expect(await codes([
      Object.assign(new Error('x'), { code: '42703' }), new Error('canceling statement due to statement timeout'), new Error('TypeError: fetch failed'), new DOMException('x', 'TimeoutError'),
      new Error('Could not find the function public.x in the schema cache'), new Error('column staff.nric does not exist'), new Error('permission denied for table x'),
      new Error('new row violates row-level security policy for table "x"'), new Error('duplicate key value violates unique constraint "x"'), new Error('invalid input syntax for type uuid: "x"'), new RangeError('x'),
      Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }),
      // PostgREST's own, as the portal hands them on: they pass by themselves, and are no question the database refused.
      new Error('Could not query the database for the schema cache. Retrying.'), new Error('Database connection error. Retrying the connection.'), new Error('terminating connection due to administrator command'),
      new Error('remaining connection slots are reserved for roles with the SUPERUSER attribute'), new Error('Timed out acquiring connection from connection pool.'),
    ])).toEqual(['42703', 'timeout', 'unreachable', 'timeout', 'database', 'database', 'database', 'database', 'database', 'database', 'RangeError', 'ECONNRESET', 'unreachable', 'unreachable', 'unreachable', 'unreachable', 'timeout'])
  })

  // 1,116 places throw to tell whoever pressed that they may not, or what is missing.
  it('what an action says to whoever pressed is no fault', async () => {
    const refusals = [new Error('Not enough in the pool'), Object.assign(new Error('x'), { code: 'P0001' }), Object.assign(new Error('x'), { code: '42501' }), Object.assign(new Error('x'), { code: 'PT409' }), Object.assign(new Error('x'), { name: 'Refused' })]
    expect(await codes(refusals, action)).toEqual([])
    expect(await codes([new TypeError('x'), new Error('canceling statement due to statement timeout'), Object.assign(new Error('x'), { code: '23505' }), Object.assign(new Error('x'), { code: 'PGRST202' }), Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_SOCKET' } }), Object.assign(new Error('x'), { code: 'ECONNRESET' })], action))
      .toEqual(['TypeError', 'timeout', '23505', 'PGRST202', 'UND_ERR_SOCKET', 'ECONNRESET'])
    // A page has nobody to say it to.
    expect(await codes(refusals)).toHaveLength(5)
  })

  it('a button pressed before its page was ready is a button, though Next calls it the page’s', async () => {
    const posted = page({ renderSource: undefined })
    await broke(new Error('Not enough in the pool'), posted, 'POST')
    expect(told()).toEqual([])
    await broke(new TypeError('x'), posted, 'POST')
    expect(told()).toMatchObject([{ kind: 'action' }])
  })

  it('what only its first picture broke on is not told: the browser makes it again', async () => {
    await broke(new ReferenceError('window is not defined'), page({ renderSource: 'server-rendering' }))
    expect(m.fetch).not.toHaveBeenCalled()
  })

  it('a form nobody of ours sent is no fault: whoever scans the web posts such to any address', async () => {
    await broke(new TypeError('Failed to parse body as FormData.'), page({ renderSource: undefined }), 'POST')
    expect(told()).toEqual([])
  })

  describe('the server stays up until it is said, and nobody waits for it', () => {
    /** A watch that does not answer yet. Is the page, or the 500, held up by it? */
    const held = async () => {
      let answer = (_: Response) => undefined as void
      m.fetch.mockImplementation(() => new Promise<Response>(go => { answer = go }))
      let over = false
      const said = Promise.resolve(broke(new TypeError('x'))).then(() => { over = true })
      await vi.waitFor(() => expect(m.fetch).toHaveBeenCalled())
      await new Promise(go => setTimeout(go, 20))
      const waited = !over
      answer(new Response(null, { status: 204 }))
      await said
      return waited
    }
    const PLATFORM = Symbol.for('@next/request-context')
    afterEach(() => { delete (globalThis as Record<symbol, unknown>)[PLATFORM] })

    it('by `after`, where Next has the request still', async () => {
      expect(await held()).toBe(false)
      expect(m.after).toHaveBeenCalledWith(expect.any(Promise))
    })
    // A route that threw is no request of Next's any more, and its 500 had waited two seconds for a watch that did not answer.
    it('by Vercel’s own, where it has not', async () => {
      m.after.mockImplementation(() => { throw new Error('`after` was called outside a request scope') })
      const waitUntil = vi.fn()
      Object.assign(globalThis, { [PLATFORM]: { get: () => ({ waitUntil }) } })
      expect(await held()).toBe(false)
      expect(waitUntil).toHaveBeenCalledWith(expect.any(Promise))
    })
    it('and off Vercel it is waited for, or it would never be said', async () => {
      m.after.mockImplementation(() => { throw new Error('`after` was called outside a request scope') })
      expect(await held()).toBe(true)
    })
  })

  describe('how much one server says', () => {
    const NOW = Date.parse('2027-01-05T09:00:00Z')
    const at = async (seconds: number, error: unknown = new TypeError('x'), context = page()) => {
      vi.setSystemTime(NOW + seconds * 1000)
      await onRequestError(error, { path: '/', method: 'GET', headers: {} }, context)
    }
    it('five parts of a page that wait for the same broken answer broke once', async () => {
      for (const s of [0, 0, 0.1, 0.5, 0.999]) await at(s)
      expect(told()).toHaveLength(1)
      await at(1)
      expect(told()).toHaveLength(2)
    })
    it('of one of them three in ten minutes, so that the others are heard too', async () => {
      for (let s = 0; s < 600; s += 2) await at(s, new TypeError('x'), page({ routePath: '/api/x/route', routeType: 'route' }))
      await at(600 - 1)
      expect(told().map(t => t.name)).toEqual(['/api/x', '/api/x', '/api/x', 'Payroll · /hr-costing/payroll/[period]'])
      await at(600, new TypeError('x'), page({ routePath: '/api/x/route', routeType: 'route' }))
      expect(told()).toHaveLength(5)
    })
    it('and forty of all: a version that breaks everywhere does not drown the watch', async () => {
      for (let i = 0; i < 60; i++) await at(i, new TypeError('x'), page({ routePath: `/p${i}/page` }))
      expect(told()).toHaveLength(40)
    })
  })

  // Its 500 is its own, and nothing was thrown: with the ingest broken, every message was turned away and nobody heard.
  it('a webhook that answers 500 by itself is heard, and its answer is what it was', async () => {
    const { heard } = await import('./faults')
    const route = vi.fn(async (status: number) => Response.json({ ok: status < 400 }, { status }))
    const POST = heard('/api/messenger/v1/webhook', route)
    for (const status of [200, 401, 500]) expect((await POST(status)).status).toBe(status)
    expect(route.mock.calls).toEqual([[200], [401], [500]])
    await vi.waitFor(() => expect(told()).toEqual([{ kind: 'route', name: '/api/messenger/v1/webhook', code: 'answered-500', digest: null, build: 'd6799699c' }]))
    for (const file of ['messenger', 'whatsapp']) expect(readFileSync(resolve(process.cwd(), `src/app/api/${file}/v1/webhook/route.ts`), 'utf8')).toContain(`export const POST = heard('/api/${file}/v1/webhook', receive)`)
  })

  // The watch takes a part that is missing for no report at all.
  it('off Vercel there is no commit, and it says so', async () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', undefined)
    await broke(new TypeError('x'))
    expect(told()).toEqual([{ kind: 'page', name: 'Payroll · /hr-costing/payroll/[period]', code: 'TypeError', digest: null, build: null }])
  })

  it('a watch that does not take it, does not answer, or is not set up here is nobody’s trouble', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    m.fetch.mockRejectedValue(new TypeError('fetch failed'))
    await expect(broke(new TypeError('x'))).resolves.toBeUndefined()
    expect(quiet).toHaveBeenCalled()
    m.fetch.mockClear()
    vi.stubEnv('WATCH_FEED_CLIENT_SECRET', '')
    await expect(broke(new TypeError('x'))).resolves.toBeUndefined()
    expect(m.fetch).not.toHaveBeenCalled()
  })

  // Next loads the file as the server starts: what breaks there keeps every page from opening.
  it('nothing is loaded before something breaks, and if that breaks too nobody hears of it', async () => {
    const text = readFileSync(resolve(process.cwd(), 'src/instrumentation.ts'), 'utf8')
    expect(text.match(/^import .*$/gm)).toEqual([`import type { Instrumentation } from 'next'`])
    vi.resetModules()
    vi.doMock('@/lib/system-health/faults', () => { throw new Error('a piece that is not there') })
    const fresh = await import('@/instrumentation') as { onRequestError: Instrumentation.onRequestError }
    await expect(Promise.resolve(fresh.onRequestError(new Error('x'), { path: '/', method: 'GET', headers: {} }, page()))).resolves.toBeUndefined()
    vi.doUnmock('@/lib/system-health/faults')
  })
})
