import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { hydratesLater } from '@/test/hydrates'

// Comm Cal for IR and DC (2026-12-25): The Conts ERP's orders of our own salespeople: what was sold and collected a month, the
// 10% claimed in two parts, and who a salesperson of that ERP is here.

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav, useSearchParams: () => new URLSearchParams() }))
vi.mock('../../cutover-actions', () => ({ setFirstPaidMonth: vi.fn(), clearFirstPaidMonth: vi.fn() }))
vi.mock('../../link-actions', () => ({ linkErpKey: vi.fn(), setErpFeedWindow: vi.fn(), unlinkErpKey: vi.fn() }))
vi.mock('../../sync-actions', () => ({ ignoreErpAgent: vi.fn(), matchErpSalesperson: vi.fn(), replayHeldErpEvents: vi.fn(), unignoreErpAgent: vi.fn() }))
vi.mock('@/lib/nav-warm', () => ({ warmOnIntent: vi.fn(), cancelWarmIntent: vi.fn() }))
const act = vi.hoisted(() => ({ updateContsOrders: vi.fn(), answerContsSalesperson: vi.fn(), saveContsTerms: vi.fn(), recordContsClaim: vi.fn(), takeBackContsClaim: vi.fn() }))
vi.mock('../../conts-actions', () => act)
const toast = vi.hoisted(() => ({ flash: vi.fn(), FLASH_LONG: 8000 }))
vi.mock('@/components/hrv/toast', () => toast)

import CommCalBody, { type CommCalData, type CommCalTab } from './CommCalBody'
import type { ContsOrder } from '@/lib/commission/conts-orders'
import type { ContsView } from '../../_lib/conts-orders'

const order = (docNo: string, over: Partial<ContsOrder> = {}): ContsOrder => ({
  docNo, date: '2026-11-08', status: 'CONFIRMED', customer: `CUSTOMER ${docNo}`, project: '', salesperson: 'ADA', total: 100000, paid: 0, balance: 100000, batches: { count: 4, received: 0, first: { label: '1ST PAYMENT', amount: 30000, paid: 0, waiting: 0 } }, firstPaidOn: null, fullyPaidOn: null,
  state: 'written', note: null, companyGuessed: false, orderId: `bill-${docNo}`, month: '2026-11-01', counts: true, takenOut: false, claimed: 0, whole: 10000, first: 5000, open: 0, part: null, ...over,
})
const view = (over: Partial<ContsView> = {}): ContsView => ({
  feed: { side: 'conts', company: 'The Cont', billPct: 0.1, firstPart: 0.5, fromDate: '2026-09-01', updatedAt: '2026-12-25T00:00:00Z', updatedByName: null },
  sync: { running: false, finishedAt: new Date(Date.now() - 3 * 60_000).toISOString(), failedAt: null, error: null, orders: 4, unnamed: 2 },
  people: [
    { erpId: 'e-ada', name: 'Ada', active: true, orders: 4, staffId: 's-ada', staffName: 'ADA', matchedBy: 'email', notOurs: false, decidedByName: null },
    { erpId: 'e-ben', name: 'Ben Ooi', active: true, orders: 2, staffId: null, staffName: null, matchedBy: null, notOurs: false, decidedByName: null },
    { erpId: 'e-out', name: 'Outsider', active: true, orders: 9, staffId: null, staffName: null, matchedBy: null, notOurs: true, decidedByName: 'HR' },
  ],
  orders: [
    order('SO-1', { paid: 30000, balance: 70000, batches: { count: 4, received: 1, first: { label: '1ST PAYMENT', amount: 30000, paid: 30000, waiting: 0 } }, firstPaidOn: '2026-11-10', open: 5000, part: 'first' }),
    order('SO-2', { paid: 100000, balance: 0, firstPaidOn: '2026-11-10', fullyPaidOn: '2026-12-02', claimed: 5000, open: 5000, part: 'balance' }),
    order('SO-3'),
    order('SO-4', { counts: false, state: 'out', note: 'Cancelled in the ERP', claimed: 5000, open: -5000, part: 'back' }),
  ],
  claims: [{ id: 'c1', on: '2026-11-30', invoiceNo: 'INV-1', note: null, total: 10000, byName: 'HR', cancelledAt: null, cancelledByName: null, lines: [
    { docNo: 'SO-2', part: 'first', sales: 100000, billPct: 0.1, amount: 5000 }, { docNo: 'SO-4', part: 'first', sales: 100000, billPct: 0.1, amount: 5000 }] }],
  connected: true, staff: [{ id: '00000000-0000-4000-8000-000000000001', name: 'BEN', code: 'HV001' }], suggested: {}, ...over,
})
const data = (over: Partial<CommCalData> = {}): CommCalData => ({
  sub: { id: 'sub-ir', name: 'IR', slug: 'ir', schemeId: 's' }, cutover: null, settledRange: null, link: null, sync: null, conts: view(), canManage: true, canEdit: true,
  months: [
    { period: '2026-11-01', label: 'November 2026', href: '/revenue/ir/2026-11-01', orders: 3, unmatched: 0, run: null, claims: 0, source: { tone: 'info', text: '', file: null }, conts: { orders: 3, sales: 300000, collected: 130000, share: 30000, held: 1 } },
    { period: '2026-10-01', label: 'October 2026', href: '/revenue/ir/2026-10-01', orders: 1, unmatched: 0, run: { status: 'applied', total: 900 }, claims: 0, source: { tone: 'info', text: '', file: null }, conts: { orders: 1, sales: 50000.5, collected: 0, share: 5000.05, held: 0 } },
  ],
  cards: [{ label: 'Salespeople to match', value: '1', note: 'The Conts ERP', icon: 'people', tone: 'danger', opensSource: true }], ...over,
})
const show = (tab: CommCalTab = 'months', over: Partial<CommCalData> = {}) => render(<CommCalBody data={data(over)} tab={tab} />)

