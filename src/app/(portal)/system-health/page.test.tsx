import { beforeEach, describe, expect, it, vi } from 'vitest'

// Who the page opens to is asked before the watch is: nobody else ever has it asked.
const m = vi.hoisted(() => ({ tab: vi.fn(), key: vi.fn(), read: vi.fn(), redirect: vi.fn((to: string) => { throw new Error(`redirect ${to}`) }), order: [] as string[] }))
vi.mock('next/navigation', () => ({ redirect: m.redirect }))
vi.mock('@/lib/auth', () => ({ requirePage: m.tab, requirePermission: m.key }))
vi.mock('@/lib/system-health/watch', () => ({ readWatch: m.read, WATCH_PAGE: 'https://watch.example/status' }))
vi.mock('./_components/SystemHealthView', () => ({ default: () => null }))

import SystemHealthPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  m.order.length = 0
  m.tab.mockImplementation(async (page: string) => void m.order.push(`tab ${page}`))
  m.key.mockImplementation(async (key: string) => { m.order.push(`key ${key}`); return { id: 'u' } })
  m.read.mockImplementation(async () => { m.order.push('watch'); return { at: 1, state: 'silent' } })
})

describe('the System Health page', () => {
  it('asks the tab, then the key, and only then the watch, once', async () => {
    const page = await SystemHealthPage()
    expect(m.order).toEqual(['tab /system-health', 'key system_health', 'watch'])
    expect(page.props).toEqual({ reading: { at: 1, state: 'silent' }, watchPage: 'https://watch.example/status' })
  })

  it('without the tab or the key, and while viewing as somebody, the watch is not asked', async () => {
    m.tab.mockRejectedValueOnce(new Error('redirect /dashboard'))
    await expect(SystemHealthPage()).rejects.toThrow('redirect /dashboard')
    m.key.mockRejectedValueOnce(new Error('redirect /dashboard'))
    await expect(SystemHealthPage()).rejects.toThrow('redirect /dashboard')
    m.key.mockResolvedValueOnce({ id: 'u', viewingAs: { id: 'x', name: 'X' } })
    await expect(SystemHealthPage()).rejects.toThrow('redirect /dashboard')
    expect(m.read).not.toHaveBeenCalled()
  })
})
