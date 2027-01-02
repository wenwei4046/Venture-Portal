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
const broke = (error: unknown, context = page(), method = 'GET') => onRequestError(error, { path: '/hr-costing/payroll/2026-12?who=mr-tan', method, headers: { cookie: 'the-session' } }, context)
const told = () => m.fetch.mock.calls.map(([, init]) => JSON.parse((init as { body: string }).body) as Record<string, unknown>)
const codes = async (errors: readonly unknown[], context?: Context) => {
  m.fetch.mockClear()
  for (const error of errors) await broke(error, context)
  return told().map(t => t.code)
}

beforeEach(async () => {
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
    ])).toEqual(['42703', 'timeout', 'unreachable', 'timeout', 'database', 'database', 'database', 'database', 'database', 'database', 'RangeError', 'ECONNRESET'])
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

  it('the server stays up until it is said; and outside a request Next waits for it itself', async () => {
    await broke(new TypeError('x'))
    expect(m.after).toHaveBeenCalledWith(expect.any(Promise))
    m.after.mockImplementation(() => { throw new Error('`after` was called outside a request scope') })
    let answer = (_: Response) => undefined as void
    m.fetch.mockImplementation(() => new Promise<Response>(go => { answer = go }))
    let over = false
    const said = Promise.resolve(broke(new TypeError('x'))).then(() => { over = true })
    await vi.waitFor(() => expect(m.fetch).toHaveBeenCalledTimes(2))
    expect(over).toBe(false)
    answer(new Response(null, { status: 204 }))
    await said
  })

  it('thirty an hour from one server, and then no more', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-05T07:00:00Z'), toFake: ['Date'] })
    for (let i = 0; i < 40; i++) await broke(new TypeError('x'))
    expect(m.fetch).toHaveBeenCalledTimes(30)
    vi.setSystemTime(Date.parse('2027-01-05T07:59:59Z'))
    await broke(new TypeError('x'))
    expect(m.fetch).toHaveBeenCalledTimes(30)
    vi.setSystemTime(Date.parse('2027-01-05T08:00:00Z'))
    await broke(new TypeError('x'))
    expect(m.fetch).toHaveBeenCalledTimes(31)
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