beforeEach(() => vi.clearAllMocks())

describe('IR’s months, from The Conts ERP', () => {
  it('say what was sold, collected and billed, with a total, and no Houzs feed', () => {
    show()
    const table = screen.getByRole('table', { name: 'Months with sales data' })
    expect(within(table).getAllByRole('columnheader').map(c => c.textContent)).toEqual(['Month', 'Orders', 'Total sales', 'Collected', '10% of sales', 'Run', 'Commission'])
    expect(within(table).getByRole('row', { name: /^Total/ })).toHaveTextContent('Total4350,000.50130,000.0035,000.05900.00')
    expect(screen.queryByText(/ERP receiving|ERP linked/)).toBeNull()
    expect(screen.getByText('updated 3 min ago')).toBeInTheDocument()
    fireEvent.click(within(table).getByRole('row', { name: /November 2026/ }))
    expect(nav.push).toHaveBeenCalledWith('/revenue/ir/2026-11-01')
  })
  it('are taken over by the browser as the server drew them, though the clock moved on', async () => {
    const conts = view({ sync: { ...view().sync, finishedAt: '2026-12-26T06:39:11Z' } })
    expect(await hydratesLater(<CommCalBody data={data({ conts })} tab="months" />, '2026-12-26T06:40:00Z', 3)).toEqual({ html: expect.stringContaining('updated 49 s ago'), broken: [] })
  })
  it('open the drawer from what is held, never the month', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: '1 held' }))
    expect([screen.getByRole('dialog').textContent?.includes('The Conts ERP'), nav.push.mock.calls.length]).toEqual([true, 0])
  })
  it('are read again with Update now, and say what came of it', async () => {
    act.updateContsOrders.mockResolvedValueOnce({ ok: true, data: { orders: 4, changed: 2, gone: 0, held: 0 } }).mockResolvedValueOnce({ ok: true, data: { orders: 4, changed: 0, gone: 1, held: 0 } }).mockResolvedValueOnce({ ok: true, data: null }).mockResolvedValueOnce({ ok: false, reason: 'The Conts ERP did not answer. Try again.' })
    show()
    for (const [said, ms] of [['2 orders changed', undefined], ['1 order changed', undefined], ['An update is running already', undefined], ['The Conts ERP did not answer. Try again.', 8000]] as const) {
      fireEvent.click(screen.getByRole('button', { name: 'Update now' }))
      await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(said, ms))
      await screen.findByRole('button', { name: 'Update now' })
    }
    expect(nav.refresh).toHaveBeenCalledTimes(4)
  })
  it('say when the ERP has not answered for a while, and offer no update to a reader', () => {
    show('months', { canEdit: false, conts: view({ sync: { ...view().sync, finishedAt: new Date(Date.now() - 2 * 3600_000).toISOString(), error: 'The Conts ERP did not answer.' } }) })
    expect(screen.getByText('updated 2 h ago')).toHaveAttribute('title', 'The Conts ERP did not answer.')
    expect(screen.queryByRole('button', { name: 'Update now' })).toBeNull()
  })
  it('have Claims in the Tally’s place, with how many orders are due', () => {
    show()
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Months2', 'Claims3'])
    fireEvent.click(screen.getByRole('tab', { name: /Claims/ }))
    expect(nav.push).toHaveBeenCalledWith('/revenue/ir?tab=claims')
  })
})

