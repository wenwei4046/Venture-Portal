import { env } from 'cloudflare:workers'
import { describe, expect, it, vi } from 'vitest'
import { b64url } from '../../src/lib/push/webpush'
import { ask, isPublicKey, TIMEOUT } from '../src/check'
import { PLACES, type Place } from '../src/places'
import { late, lost, says, WELL } from './world'

const from = (place: Place, reply: () => Response | Promise<Response>, e = env) => ask(place, e, (async () => reply()) as unknown as typeof fetch)
const jwt = (role: string) => ['{}', JSON.stringify({ iss: 'supabase', role }), 'x'].map((part) => b64url(new TextEncoder().encode(part))).join('.')

describe('a good answer', () => {
  it('is what each place should say — the web names its build', async () => {
    expect(await from('web', WELL.web)).toEqual({ ok: true, ms: expect.any(Number) as number, build: 'dpl_old' })
    expect(await from('auth', WELL.auth)).toMatchObject({ ok: true })
    expect(await from('db', WELL.db)).toMatchObject({ ok: true })
  })

  it('is not a 200 that says something else', async () => {
    for (const place of PLACES) {
      expect(await from(place, says(200, '<html>Sign in</html>'))).toMatchObject({ ok: false, why: 'body' })
      expect(await from(place, says(200, '{"ok":false}'))).toMatchObject({ ok: false, why: 'body' })
      expect(await from(place, says(200, 'null'))).toMatchObject({ ok: false, why: 'body' })
    }
  })

  it('takes no build name that is not one', async () => {
    expect(await from('web', () => Response.json({ ok: true, build: 'x"><script>' }))).toEqual({ ok: true, ms: expect.any(Number) as number })
  })
})

describe('no answer', () => {
  it('is late, unreachable, or the wrong status', async () => {
    expect(await from('db', late)).toMatchObject({ ok: false, why: 'timeout' })
    expect(await from('db', lost)).toMatchObject({ ok: false, why: 'unreachable' })
    expect(await from('web', says(307, '', { location: '/login' }))).toMatchObject({ ok: false, why: 'status', status: 307 })
  })

  it(`is given up after ${TIMEOUT / 1000} seconds, a body that never ends included`, async () => {
    const hangs = ((_: unknown, init: RequestInit) => {
      const body = new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode('{"ok":'))
          init.signal!.addEventListener('abort', () => c.error(init.signal!.reason))
        },
      })
      return Promise.resolve(new Response(body))
    }) as unknown as typeof fetch
    const began = Date.now()
    expect(await ask('web', env, hangs)).toMatchObject({ ok: false, why: 'timeout' })
    expect(Date.now() - began).toBeGreaterThanOrEqual(TIMEOUT - 100)
    expect(Date.now() - began).toBeLessThan(TIMEOUT + 2_000)
  }, 10_000)

  it('carries the error’s own name, wherever it is put', async () => {
    const code = async (place: Place, reply: () => Response | Promise<Response>) => (await from(place, reply) as { code?: string }).code
    expect(await code('web', says(404, 'The deployment could not be found on Vercel.', { 'x-vercel-error': 'DEPLOYMENT_NOT_FOUND' }))).toBe('DEPLOYMENT_NOT_FOUND')
    expect(await code('web', says(403, 'Vercel Security Checkpoint', { 'x-vercel-mitigated': 'challenge' }))).toBe('FIREWALL_challenge')
    expect(await code('db', says(404, '{"code":"PGRST202","hint":"Perhaps you meant to call the function public.mkt_thing"}', { 'proxy-status': 'PostgREST; error=PGRST202' }))).toBe('PGRST202')
    expect(await code('db', says(503, '{"code":"PGRST002"}'))).toBe('PGRST002')
    expect(await code('auth', says(401, '{"message":"No API key found in request"}', { 'sb-error-code': 'UNAUTHORIZED_MISSING_API_KEY' }))).toBe('UNAUTHORIZED_MISSING_API_KEY')
    expect(await code('db', says(530, 'error code: 1016'))).toBe('1016')
    expect(await code('db', says(500, '{"code":"two words"}'))).toBeUndefined()
  })
})

describe('the key', () => {
  const secret = ['sb', 'secret', 'abc'].join('_')

  it('is the one every browser holds, in its new shape or its old', () => {
    expect([isPublicKey('sb_publishable_abc'), isPublicKey(jwt('anon'))]).toEqual([true, true])
    for (const key of [secret, jwt('service_role'), jwt('authenticated'), 'a.b.c', 'words', '']) expect(isPublicKey(key)).toBe(false)
  })

  it('may have a blank or a line’s end about it, as a pasted one does', async () => {
    const sent = vi.fn(async (_: unknown, init: RequestInit) => (new Headers(init.headers).get('apikey') === 'sb_publishable_abc' ? Response.json({ version: 'v2' }) : new Response(null, { status: 401 })))
    expect(await ask('auth', { ...env, SUPABASE_ANON_KEY: ' sb_publishable_abc\n' }, sent as unknown as typeof fetch)).toMatchObject({ ok: true })
  })

  it('the service role’s is never sent, blank before it or not; with it, or none, the place is not asked', async () => {
    const fetcher = vi.fn()
    for (const key of [jwt('service_role'), secret, ` ${secret}`, `\n${secret}`, undefined]) {
      for (const place of ['auth', 'db'] as const) {
        expect(await ask(place, { ...env, SUPABASE_ANON_KEY: key }, fetcher)).toEqual({ ok: false, ms: 0, why: 'key' })
      }
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
})
