import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppTabRow } from '@/lib/mkt-app/tabs'

const router = vi.hoisted(() => ({ prefetch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('./useWay', () => ({ useWay: () => ({ under: () => null, back: () => false, backTo: () => false, swap: () => undefined }) }))
vi.mock('@/lib/marketing/chat-read', () => ({ readChatListNow: async () => null }))
const warm = vi.hoisted(() => ({ off: vi.fn(), when: vi.fn() }))
vi.mock('@/lib/nav-warm', () => ({ warmWhenIdle: (...args: unknown[]) => { warm.when(...args); return warm.off } }))

import { useAppFrame } from './useAppFrame'

afterEach(() => { cleanup(); vi.clearAllMocks() })

// 27 Dec 2026, the review of the Marketing app: warmed once, as the app came up — and a task accepted emptied the router's memory: Projects
// waited for the server from then on.
describe('the other tabs, ready before they are pressed', () => {
  const tabs = ['/marketing', '/marketing/projects', '/marketing?home=1', '/marketing/more'].map(href => ({ href })) as unknown as AppTabRow[]
  const draw = (on: boolean, written: unknown = 1) =>
    renderHook((p: { on: boolean; written: unknown }) => useAppFrame({ on: p.on, tabs, tab: 'tasks', root: { current: null }, me: false, written: p.written }), { initialProps: { on, written } })

  it('are asked for once the phone is idle, and again after a write — what was still to come of the first is called off', () => {
    const { rerender } = draw(true)
    expect(warm.when.mock.calls).toEqual([[router, tabs.map(t => t.href)]])
    rerender({ on: true, written: 1 })
    expect(warm.when).toHaveBeenCalledOnce()
    rerender({ on: true, written: 2 })
    expect([warm.when.mock.calls.length, warm.off.mock.calls.length]).toEqual([2, 1])
  })
  it('nothing of it on a computer', () => {
    draw(false).rerender({ on: false, written: 2 })
    expect(warm.when).not.toHaveBeenCalled()
  })
})