describe('Claims', () => {
  const table = () => screen.getByRole('table', { name: 'Sales orders' })
  it('opens on what may be claimed: each order with its two payments', () => {
    show('claims')
    const rows = within(table()).getAllByRole('row').slice(1, -1).map(r => r.textContent)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatch(/SO-1.*100,000\.0030,000\.0030%5,000\.00Claim now5,000\.001 of 4 paid/)
    expect(rows[1]).toMatch(/SO-2.*5,000\.00Claimed · 30 Nov5,000\.00Claim now/)
    expect(within(table()).getAllByText('Claim now')[0]).toHaveAttribute('title', 'Paid 10 Nov 2026')
    expect(rows[2]).toMatch(/SO-4.*\(5,000\.00\)To give backCancelled in the ERP/)
    fireEvent.click(screen.getByRole('button', { name: /Waiting for payment 1$/ }))
    expect(within(table()).getAllByRole('row').slice(1, -1).map(r => r.textContent)).toEqual([expect.stringMatching(/SO-3.*Not paid yet.*0 of 4 paid/)])
    // Claimed: every order with something claimed on it, as the card's figure adds up.
    fireEvent.click(screen.getByRole('button', { name: /^Claimed 2$/ }))
    expect(within(table()).getAllByRole('row').slice(1, -1).map(r => /SO-\d/.exec(r.textContent!)![0])).toEqual(['SO-2', 'SO-4'])
  })
  it('says what an order waits for: its terms, its money, or the ERP’s finance', () => {
    const first = (paid: number, waiting: number) => ({ count: 4, received: 0, first: { label: '1ST PAYMENT', amount: 30000, paid, waiting } })
    show('claims', { conts: view({ orders: [order('SO-5', { batches: null, paid: 8386 }), order('SO-6', { batches: first(12000, 0), paid: 12000 }), order('SO-7', { batches: first(12000, 18000), paid: 30000 })] }) })
    const chip = (no: string, word: string) => within(within(table()).getByRole('row', { name: new RegExp(no) })).getByText(word)
    expect(chip('SO-5', 'No payment terms')).toBeInTheDocument()
    expect(chip('SO-6', 'Part paid')).toHaveAttribute('title', '1ST PAYMENT RM 30,000.00 · RM 12,000.00 paid')
    expect(chip('SO-7', 'Finance to confirm')).toHaveAttribute('title', '1ST PAYMENT RM 30,000.00 · RM 12,000.00 paid · RM 18,000.00 for finance to confirm')
    expect(screen.getByText('1 order with no payment terms')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Claim \d/ })).toBeNull()
  })
  it('claims everything due, or only what is ticked, at the figures shown', async () => {
    act.recordContsClaim.mockResolvedValue({ ok: true, data: 'c2' })
    show('claims')
    expect(screen.getByRole('button', { name: /^Claim 3 orders · RM 5,000\.00/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick SO-1' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick SO-2' }))
    fireEvent.click(screen.getByRole('button', { name: /^Claim 2 orders · RM 10,000\.00/ }))
    const form = screen.getByRole('dialog', { name: 'Record a claim' })
    expect(form).toHaveTextContent('First paymentRM 5,000.00 · 1 orderLast paymentRM 5,000.00 · 1 orderTotalRM 10,000.00')
    fireEvent.change(within(form).getByLabelText('Claimed on'), { target: { value: '2026-12-26' } })
    fireEvent.change(within(form).getByLabelText('Invoice no. (optional)'), { target: { value: 'INV-2' } })
    fireEvent.submit(form.querySelector('form')!)
    await waitFor(() => expect(act.recordContsClaim).toHaveBeenCalledWith('sub-ir', ['SO-1', 'SO-2'], 10000, '2026-12-26', 'INV-2', ''))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
  it('never claims an order that was not ticked, though another PC claimed the ticked one meanwhile', async () => {
    act.recordContsClaim.mockResolvedValue({ ok: false, reason: 'These orders changed since you opened the page. Check the figures and try again.' })
    const { rerender } = show('claims')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick SO-1' }))
    fireEvent.click(screen.getByRole('button', { name: /^Claim 1 order · RM 5,000\.00/ }))
    fireEvent.submit(screen.getByRole('dialog').querySelector('form')!)
    await screen.findByRole('alert')
    rerender(<CommCalBody data={data({ conts: view({ orders: view().orders.map(o => (o.docNo === 'SO-1' ? { ...o, open: 0, part: null, claimed: 5000 } : o)) }) })} tab="claims" />)
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Record claim' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^Claim \d/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear 1 ticked' }))
    expect(screen.getByRole('button', { name: /^Claim 2 orders/ })).toBeInTheDocument()
  })
  it('keeps the window open with the reason when the figures moved', async () => {
    act.recordContsClaim.mockResolvedValue({ ok: false, reason: 'These orders changed since you opened the page. Check the figures and try again.' })
    show('claims')
    fireEvent.click(screen.getByRole('button', { name: /^Claim 3 orders/ }))
    fireEvent.submit(screen.getByRole('dialog').querySelector('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent('changed since you opened the page')
    expect(nav.refresh).toHaveBeenCalled()
  })
  it('opens an order’s bill from its row, never from its tick', () => {
    show('claims')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick SO-1' }))
    expect(nav.push).not.toHaveBeenCalled()
    fireEvent.click(within(table()).getByRole('row', { name: /SO-1/ }))
    expect(nav.push).toHaveBeenCalledWith('/revenue/ir/2026-11-01/orders/bill-SO-1')
  })
  it('takes a recorded claim back, once asked', async () => {
    act.takeBackContsClaim.mockResolvedValue({ ok: true, data: null })
    window.confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    show('claims')
    fireEvent.click(within(screen.getByRole('table', { name: 'Claims' })).getByRole('row', { name: /INV-1/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('SO-2 CUSTOMER SO-2First payment · 10% of 100,000.005,000.00')
    fireEvent.click(screen.getByRole('button', { name: 'Take back' }))
    expect(act.takeBackContsClaim).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Take back' }))
    await waitFor(() => expect(act.takeBackContsClaim).toHaveBeenCalledWith('c1'))
  })
  it('is read-only for somebody who may only read', () => {
    show('claims', { canEdit: false })
    expect([screen.queryAllByRole('checkbox').length, screen.queryByRole('button', { name: /^Claim \d/ })]).toEqual([0, null])
    fireEvent.click(within(screen.getByRole('table', { name: 'Claims' })).getByRole('row', { name: /INV-1/ }))
    expect(screen.queryByRole('button', { name: 'Take back' })).toBeNull()
  })
})

describe('Data source › The Conts ERP', () => {
  const open = (over: Partial<CommCalData> = {}) => { show('months', over); fireEvent.click(screen.getByRole('button', { name: /Data source/ })); return screen.getByRole('dialog') }
  it('says who is billed what, and who sells there', () => {
    const drawer = open()
    for (const words of ['Bill toThe Cont', 'Billed10% of total sales', 'At the first payment50%', 'Orders from01 Sep 2026', 'Who are they? · 1', 'Our team · 1', 'Not ours · 1', 'No salesperson in the ERP2 orders']) expect(drawer).toHaveTextContent(words)
  })
  it('matches somebody, or says they are not ours', async () => {
    act.answerContsSalesperson.mockResolvedValue({ ok: true, data: null })
    const drawer = open()
    fireEvent.change(within(drawer).getByLabelText('Who is Ben Ooi'), { target: { value: '00000000-0000-4000-8000-000000000001' } })
    fireEvent.submit(within(drawer).getByRole('button', { name: 'Match' }).closest('form')!)
    await waitFor(() => expect(act.answerContsSalesperson).toHaveBeenCalledWith('e-ben', '00000000-0000-4000-8000-000000000001', false))
    await waitFor(() => expect(within(drawer).getByRole('button', { name: 'Not ours' })).toBeEnabled())
    fireEvent.click(within(drawer).getByRole('button', { name: 'Not ours' }))
    await waitFor(() => expect(act.answerContsSalesperson).toHaveBeenLastCalledWith('e-ben', null, true))
  })
  it('changes who somebody of ours is in one step, their bills left where they are until then', async () => {
    act.answerContsSalesperson.mockResolvedValue({ ok: true, data: null })
    const drawer = open()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Change: Ada' }))
    expect(act.answerContsSalesperson).not.toHaveBeenCalled()
    expect(within(drawer).getByLabelText('Who is Ada')).toHaveValue('s-ada')
    fireEvent.change(within(drawer).getByLabelText('Who is Ada'), { target: { value: '00000000-0000-4000-8000-000000000001' } })
    fireEvent.submit(within(drawer).getByLabelText('Who is Ada').closest('form')!)
    await waitFor(() => expect(act.answerContsSalesperson.mock.calls).toEqual([['e-ada', '00000000-0000-4000-8000-000000000001', false]]))
  })
  it('names what came in after its month was settled by hand', () => {
    expect(open({ conts: view({ orders: [order('SO-9', { note: 'November 2026 was settled by hand: its commission is not paid here' })] }) })).toHaveTextContent('To pay by hand · 1SO-9 ADA · November 2026 was settled by hand')
  })
  it('changes the terms for whoever may manage Revenue', async () => {
    act.saveContsTerms.mockResolvedValue({ ok: true, data: null })
    const drawer = open()
    fireEvent.click(within(drawer).getByRole('button', { name: 'Change', hidden: false }))
    fireEvent.change(within(drawer).getByLabelText('Billed, % of total sales'), { target: { value: '12' } })
    fireEvent.submit(within(drawer).getByLabelText('Orders from').closest('form')!)
    await waitFor(() => expect(act.saveContsTerms).toHaveBeenCalledWith('sub-ir', 0.12, 0.5, '2026-09-01'))
  })
  it('shows a reader the same, with nothing to press', () => {
    const drawer = open({ canEdit: false, canManage: false })
    expect(within(drawer).queryAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Close'])
  })
})
