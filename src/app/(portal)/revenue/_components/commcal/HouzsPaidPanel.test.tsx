import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

// Comm Cal › Tally › By sales order (2026-12-24): each order beside what Houzs really paid on it.

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: nav.push }) }))

import HouzsPaidPanel from './HouzsPaidPanel'
import type { HouzsPaidRow, HouzsPaidView } from '@/lib/commission/houzs-paid'

const row = (orderNo: string, over: Partial<HouzsPaidRow>): HouzsPaidRow => ({
  key: orderNo, orderNo, refNo: null, salesperson: 'ANTHONY', soDate: '2026-09-10', brandName: 'Akemi', bill: { orderId: orderNo, saleMonth: '2026-09-01' },
  dueMonth: '2026-09-01', fairDate: '2026-08-30', ours: { state: 'paid', month: '2026-08-01' }, carry: null, expected: 140, paid: 0, payments: [], state: 'unpaid', note: null, ...over,
})
const VIEW: HouzsPaidView = {
  snapshotAt: '2026-12-24T00:00:00Z',
  rows: [
    row('HC-SO-2609-001', { state: 'paid', paid: 140, payments: [{ month: '2026-09-01', amount: 180 }, { month: '2026-11-01', amount: -40 }] }),
    row('HC-SO-2609-002', { carry: 'we_first' }),
    row('HC-SO-2609-003', { state: 'excluded', note: 'Old Bill' }),
    row('HC-SO-000804', { state: 'extra', bill: null, fairDate: null, ours: null, expected: null, dueMonth: null, soDate: null, paid: 70, payments: [{ month: '2026-11-01', amount: 70 }], note: 'Not on Comm Cal' }),
  ],
  months: [{ month: '2026-09-01', invoices: [{ no: 'HC-API-2610-034', status: 'PAID' }], invoiced: 233677.54, listed: 229241.1 }],
}
const table = () => screen.getByRole('table', { name: 'Sales orders' })
const line = (no: string) => within(table()).getByText(no).closest('[role=row]') as HTMLElement

beforeEach(() => vi.clearAllMocks())

describe('Comm Cal › Tally › By sales order', () => {
  it('says so while the ERP has sent nothing', () => {
    render(<HouzsPaidPanel view={null} sub="fair" />)
    expect(screen.getByText('Houzs has not sent its commission record yet.')).toBeInTheDocument()
  })

  it('lists each order with what was paid, in which months, and why not', () => {
    render(<HouzsPaidPanel view={VIEW} sub="fair" />)
    expect(line('HC-SO-2609-001')).toHaveTextContent('Sep 2026 · 180.00')
    expect(line('HC-SO-2609-001')).toHaveTextContent('Nov 2026 · (40.00)')
    expect(line('HC-SO-2609-002')).toHaveTextContent('Not paid')
    expect(line('HC-SO-2609-003')).toHaveTextContent('Old Bill')
    expect(screen.getByRole('group', { name: 'Houzs paid' })).toHaveTextContent('210.00')
  })

  it('filters by status and month; a month picked sums what that month paid', () => {
    render(<HouzsPaidPanel view={VIEW} sub="fair" />)
    fireEvent.click(screen.getByRole('button', { name: /^Not paid 1$/ }))
    expect(within(table()).queryByText('HC-SO-2609-001')).toBeNull()
    expect(line('HC-SO-2609-002')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: "Houzs's month" }), { target: { value: '2026-11-01' } })
    expect(screen.getByRole('group', { name: 'Houzs paid' })).toHaveTextContent('30.00')
  })

  it('says which month each side pays in, and lists what one side is still waiting for', () => {
    render(<HouzsPaidPanel view={VIEW} sub="fair" />)
    expect(line('HC-SO-2609-002')).toHaveTextContent('Houzs · Sep 2026')
    expect(line('HC-SO-2609-002')).toHaveTextContent('30 Aug 2026We paid Aug 2026')
    fireEvent.click(screen.getByRole('button', { name: /^We paid, Houzs has not 1$/ }))
    expect(line('HC-SO-2609-002')).toBeInTheDocument()
    expect(within(table()).queryByText('HC-SO-2609-003')).toBeNull()
  })

  it('opens a bill of ours, and nothing for an order the portal does not hold', () => {
    render(<HouzsPaidPanel view={VIEW} sub="fair" />)
    fireEvent.click(line('HC-SO-000804'))
    expect(nav.push).not.toHaveBeenCalled()
    fireEvent.click(line('HC-SO-2609-002'))
    expect(nav.push).toHaveBeenCalledWith(expect.stringContaining('/revenue/fair/2026-09'))
  })

  it('stands the invoice beside what its orders add up to', () => {
    render(<HouzsPaidPanel view={VIEW} sub="fair" />)
    const invoices = screen.getByRole('table', { name: 'Commission invoices' })
    expect(invoices).toHaveTextContent('HC-API-2610-034')
    expect(invoices).toHaveTextContent('4,436.44')
  })
})
