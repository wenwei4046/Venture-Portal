import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — one address, two faces (Marketing View v2, note 12): /claims is the whole portal's. Marketing's view on a
// computer has Marketing's page; every other view, and a phone, keep the one they had — with the same gates before either.

const mocks = vi.hoisted(() => ({ requirePage: vi.fn(), requirePermission: vi.fn(), agent: vi.fn(), rpc: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => ({ get: () => mocks.agent() }) }))
vi.mock('@/lib/auth', () => ({ requirePage: mocks.requirePage, requirePermission: mocks.requirePermission }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('@/components/mkt/claim/ClaimRead', () => ({ default: () => null }))
vi.mock('./_components/ClaimHub', () => ({ default: () => null }))

import ClaimRead from '@/components/mkt/claim/ClaimRead'
import ClaimHub from './_components/ClaimHub'
import Page from './page'

const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140'
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148'
const viewer = (role: string, tabs: string[] = []) => mocks.requirePermission.mockResolvedValue({ id: 'u', name: 'U', role, tabs, viewingAs: null, permissions: [], actions: [] })
const face = async () => ((await Page()) as ReactElement).type

beforeEach(() => {
  vi.clearAllMocks()
  mocks.agent.mockReturnValue(PC)
  mocks.rpc.mockResolvedValue({ data: [], error: null })
})

describe('/claims', () => {
  it('Marketing’s own page in Marketing’s view: its people, and the Principal’s lens', async () => {
    viewer('staff', ['mkt.overview.view'])
    expect(await face()).toBe(ClaimRead)
    viewer('marketing')
    expect(await face()).toBe(ClaimRead)
    expect([mocks.requirePage.mock.calls, mocks.requirePermission.mock.calls]).toEqual([[['/claims'], ['/claims']], [['claims'], ['claims']]])
    // It reads for itself: nothing is read twice.
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it('the page it was in every other view', async () => {
    for (const [role, tabs] of [['principal', []], ['hr', []], ['finance', []], ['staff', ['dept.claims.view']]] as const) {
      viewer(role, [...tabs])
      expect([role, await face()]).toEqual([role, ClaimHub])
    }
  })
  it('and on a phone, Marketing’s too', async () => {
    mocks.agent.mockReturnValue(PHONE)
    viewer('staff', ['mkt.overview.view'])
    expect(await face()).toBe(ClaimHub)
  })
  it('closed to whom it is closed: neither face is drawn', async () => {
    mocks.requirePermission.mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(Page()).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
