// @vitest-environment node
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A real server stands in for the watch. What matters most is what a job does NOT notice: a watch that is slow, gone, or says no.
vi.mock('server-only', () => ({}))

const ID = 'the-portals-page.access'
const SECRET = 'a-secret-only-the-server-holds'
let answer: (req: IncomingMessage, res: ServerResponse) => void
let asked: { method?: string; url?: string; headers: IncomingMessage['headers']; body: string }[]
let base: string
let logged: string
const server = createServer((req, res) => {
  let body = ''
  req.on('data', d => { body += String(d) })
  req.on('end', () => {
    asked.push({ method: req.method, url: req.url, headers: req.headers, body })
    answer(req, res)
  })
})

beforeEach(async () => {
  asked = []
  logged = ''
  answer = (_, res) => { res.writeHead(204).end() }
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

const load = async () => import('./check-in')
const told = () => JSON.parse(asked[0].body) as { job: string; began: number; ms: number; steps: Record<string, string>; once: string[]; every: Record<string, number> }

describe('a job says that it ran', () => {
  // The same file is what the watch's own test takes in (watch/test/jobs.test.ts): neither half changes alone.
  it('as the sample both halves are held to', async () => {
    const sample = JSON.parse(readFileSync(resolve(process.cwd(), 'watch/test/job-report.sample.json'), 'utf8')) as ReturnType<typeof told>
    const { begin } = await load()
    const run = begin('chats')
    await run.step('chats', Promise.resolve([]), () => ({ code: '57014' }))
    await run.step('comments', Promise.resolve([]))
    run.say('photos', 'skipped')
    await run.step('voices', Promise.resolve(2))
    await run.done()
    expect({ ...told(), began: sample.began, ms: sample.ms }).toEqual(sample)
  })

  it('once, at its end: which one, when, how long, how each step went, and every job there is', async () => {
    const before = Date.now()
    const { begin } = await load()
    const run = begin('chats')
    await run.step('chats', Promise.resolve([1]))
    await run.step('comments', Promise.resolve({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout on customers' } }))
    expect(asked).toEqual([])
    await run.done()
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ method: 'POST', url: '/feed/jobs', headers: { 'cf-access-client-id': ID, 'cf-access-client-secret': SECRET, 'content-type': 'application/json' } })
    const said = told()
    // What it never came to was not done. It was "skipped", and a job that did nothing at all was well.
    expect(said).toMatchObject({ job: 'chats', steps: { chats: 'ok', comments: '57014', photos: 'not-reached' }, once: [], every: { push: 5, hourly: 60 } })
    expect(Object.keys(said)).toEqual(['job', 'began', 'ms', 'steps', 'once', 'every'])
    expect(said.began).toBeGreaterThanOrEqual(before)
    expect(said.ms).toBeLessThan(5000)
    // Not a word of an error leaves the portal.
    expect(asked[0].body).not.toMatch(/canceling|customers/)
  })

  it('a step hands on what it was given, and throws on what was thrown', async () => {
    const { begin } = await load()
    const run = begin('hourly')
    const answered = { data: 3, error: { code: '42501' } }
    expect(await run.step('terms', Promise.resolve(answered))).toBe(answered)
    const error = new Error('no')
    await expect(run.step('files', Promise.reject(error))).rejects.toBe(error)
    expect(await run.step('data-center', Promise.resolve(null), got => got === null)).toBeNull()
    expect(await run.step('driver-photos', Promise.resolve(null))).toBeNull()
    await run.done()
    expect(told().steps).toMatchObject({ terms: '42501', files: 'failed', 'data-center': 'failed', 'driver-photos': 'ok', seats: 'not-reached' })
  })

  it('the first thing that went wrong with a step is what is told, and a step done twice is well only if both were', async () => {
    const { begin } = await load()
    const run = begin('chats')
    run.wrong('chats')({ code: 'PGRST003' })
    await run.step('chats', Promise.resolve([]), () => 'no-answer')
    await run.step('photos', Promise.resolve(30))
    await run.step('photos', Promise.resolve(0), () => 'not-copied')
    await run.step('photos', Promise.resolve(0))
    await run.done()
    expect(told().steps).toEqual({ chats: 'PGRST003', comments: 'not-reached', photos: 'not-copied', voices: 'not-reached' })
  })

  it('that there was nothing to do says less than that it went, or that it did not; and which steps try each thing once goes with it', async () => {
    const { begin } = await load()
    const steps = async (...said: string[]) => {
      asked = []
      const run = begin('follow-ups')
      for (const how of said) run.say('follow-ups-sent', how)
      await run.done()
      return told().steps['follow-ups-sent']
    }
    expect([await steps('skipped'), await steps('skipped', 'ok'), await steps('ok', 'skipped'), await steps('refused', 'skipped'), await steps('refused', 'ok'), await steps('ok', 'refused')]).toEqual(['skipped', 'ok', 'ok', 'refused', 'refused', 'refused'])
    expect(told().once).toEqual(['reminders-sent', 'follow-ups-sent'])
  })

  // One hiccup of the database before anybody was looked up, and "the last try failed" stood for weeks.
  it('what is tried once was not tried where the job broke off before it', async () => {
    const { begin } = await load()
    const run = begin('follow-ups')
    await expect(run.step('follow-ups', Promise.reject({ code: '57014' }))).rejects.toEqual({ code: '57014' })
    await run.done()
    expect(told().steps).toEqual({ reminders: 'not-reached', 'reminders-sent': 'skipped', 'follow-ups': '57014', 'follow-ups-sent': 'skipped' })
  })
})

describe('what an error is called', () => {
  it('is a code or one of four words, and never what it says', async () => {
    const { codeOf } = await load()
    expect(codeOf({ code: '23505', message: 'Key (phone)=(0123456789) already exists.' })).toBe('23505')
    expect(codeOf(new Error('lead_brands: no', { cause: { code: 'PGRST002' } }))).toBe('PGRST002')
    expect(codeOf('no-answer')).toBe('no-answer')
    expect(codeOf(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))).toBe('timeout')
    expect(codeOf(new DOMException('This operation was aborted', 'AbortError'))).toBe('timeout')
    // As supabase-js hands on a fetch that failed, and as Node throws one.
    expect(codeOf({ code: '', message: 'TypeError: fetch failed' })).toBe('unreachable')
    expect(codeOf(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }))).toBe('ECONNREFUSED')
    for (const none of ['Ali said no', 'x'.repeat(41), { code: 'Key (phone)=(0123)' }, { code: 7 }, new Error('Grace Lim'), true, null, undefined, 3]) expect(codeOf(none)).toBe('failed')
  })
})

