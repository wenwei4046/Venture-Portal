import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

// GET /api/health/live (2027-01-01): what the watch outside Venture asks every minute.
afterEach(() => vi.unstubAllEnvs())

describe('the portal says it is there', () => {
  it('ok, its build, and the time — never from a cache', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', 'dpl_abc')
    const before = Date.now()
    const res = GET()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = (await res.json()) as { ok: boolean; build: string; at: string }
    expect(Object.keys(body)).toEqual(['ok', 'build', 'at'])
    expect(body).toMatchObject({ ok: true, build: 'dpl_abc' })
    expect(Date.parse(body.at)).toBeGreaterThanOrEqual(before)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('has a build name off Vercel too', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '')
    expect(await GET().json()).toMatchObject({ build: 'local' })
  })

  // A database that is down must not make the portal look down.
  it('asks nothing of anybody: no request read, no database, no cookie, no session', () => {
    expect(GET).toHaveLength(0)
    const source = readFileSync(resolve(__dirname, 'route.ts'), 'utf8')
    expect([...source.matchAll(/from '([^']+)'/g)].map((m) => m[1])).toEqual(['next/server'])
    expect(source).not.toMatch(/\bfetch\(|\bimport\(|\brequire\(/)
  })
})
