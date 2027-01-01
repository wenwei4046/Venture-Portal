import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import type { User } from '@/types'

// The number beside Payment request in Finance's and the Principal's menu: how many requests wait for Finance's voucher
// (2026-11-03), only where the account sees the row. Counted by the database since 2027-01-02 and asked once a minute at most,
// or as something was written; until then the page's whole list was read, through a Server Action, with every page opened.

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), pathname: '/payments', hideRequests: false, landed: new Set<() => void>() }))
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/writes-watch', () => ({
  onWriteLanded: (f: () => void) => {
    mocks.landed.add(f)
    return () => mocks.landed.delete(f)
  },
}))
// The account menu's windows call the account's server actions; nothing here opens them.
vi.mock('./AccountMenu', () => ({ AccountMenu: () => null, ChangePasswordDialog: () => null, SignOutDialog: () => null }))
vi.mock('./ViewSidebar', () => ({
  default: (p: { counts?: Record<string, number> }) => <div data-testid="counts">{JSON.stringify(p.counts ?? null)}</div>,
}))
vi.mock('./hr-nav', async (orig) => {
  const real = await orig<typeof import('./hr-nav')>()
  return {
    ...real,
    // Every row shows, as for an account with every tab — less Payment request where a test takes it away.
    visibleHrNav: (sections: import('./hr-nav').HrNavSection[]) =>
      sections.map((s) => ({ ...s, roman: null, items: s.items.filter((i) => !(mocks.hideRequests && i.key === 'payment-requests')) })),
  }
})

import FinSidebar from './FinSidebar'

const user = { id: 'u', role: 'finance', name: 'Finance', email: 'f@x', permissions: ['treasury'] } as unknown as User
const navData = { revenueSubDepts: [] } as unknown as Parameters<typeof FinSidebar>[0]['navData']
const menu = (who: User = user) => <FinSidebar user={who} navData={navData} initialCollapsed={false} />
const settled = () => act(async () => undefined)
const number = () => screen.getByTestId('counts').textContent

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-02T10:00:00+08:00') })
  mocks.rpc.mockReset()
  mocks.landed.clear()
  mocks.pathname = '/payments'
  mocks.hideRequests = false
})
afterEach(() => vi.useRealTimers())

describe('the number beside Payment request', () => {
  it('is asked once as the menu is drawn: one count, payroll in it only for whoever sees payroll', async () => {
    mocks.rpc.mockResolvedValue({ data: 3, error: null })
    const { unmount } = render(menu())
    await settled()
    expect(number()).toBe('{"payment-requests":3}')
    expect(mocks.rpc.mock.calls).toEqual([['finance_requests_waiting', { p_payroll: false }]])
    unmount()
    render(menu({ ...user, permissions: ['treasury', 'payroll_payouts'] } as User))
    await settled()
    expect(mocks.rpc).toHaveBeenLastCalledWith('finance_requests_waiting', { p_payroll: true })
  })

  it('page after page asks nothing more within the minute; the first page opened after it does', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: 2, error: null }).mockResolvedValueOnce({ data: 0, error: null })
    const { rerender } = render(menu())
    await settled()
    for (const path of ['/receipts', '/invoices', '/payments/abc']) {
      vi.advanceTimersByTime(15_000)
      mocks.pathname = path
      rerender(menu())
      await settled()
    }
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(number()).toBe('{"payment-requests":2}')
    vi.advanceTimersByTime(15_000)
    mocks.pathname = '/statements'
    rerender(menu())
    await settled()
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
    expect(number()).toBe('null')
  })

  it('a voucher raised takes one off at once, on the page it was raised from', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: 2, error: null }).mockResolvedValueOnce({ data: 1, error: null })
    const { unmount } = render(menu())
    await settled()
    act(() => mocks.landed.forEach((f) => f()))
    await settled()
    expect(number()).toBe('{"payment-requests":1}')
    unmount()
    expect(mocks.landed.size).toBe(0)
  })

  it('an answer overtaken by a later one is dropped', async () => {
    let late: (v: unknown) => void = () => undefined
    mocks.rpc.mockReturnValueOnce(new Promise((r) => (late = r))).mockResolvedValueOnce({ data: 1, error: null })
    render(menu())
    act(() => mocks.landed.forEach((f) => f()))
    await settled()
    await act(async () => late({ data: 2, error: null }))
    expect(number()).toBe('{"payment-requests":1}')
  })

  it('shows nothing when it could not be counted, rather than an error', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'connection reset' } })
    render(menu())
    await settled()
    expect(number()).toBe('null')
  })

  it('is not asked where the account does not see the row, after a write neither', async () => {
    mocks.hideRequests = true
    render(menu())
    await settled()
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.landed.size).toBe(0)
  })
})
