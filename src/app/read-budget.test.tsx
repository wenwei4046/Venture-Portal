import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PROD_LOGINS } from '@/lib/page-tabs.fixtures'
import { recordingSupabase } from '@/test/recording-supabase'

/** React's cache() for one request: the page being drawn recognises its reader once (lib/auth.ts). */
const requests = vi.hoisted(() => ({ memos: [] as Map<string, unknown>[], db: null as unknown, admin: null as unknown }))
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>()
  const cache = (f: (...a: unknown[]) => unknown) => {
    const memo = new Map<string, unknown>()
    requests.memos.push(memo)
    return (...a: unknown[]) => {
      const key = JSON.stringify(a)
      if (!memo.has(key)) memo.set(key, f(...a))
      return memo.get(key)
    }
  }
  return { ...react, default: { ...react, cache }, cache }
})
vi.mock('server-only', () => ({}))
vi.mock('@/components/layout/PortalFrame', () => ({ default: () => null }))
vi.mock('next/font/google', () => new Proxy({}, { get: () => () => ({ variable: '', className: '' }), has: () => true }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [] }), headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`sent to ${to}`) }, notFound: () => { throw new Error('not found') }, usePathname: () => '/', useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => requests.db }))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => requests.admin, createAdminClient: () => requests.admin }))

const ID = '10000000-0000-4000-8000-000000000001'
let asked: () => string[] = () => []
function signIn(name: string) {
  const login = PROD_LOGINS.find((l) => l.email.startsWith(`${name}@`))!
  const caller = { user: { id: ID, name, email: 'x@y', role: login.role, is_active: true, created_at: '', updated_at: '' }, permissions: login.keys, actions: login.actions, sensitive: ['salary', 'nric', 'bank'], tabs: null, reach: null, whole: true }
  const r = recordingSupabase(() => ({ data: [], count: 0 }), (fn) => ({ data: fn === 'current_caller' ? caller : [] }))
  requests.db = { ...r.client, auth: { getClaims: async () => ({ data: { claims: { sub: ID } } }) } }
  requests.admin = requests.db
  asked = () => [...r.rpcs.map((x) => `${x.fn}()`), ...r.calls.map((c) => c.table)].sort()
}
beforeEach(() => requests.memos.forEach((m) => m.clear()))

describe('probe', () => {
  it('finance home', async () => {
    signIn('finance')
    const { default: Layout } = await import('./(portal)/layout')
    const { default: Page } = await import('./(portal)/dashboard/page')
    await Layout({ children: null })
    console.log('LAYOUT', asked().length, asked().join(' '))
    await (Page as (p: object) => Promise<unknown>)({ searchParams: Promise.resolve({}) })
    console.log('HOME', asked().length, asked().join(' '))
    expect(1).toBe(1)
  })
  it('payments', async () => {
    signIn('finance')
    const { default: Page } = await import('./(portal)/payments/page')
    await (Page as (p: object) => Promise<unknown>)({ searchParams: Promise.resolve({}) })
    console.log('PAYMENTS', asked().length, asked().join(' '))
  })
  it('leads', async () => {
    signIn('principal')
    const { default: Page } = await import('./(portal)/leads/page')
    await (Page as (p: object) => Promise<unknown>)({ searchParams: Promise.resolve({}) })
    console.log('LEADS', asked().length, asked().join(' '))
  })
})