describe('whatever becomes of it, the job does not notice', () => {
  const say = async () => {
    const { begin } = await load()
    const run = begin('push')
    await run.step('send', Promise.resolve({ sent: 1 }))
    const from = performance.now()
    await expect(run.done()).resolves.toBeUndefined()
    return performance.now() - from
  }

  it('a watch that does not answer is waited for two seconds', async () => {
    answer = () => undefined
    const waited = await say()
    expect(waited).toBeGreaterThan(1500)
    expect(waited).toBeLessThan(3500)
    expect(logged).toContain('TimeoutError')
  }, 10_000)

  it('one that says no, or sends on to a sign-in page, is left at that: the key is not carried there', async () => {
    answer = (_, res) => { res.writeHead(403).end() }
    await say()
    answer = (_, res) => { res.writeHead(302, { location: `${base}/login` }).end() }
    await say()
    expect(asked.map(a => a.url)).toEqual(['/feed/jobs', '/feed/jobs'])
    expect(logged).toContain('403')
  })

  // An hourly job is late once one of its reports is lost.
  it('one that stumbles is told once more, the same, and then left at that', async () => {
    const says = (...statuses: number[]) => { asked = []; answer = (_, res) => { const s = statuses.shift()!; if (s) res.writeHead(s).end(); else res.destroy() } }
    says(503, 204)
    await say()
    expect(asked).toHaveLength(2)
    expect(asked[1].body).toBe(asked[0].body)
    says(0, 204)
    await say()
    expect(asked).toHaveLength(2)
    says(500, 500, 204)
    expect(await say()).toBeLessThan(2500)
    expect(asked).toHaveLength(2)
  })

  it('nobody there at all', async () => {
    vi.stubEnv('NEXT_PUBLIC_WATCH_URL', 'http://127.0.0.1:9')
    vi.resetModules()
    await say()
    expect(asked).toEqual([])
  })

  it('without a key — on a computer, in a preview — nothing is asked and nothing is said', async () => {
    for (const name of ['WATCH_FEED_CLIENT_ID', 'WATCH_FEED_CLIENT_SECRET', 'NEXT_PUBLIC_WATCH_URL']) {
      vi.stubEnv(name, '')
      vi.resetModules()
      await say()
      vi.stubEnv(name, name === 'NEXT_PUBLIC_WATCH_URL' ? `${base}/` : 'there-again')
    }
    expect(asked).toEqual([])
    expect(logged).toBe('')
  })

  afterEach(() => {
    expect(logged).not.toContain(SECRET)
    expect(logged).not.toContain(ID)
  })
})
