import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/storage/stage', () => import('@/test/stage-in-place'))
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ClaimQueueRow } from '@/lib/claim-requests'
import type { PayrollRequestLine } from '@/lib/fin-app/payroll-requests-model'
import type { PaymentRequestsRead } from '../_lib/requests-read'
import { parseRequest, type PaymentRequest } from '@/lib/payment-requests/model'
import { claimRow, payrollRow, requestDepartments, sortRequests, staffRequestRow } from '../_lib/requests-model'

// Payments › Payment request (2026-10-29, PR ①): Payment voucher's hub with what is sent to be paid — the cards pick
// the list (All, Payroll, every department), a row opens its drawer, a right-click its menu; a member's claim goes
// back to HR only with a reason, and only for an account that may send back.

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(), flash: vi.fn(), returnClaim: vi.fn(), openInvoice: vi.fn(), raise: vi.fn(),
  reject: vi.fn(), forPv: vi.fn(), createPv: vi.fn(), openCreate: vi.fn(), openFile: vi.fn(),
  rejectMany: vi.fn(), forPvs: vi.fn(), together: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: mocks.refresh }) }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }), upsert: async () => ({ error: null }), delete: () => ({ eq: async () => ({ error: null }) }) }
      return q
    },
  }),
}))
vi.mock('@/components/hrv/toast', async (orig) => ({ ...(await orig<object>()), flash: mocks.flash }))
vi.mock('../actions', () => ({
  returnMemberClaim: mocks.returnClaim, openMemberClaimInvoice: mocks.openInvoice,
  rejectPaymentRequest: mocks.reject, openRequestsForPv: mocks.forPv,
  rejectPaymentRequests: mocks.rejectMany, openRequestsForPvs: mocks.forPvs,
}))
vi.mock('../../actions', () => ({ createPaymentForRequests: mocks.createPv, createPaymentFromDialog: vi.fn(), submitPaymentsTogether: mocks.together }))
vi.mock('../../create-actions', () => ({ openCreatePayment: mocks.openCreate }))
vi.mock('@/lib/payment-requests/actions', () => ({ openRequestFile: mocks.openFile }))
vi.mock('@/app/(portal)/payments/claim-requests/actions', () => ({ raiseClaimVoucher: mocks.raise }))
vi.mock('@/app/(portal)/payments/payroll-requests/actions', () => ({ generatePvFromRequestInWords: vi.fn(), sendBackPayrollInWords: vi.fn() }))
vi.mock('../../_components/VoucherDrawer', () => ({ VoucherDrawer: ({ id }: { id: string | null }) => (id ? <div data-testid="voucher">{id}</div> : null) }))

import RequestsHub from './RequestsHub'

const DEPTS = requestDepartments([
  { id: 'hr', name: 'HR', segmentKey: 'hr', isInternal: false },
  { id: 'mk', name: 'Marketing', segmentKey: 'marketing', isInternal: false },
  { id: 'rev', name: 'Revenue Department', segmentKey: 'revenue_department', isInternal: false },
])
const claim = (over: Partial<ClaimQueueRow>): ClaimQueueRow => ({
  claimId: '11111111-1111-4111-8111-111111111111',
  claimType: 'benefit',
  claimantName: 'LUCAS',
  department: 'Revenue Department',
  amount: 100,
  description: 'Outstation · Johor',
  sourcePool: 'venture_pool',
  requestNo: 'RQ-2610-008',
  approvedByName: 'LI SEAN',
  approvedAt: '2026-10-26T02:00:00Z',
  voucherId: null,
  voucherNo: null,
  voucherStatus: null,
  ...over,
})
const PAYROLL: PayrollRequestLine = {
  id: 'p1', label: 'October 2026', sub: 'Batch #1 · HR 5', value: '98,450.20', amount: 98450.2, committed: 0, remaining: 98450.2,
  isDirector: false, batchId: 'b1', period: '2026-10-01', requested: 'HR Manager · 29 Oct 10:00',
  pools: [{ pool_key: 'dept_pool_hr', dept_name: 'HR', label: 'HR', required: 98450.2, pool_balance: 120000, committed: 0, remaining: 98450.2 }],
  pendingPvs: [], canSendBack: true,
}

const data = (over: Partial<PaymentRequestsRead> = {}): PaymentRequestsRead => ({
  rows: sortRequests([
    claimRow(claim({}), DEPTS),
    claimRow(claim({ claimId: '22222222-2222-4222-8222-222222222222', claimantName: 'AMIR', amount: 50, requestNo: 'RQ-2610-002', voucherId: 'v-7', voucherNo: 'HV-PV-202610-0007', voucherStatus: 'pending_approval' }), DEPTS),
    payrollRow(PAYROLL, { requested_at: '2026-10-29T02:00:00Z', requested_by_name: 'HR Manager' }),
  ]),
  departments: DEPTS,
  banks: [{ id: 'b-hl', bank_name: 'Hong Leong Bank', current_balance: 50000, gl_account_code: '3000' }],
  seesPayroll: true,
  today: '2026-10-29',
  can: { pay: true, sendBack: true },
  canSetDefault: true,
  ...over,
})
const names = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))
const draw = async (over: Partial<PaymentRequestsRead> = {}) => {
  render(<RequestsHub data={data(over)} />)
  await act(async () => undefined)
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/payments/requests')
})

describe('the hub', () => {
  it('says Daily · Payments › Payment request, what waits for Finance, and a card for All, Payroll and every department', async () => {
    await draw()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Payment request')
    expect(screen.getByText('Waiting for you · 2 requests')).toBeInTheDocument()
    expect(screen.getByText('RM 98,550.20')).toBeInTheDocument()
    for (const card of [/^All requests/, /^Payroll/, /^HR/, /^Marketing/, /^Revenue Department/]) expect(screen.getByRole('button', { name: card })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^All requests/ })).toHaveAttribute('aria-pressed', 'true')
    expect(names()).toHaveLength(3)
  })

  it('a department’s card lists its own, and the URL keeps it', async () => {
    await draw()
    fireEvent.click(screen.getByRole('button', { name: /^Revenue Department/ }))
    expect(names().map((cells) => cells.find((c) => c === 'LUCAS' || c === 'AMIR'))).toEqual(['LUCAS', 'AMIR'])
    expect(window.location.search).toBe('?card=dept%3Arev')
    fireEvent.click(screen.getByRole('button', { name: /^HR/ }))
    expect(screen.getByText('No requests here.')).toBeInTheDocument()
  })

  it('without Payroll payouts, no Payroll card', async () => {
    await draw({ seesPayroll: false, rows: data().rows.filter((r) => r.source !== 'payroll') })
    expect(screen.queryByRole('button', { name: /^Payroll/ })).toBeNull()
  })
})

describe('a row’s menu and drawer', () => {
  it('a claim waiting for a PV: Create PV and Return to HR…; one with a PV: Open voucher', async () => {
    await draw()
    fireEvent.contextMenu(screen.getByText('LUCAS'))
    expect(screen.getByRole('menuitem', { name: 'Create PV' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Return to HR…' })).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.contextMenu(screen.getByText('AMIR'))
    expect(screen.queryByRole('menuitem', { name: 'Create PV' })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open voucher' }))
    expect(screen.getByTestId('voucher')).toHaveTextContent('v-7')
  })

  it('a payroll: Generate PV… and Send back to HR…', async () => {
    await draw()
    fireEvent.contextMenu(screen.getByText('HR Manager'))
    expect(screen.getByRole('menuitem', { name: 'Generate PV…' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Send back to HR…' })).toBeInTheDocument()
  })

  it('an account that may not send back is offered neither Return nor Send back', async () => {
    await draw({ can: { pay: true, sendBack: false } })
    fireEvent.contextMenu(screen.getByText('LUCAS'))
    expect(screen.queryByRole('menuitem', { name: 'Return to HR…' })).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByText('LUCAS'))
    expect(screen.queryByRole('button', { name: 'Return to HR…' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Create PV' })).toBeInTheDocument()
  })

  it('the drawer: the claim, its invoice, and Return to HR — only with a reason', async () => {
    mocks.returnClaim.mockResolvedValue({ ok: true })
    await draw()
    fireEvent.click(screen.getByText('LUCAS'))
    expect(screen.getByRole('dialog', { name: /LUCAS/ })).toHaveTextContent('Member claim · approved by HR')
    expect(screen.getByRole('dialog', { name: /LUCAS/ })).toHaveTextContent('HR · LI SEAN')
    fireEvent.click(screen.getByRole('button', { name: 'Return to HR…' }))
    const sheet = screen.getByRole('dialog', { name: /Return LUCAS to HR/ })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Return to HR' }))
    expect(mocks.returnClaim).not.toHaveBeenCalled()
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Say why the claim goes back to HR.')
    fireEvent.change(within(sheet).getByLabelText('Reason'), { target: { value: 'The invoice is for 2 nights' } })
    await act(async () => {
      fireEvent.click(within(sheet).getByRole('button', { name: 'Return to HR' }))
    })
    expect(mocks.returnClaim).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', 'The invoice is for 2 nights')
    expect(mocks.flash).toHaveBeenCalledWith('Returned to HR')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('the invoice opens in a new tab, or says why not', async () => {
    mocks.openInvoice.mockResolvedValueOnce({ ok: false, reason: 'This claim has no invoice — an outstation claim by road is paid by its rate.' })
    await draw()
    fireEvent.click(screen.getByText('LUCAS'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /The member’s invoice/ }))
    })
    expect(mocks.openInvoice).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111')
    expect(screen.getByRole('dialog', { name: /LUCAS/ })).toHaveTextContent('This claim has no invoice')
  })
})

const staff = (over: Record<string, unknown> = {}): PaymentRequest =>
  parseRequest({
    id: '33333333-3333-4333-8333-333333333333', requestNo: 'PRQ-2610-0002', status: 'with_finance', kind: 'claim', mine: false,
    requesterName: 'KHO WEI JIE', departmentId: 'mk', departmentName: 'Marketing', pool: 'dept_pool_marketing', billingMode: 'marketing_project',
    payToSalary: true, payeeName: 'KHO WEI JIE', payeeBank: 'Hong Leong Bank', payeeAccount: '•••• 4821', description: 'Claude · Oct',
    total: 453.79, submittedAt: '2026-10-29T02:00:00Z', createdAt: '2026-10-29T01:00:00Z', updatedAt: '2026-10-29T02:00:00Z',
    items: [{ id: 'i1', description: 'Claude · Oct', amount: 453.79 }], shares: [],
    files: [{ id: 'f1', kind: 'receipt', name: 'Receipt-2932.pdf', contentType: 'application/pdf', size: 1200 }],
    ...over,
  }) as PaymentRequest
const LI = staff({
  id: '44444444-4444-4444-8444-444444444444', requestNo: 'PRQ-2610-0001', requesterName: 'LI SEAN', departmentId: 'hr', departmentName: 'HR',
  pool: 'dept_pool_hr', payToSalary: false, payeeName: 'LI SEAN', payeeBank: 'Public Bank', payeeAccount: '•••• 0210', description: 'Canva team plan · Oct',
  total: 250, items: [{ id: 'i9', description: 'Canva team plan · Oct', amount: 250 }],
  shares: [{ id: '55555555-5555-4555-8555-555555555555', party: 'company', companyId: 'dc', companyName: 'Dream Crafter', amount: 80, billBack: null }],
})
const withStaff = (...requests: PaymentRequest[]) => ({ rows: sortRequests([...data().rows, ...requests.map((r) => staffRequestRow(r, DEPTS))]) })
const OPTIONS = {
  prefix: 'HV-PV-202610', today: '2026-10-29', companies: [], fundSources: [],
  banks: [{ id: 'bank-hl', bank_name: 'Hong Leong Bank', account_number: '123-456-7890', current_balance: 100000 }],
  accounts: [{ code: '9087', name: 'Website & Software', type: 'expense' }],
  pools: [{ value: 'venture_pool', label: 'Venture Pool' }, { value: 'dept_pool_marketing', label: 'Marketing Dept Pool' }, { value: 'dept_pool_hr', label: 'HR Dept Pool' }],
}

// PR ② (2026-10-29): the staff's own requests from the Claim page, under their department — Reject… with a reason the
// requester reads, and Create PV in today's Create payment window with the same person's open requests in it, each
// split's Bill back? answered there (the user: "我开pv 时就要确定是不是要开单了").
describe('a staff request', () => {
  it('sits under its department’s card; its drawer shows what it was for, the receipts and who is paid', async () => {
    await draw(withStaff(staff()))
    fireEvent.click(screen.getByRole('button', { name: /^Marketing/ }))
    expect(names().map((cells) => cells.find((c) => c === 'KHO WEI JIE'))).toEqual(['KHO WEI JIE'])
    fireEvent.click(screen.getByText('KHO WEI JIE'))
    const drawer = screen.getByRole('dialog', { name: /KHO WEI JIE/ })
    expect(drawer).toHaveTextContent('Pay to KHO WEI JIE')
    expect(drawer).toHaveTextContent('Receipt-2932.pdf')
    expect(drawer).toHaveTextContent('Salary account · Hong Leong Bank •••• 4821')
    expect(within(drawer).getByRole('button', { name: 'Create PV' })).toBeEnabled()
  })

  // 2026-12-27: whoever sent one may edit it until there is a voucher. Finance sees that it was, and what it was.
  it('edited after it was sent: said in the list, and in its drawer what it was → what it is, the last edit first', async () => {
    const snap = (total: number) => ({ kind: 'claim', departmentName: 'Marketing', total, payToSalary: true, payeeName: 'KHO WEI JIE', payeeBank: 'Hong Leong Bank', payeeAccount: '•••• 4821', items: [{ description: 'Claude · Oct', amount: total }], files: [{ name: 'Receipt-2932.pdf', path: 'x/r.pdf' }], byHeadcount: false, shares: [], attached: null, unattached: false })
    const one = (id: string, at: string, was: number, now: number, by: string | null = null) => ({ id, at, byName: 'KHO WEI JIE', approvedAt: by && '2026-10-29T02:30:00Z', approvedByName: by, accountChanged: false, was: snap(was), now: snap(now) })
    await draw(withStaff(staff({ edits: [one('e1', '2026-10-29T03:00:00Z', 400, 420, 'SIA JOSIAH'), one('e2', '2026-10-29T04:30:00Z', 420, 453.79)] }), LI))
    expect(names().map((cells) => cells.join(' ')).filter((x) => x.includes('Edited'))).toEqual([expect.stringContaining('Claude · Oct')])
    fireEvent.click(screen.getByText('KHO WEI JIE'))
    const drawer = screen.getByRole('dialog', { name: /KHO WEI JIE/ })
    expect(drawer.textContent!.match(/Edited · 29 Oct 2026, \d\d:\d\d · KHO WEI JIE|RM [\d.]+ → RM [\d.]+/g)).toEqual(['Edited · 29 Oct 2026, 12:30 · KHO WEI JIE', 'RM 420.00 → RM 453.79', 'Edited · 29 Oct 2026, 11:00 · KHO WEI JIE', 'RM 400.00 → RM 420.00'])
    // Whose yes the first one undid.
    expect(drawer.textContent!.match(/Had approved it/g)).toHaveLength(1)
    expect(within(drawer).getByText('SIA JOSIAH')).toBeInTheDocument()
    // The list is searched for it, too.
    fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: 'edited' } })
    expect(names()).toHaveLength(1)
  })

  it('a split’s Bill back is decided when the PV is made — the drawer says so, and Create PV is open', async () => {
    await draw(withStaff(LI))
    fireEvent.click(screen.getByText('LI SEAN'))
    const drawer = screen.getByRole('dialog', { name: /LI SEAN/ })
    expect(drawer).toHaveTextContent('Bill back: Decided when the PV is made')
    expect(within(drawer).queryByRole('button', { name: /Bill back/ })).toBeNull()
    expect(within(drawer).getByRole('button', { name: 'Create PV' })).toBeEnabled()
  })

  it('Reject… asks a reason the requester reads, then sends it back', async () => {
    mocks.reject.mockResolvedValue({ ok: true })
    await draw(withStaff(staff()))
    fireEvent.contextMenu(screen.getByText('KHO WEI JIE'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reject…' }))
    const sheet = screen.getByRole('dialog', { name: /Reject PRQ-2610-0002/ })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reject' }))
    expect(mocks.reject).not.toHaveBeenCalled()
    fireEvent.change(within(sheet).getByLabelText('Reason'), { target: { value: 'The receipt is for September' } })
    await act(async () => {
      fireEvent.click(within(sheet).getByRole('button', { name: 'Reject' }))
    })
    expect(mocks.reject).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333', 'The receipt is for September', '2026-10-29T02:00:00Z')
    expect(mocks.flash).toHaveBeenCalledWith('Rejected — back with the requester')
  })

  it('Create PV puts the same person’s open requests into one PV — today’s Create payment, filled in', async () => {
    const second = staff({ id: '66666666-6666-4666-8666-666666666666', requestNo: 'PRQ-2610-0003', description: 'Jian Ying', total: 325.79,
      submittedAt: '2026-10-29T03:00:00Z', items: [{ id: 'i2', description: 'Jian Ying', amount: 325.79 }], files: [] })
    mocks.forPv.mockResolvedValue({ ok: true, requests: [staff(), second] })
    mocks.openCreate.mockResolvedValue({
      ok: true,
      options: {
        prefix: 'HV-PV-202610', today: '2026-10-29', companies: [], fundSources: [],
        banks: [{ id: 'bank-hl', bank_name: 'Hong Leong Bank', account_number: '123-456-7890', current_balance: 100000 }],
        accounts: [{ code: '9087', name: 'Website & Software', type: 'expense' }],
        pools: [{ value: 'venture_pool', label: 'Venture Pool' }, { value: 'dept_pool_marketing', label: 'Marketing Dept Pool' }],
      },
    })
    await draw(withStaff(staff(), second))
    fireEvent.contextMenu(screen.getAllByText('KHO WEI JIE')[0])
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Create PV' }))
    })
    expect(mocks.forPv).toHaveBeenCalledWith(['33333333-3333-4333-8333-333333333333', '66666666-6666-4666-8666-666666666666'])
    const pv = screen.getByRole('dialog', { name: 'Create PV' })
    expect(within(pv).getByLabelText('Line 1 description')).toHaveValue('Claude · Oct')
    expect(within(pv).getByLabelText('Line 2 description')).toHaveValue('Jian Ying')
    expect(within(pv).getByLabelText('Line 2 amount')).toHaveValue('325.79')
    expect(pv).toHaveTextContent('Pay into Hong Leong Bank •••• 4821 · salary account')
    expect(pv).toHaveTextContent('Receipt-2932.pdf')
    expect(pv).toHaveTextContent('From the request')
    expect(within(pv).getByLabelText('Notes')).toHaveValue('From Payment request · PRQ-2610-0002, PRQ-2610-0003')
  })

  // 2026-10-29 — the user: "我开pv 时就要确定是不是要开单了". A request with a split is combined like any other; its Bill
  // back? is asked in the window, with the voucher.
  it('Create PV takes the same person’s request with a split too — its Bill back asked in the window', async () => {
    const split = staff({ id: '77777777-7777-4777-8777-777777777777', requestNo: 'PRQ-2610-0005', description: 'Canva', total: 300,
      submittedAt: '2026-10-29T04:00:00Z', items: [{ id: 'i7', description: 'Canva', amount: 300 }],
      shares: [{ id: '88888888-8888-4888-8888-888888888888', party: 'company', companyId: 'dc', companyName: 'Dream Crafter', amount: 100, billBack: null }] })
    mocks.forPv.mockResolvedValue({ ok: true, requests: [staff(), split] })
    mocks.openCreate.mockResolvedValue({ ok: false, reason: 'not read in this test' })
    await draw(withStaff(staff(), split))
    fireEvent.contextMenu(screen.getByText('Claude · Oct'))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Create PV' }))
    })
    expect(mocks.forPv).toHaveBeenCalledWith(['33333333-3333-4333-8333-333333333333', '77777777-7777-4777-8777-777777777777'])
    const pv = screen.getByRole('dialog', { name: 'Create PV' })
    const ask = within(pv).getByRole('group', { name: 'Bill back Dream Crafter?' })
    expect(within(ask).getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(ask).getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'false')
    expect(pv).toHaveTextContent('Dream Crafter · RM 100.00')
    expect(pv).toHaveTextContent('No: Marketing pays it.')
    expect(mocks.flash).not.toHaveBeenCalled()
  })
})

// 2026-12-27, the review of #1378: refused for it was edited, closed and opened again, the window still held RM 9,000 to Bright Print
// — with the version of now, and it went through. The request said RM 900 to Kapas Props.
describe('a request edited since it was read', () => {
  const ID = '99999999-9999-4999-8999-999999999999'
  const [V1, V2] = ['2026-10-29T02:00:00.111111+00:00', '2026-10-29T05:00:00.222222+00:00']
  const PRINT = { id: ID, requestNo: 'PRQ-2610-0018', requesterName: 'SIA JOSIAH', kind: 'direct_pay', payToSalary: false }
  const OLD = staff({ ...PRINT, payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: '•••• 4567', description: 'Backdrop', total: 9000, updatedAt: V1, items: [{ id: 'i1', description: 'Backdrop', amount: 9000 }] })
  const was = { kind: 'direct_pay', departmentName: 'Marketing', total: 9000, payToSalary: false, payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: '•••• 4567', items: [{ description: 'Backdrop', amount: 9000 }], files: [], byHeadcount: false, shares: [], attached: null, unattached: false }
  const now = { ...was, total: 900, payeeName: 'Kapas Props', payeeBank: 'Maybank', payeeAccount: '•••• 9877', items: [{ description: 'Small backdrop', amount: 900 }] }
  const NEW = staff({
    ...PRINT, payeeName: 'Kapas Props', payeeBank: 'Maybank', payeeAccount: '•••• 9877', description: 'Small backdrop', total: 900, updatedAt: V2, items: [{ id: 'i2', description: 'Small backdrop', amount: 900 }],
    edits: [{ id: 'e1', at: V2, byName: 'SIA JOSIAH', approvedByName: 'KHO WEI JIE', accountChanged: true, was, now }],
  })
  const CHANGED = { ok: false, stale: true, reason: 'PRQ-2610-0018 was changed since this window opened — close it and Create PV again.' }
  const page = async (r: PaymentRequest) => {
    const ui = (x: PaymentRequest) => <RequestsHub data={data(withStaff(x, LI))} />
    const drawn = render(ui(r))
    await act(async () => undefined)
    return (x: PaymentRequest) => drawn.rerender(ui(x))
  }
  const field = (win: HTMLElement, label: string) => (within(win).getByLabelText(label) as HTMLInputElement).value
  const press = async (win: HTMLElement, name: string) => { await act(async () => { fireEvent.click(within(win).getByRole('button', { name })) }) }
  beforeEach(() => mocks.openCreate.mockResolvedValue({ ok: true, options: OPTIONS }))

  it('one: refused, the list is read again; closed and opened again, the window is what the request says now — and says what it was', async () => {
    const again = await page(OLD)
    const createPv = async () => { fireEvent.contextMenu(screen.getByText('SIA JOSIAH')); await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Create PV' })) }) }
    const win = () => screen.getByRole('dialog', { name: 'Create PV' })
    mocks.forPv.mockResolvedValueOnce({ ok: true, requests: [OLD] })
    await createPv()
    expect([field(win(), 'Pay to'), field(win(), 'Line 1 amount'), win().textContent!.includes('Edited')]).toEqual(['Bright Print', '9000.00', false])
    fireEvent.change(within(win()).getByLabelText('Line 1 category'), { target: { value: '9087' } })
    mocks.createPv.mockResolvedValueOnce(CHANGED)
    await press(win(), 'Save draft')
    expect(within(win()).getByRole('alert')).toHaveTextContent('was changed since this window opened')
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    await press(win(), 'Close')
    again(NEW)
    mocks.forPv.mockResolvedValueOnce({ ok: true, requests: [NEW] })
    await createPv()
    expect([field(win(), 'Pay to'), field(win(), 'Line 1 description'), field(win(), 'Line 1 amount'), field(win(), 'Description')]).toEqual(['Kapas Props', 'Small backdrop', '900.00', 'Payment · Small backdrop'])
    expect(win()).toHaveTextContent('Pay into Maybank •••• 9877')
    for (const said of ['Edited · 29 Oct 2026, 13:00 · SIA JOSIAH', 'RM 9,000.00 → RM 900.00', 'Bright Print → Kapas Props', 'KHO WEI JIE']) expect(win()).toHaveTextContent(said)
    fireEvent.change(within(win()).getByLabelText('Line 1 category'), { target: { value: '9087' } })
    mocks.createPv.mockResolvedValueOnce({ ok: true, id: 'v', voucherNo: 'HV-PV-1', submitted: false })
    await press(win(), 'Save draft')
    const sent = mocks.createPv.mock.calls[1][0] as FormData
    expect([sent.get('payee_name'), sent.get('amount'), sent.get('payment_request_seen'), sent.get('payment_request_instead')]).toEqual(['Kapas Props', '900.00', JSON.stringify({ [ID]: V2 }), null])
  })

  it('in bulk: the same, and nothing typed over what it was is left on it', async () => {
    const again = await page(OLD)
    const tick = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Tick ${name}` }))
    const createPvs = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create PV for the ticked' })) }) }
    const win = () => screen.getByRole('dialog', { name: 'Create payments' })
    const fill = () => {
      for (const n of [1, 2]) fireEvent.change(within(win()).getByLabelText(`PV ${n} line 1 category`), { target: { value: '9087' } })
      fireEvent.click(within(within(win()).getByRole('group', { name: 'Bill back Dream Crafter?' })).getByRole('button', { name: 'No' }))
    }
    tick('SIA JOSIAH')
    tick('LI SEAN')
    mocks.forPvs.mockResolvedValueOnce({ ok: true, groups: [[LI], [OLD]], canBillBack: true })
    await createPvs()
    fill()
    fireEvent.change(within(win()).getByLabelText('PV 2 line 1 description'), { target: { value: 'Backdrop, the big one' } })
    mocks.createPv.mockResolvedValue(CHANGED)
    await press(win(), 'Save 2 drafts')
    expect([within(win()).getByRole('alert').textContent!.includes('was changed since'), mocks.refresh.mock.calls.length]).toEqual([true, 1])
    await press(win(), 'Close')
    again(NEW)
    // It was ticked as what it was: read again, it is not ticked any more.
    expect(screen.getByRole('button', { name: 'Tick SIA JOSIAH' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Tick LI SEAN' })).toHaveAttribute('aria-pressed', 'true')
    tick('SIA JOSIAH')
    mocks.forPvs.mockResolvedValueOnce({ ok: true, groups: [[LI], [NEW]], canBillBack: true })
    await createPvs()
    expect([field(win(), 'PV 2 line 1 description'), field(win(), 'PV 2 line 1 amount')]).toEqual(['Small backdrop', '900.00'])
    const block = within(win()).getByRole('region', { name: 'PV 2 · Kapas Props' })
    for (const said of ['Edited · 29 Oct 2026, 13:00 · SIA JOSIAH', 'RM 9,000.00 → RM 900.00', 'Bright Print → Kapas Props']) expect(block).toHaveTextContent(said)
    expect(within(win()).getByRole('region', { name: 'PV 1 · LI SEAN' })).not.toHaveTextContent('Edited')
    fill()
    mocks.createPv.mockClear().mockResolvedValue({ ok: true, id: 'v', voucherNo: 'HV-PV-1', submitted: false })
    await press(win(), 'Save 2 drafts')
    const sent = mocks.createPv.mock.calls[1][0] as FormData
    expect([sent.get('payee_name'), sent.get('amount'), sent.get('payment_request_seen'), sent.get('payment_request_instead')]).toEqual(['Kapas Props', '900.00', JSON.stringify({ [ID]: V2 }), null])
  })

  it('not with Finance any more when it is asked for: said, and the list is read again', async () => {
    await page(OLD)
    mocks.forPv.mockResolvedValueOnce({ ok: false, reason: 'A request is no longer waiting for Finance — reload and try again.' })
    fireEvent.contextMenu(screen.getByText('SIA JOSIAH'))
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Create PV' })) })
    expect([screen.getByRole('alert').textContent, mocks.refresh.mock.calls.length]).toEqual(['A request is no longer waiting for Finance — reload and try again.', 1])
  })

  it('Reject… goes on what was read: refused for it was edited, the list is read again and the words wait for it', async () => {
    const again = await page(OLD)
    const reject = () => { fireEvent.contextMenu(screen.getByText('SIA JOSIAH')); fireEvent.click(screen.getByRole('menuitem', { name: 'Reject…' })) }
    reject()
    const sheet = () => screen.getByRole('dialog', { name: /Reject PRQ-2610-0018/ })
    fireEvent.change(within(sheet()).getByLabelText('Reason'), { target: { value: 'It is far too big' } })
    mocks.reject.mockResolvedValueOnce({ ok: false, stale: true, reason: 'It was changed since you opened it. Please read it again.' })
    await press(sheet(), 'Reject')
    expect([mocks.reject.mock.calls[0], within(sheet()).getByRole('alert').textContent, mocks.refresh.mock.calls.length]).toEqual([[ID, 'It is far too big', V1], 'It was changed since you opened it. Please read it again.', 1])
    await press(sheet(), 'Cancel')
    again(NEW)
    reject()
    expect(field(sheet(), 'Reason')).toBe('It is far too big')
    mocks.reject.mockResolvedValueOnce({ ok: true })
    await press(sheet(), 'Reject')
    expect(mocks.reject.mock.calls[1]).toEqual([ID, 'It is far too big', V2])
  })

  it('…and several: the one that was edited stays in the window by its name, and is read again before it goes', async () => {
    const again = await page(OLD)
    for (const n of ['SIA JOSIAH', 'LI SEAN']) fireEvent.click(screen.getByRole('button', { name: `Tick ${n}` }))
    fireEvent.click(screen.getByRole('button', { name: 'Reject the ticked' }))
    const sheet = screen.getByRole('dialog', { name: 'Reject 2 requests?' })
    fireEvent.change(within(sheet).getByLabelText('Reason'), { target: { value: 'Which hall?' } })
    mocks.rejectMany.mockResolvedValueOnce({ ok: true, rejected: 0, failed: [{ id: ID, reason: 'It was changed since you opened it. Please read it again.' }, { id: LI.id, reason: 'This request is not waiting for Finance' }] })
    await press(sheet, 'Reject 2')
    expect([sheet.textContent!.includes('Not SIA JOSIAH (PRQ-2610-0018): It was changed since you opened it.'), mocks.refresh.mock.calls.length]).toEqual([true, 1])
    await press(sheet, 'Cancel')
    again(NEW)
    expect(screen.getByRole('button', { name: 'Tick SIA JOSIAH' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('a box ticked towards a PV is never ticked again by itself', async () => {
    await page(OLD)
    expect(screen.getByRole('button', { name: 'Tick SIA JOSIAH' })).toHaveAttribute('data-half-done')
  })
})

// PR ④ (2026-10-29): several at once — a staff request waiting for its PV has its box, always there (a press elsewhere
// on the row still opens its drawer), payroll and a Revenue claim say why not; the toolbar's Reject and Create PV,
// greyed until a row is ticked ("按钮换去上面", "做在格子的靠右"); one payee's in today's Create PV window, several
// payees' in Create payments, the vouchers sent together.
describe('several at once', () => {
  const KHO2 = staff({ id: '66666666-6666-4666-8666-666666666666', requestNo: 'PRQ-2610-0003', description: 'Jian Ying', total: 325.79,
    submittedAt: '2026-10-29T03:00:00Z', items: [{ id: 'i2', description: 'Jian Ying', amount: 325.79 }], files: [] })
  const bar = () => screen.getByRole('group', { name: 'Several at once' })

  it('a request waiting for its PV has its box; payroll and a Revenue claim say why not; the buttons wait for a tick', async () => {
    await draw(withStaff(staff(), LI))
    expect(bar()).toHaveTextContent('Tick requests to act on several')
    expect(screen.getByRole('button', { name: 'Reject the ticked' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Create PV for the ticked' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Tick HR Manager' }))
    expect(mocks.flash).toHaveBeenLastCalledWith('Payroll is funded one by one — open it to Generate PV.')
    fireEvent.click(screen.getByRole('button', { name: 'Tick LUCAS' }))
    expect(mocks.flash).toHaveBeenLastCalledWith('A Revenue claim is paid on its own — open it to Create PV.')
    fireEvent.click(screen.getByRole('button', { name: 'Tick KHO WEI JIE' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tick LI SEAN' }))
    expect(bar()).toHaveTextContent('2 selected · RM 703.79')
    expect(bar()).toHaveAttribute('data-on', 'true')
    expect(screen.getByRole('button', { name: 'Create PV for the ticked' })).toBeEnabled()
    // A press on the row opens its drawer, the tick kept.
    fireEvent.click(screen.getByText('LI SEAN'))
    expect(screen.getByRole('dialog', { name: /LI SEAN/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tick LI SEAN' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a payee’s open requests are tagged 2 → 1 PV, and one payee’s go to today’s Create PV window together', async () => {
    mocks.forPv.mockResolvedValue({ ok: true, requests: [staff(), KHO2] })
    mocks.openCreate.mockResolvedValue({ ok: true, options: OPTIONS })
    await draw(withStaff(staff(), KHO2, LI))
    expect(screen.getAllByText('2 → 1 PV')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Tick KHO WEI JIE' })[0])
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create PV for the ticked' }))
    })
    expect(mocks.forPv).toHaveBeenCalledWith(['33333333-3333-4333-8333-333333333333', '66666666-6666-4666-8666-666666666666'])
    expect(mocks.forPvs).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Create PV' })).toBeInTheDocument()
  })

  it('several payees: Create payments — read again, a block a PV; Submit makes each voucher, then sends them together', async () => {
    mocks.forPvs.mockResolvedValue({ ok: true, groups: [[staff()], [LI]], canBillBack: true })
    mocks.openCreate.mockResolvedValue({ ok: true, options: OPTIONS })
    mocks.createPv
      .mockResolvedValueOnce({ ok: true, id: 'pv-1', voucherNo: 'HV-PV-202610-0700', submitted: false })
      .mockResolvedValueOnce({ ok: true, id: 'pv-2', voucherNo: 'HV-PV-202610-0701', submitted: false })
    mocks.together.mockResolvedValue({ ok: true, submitted: ['pv-1', 'pv-2'], failed: [] })
    await draw(withStaff(staff(), LI))
    fireEvent.click(screen.getByRole('button', { name: 'Tick KHO WEI JIE' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tick LI SEAN' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create PV for the ticked' }))
    })
    expect(mocks.forPvs).toHaveBeenCalledWith([['33333333-3333-4333-8333-333333333333'], ['44444444-4444-4444-8444-444444444444']])
    const win = screen.getByRole('dialog', { name: 'Create payments' })
    expect(win).toHaveTextContent('2 requests → 2 payment vouchers · HV-PV-202610')
    expect(within(win).getByRole('region', { name: 'PV 1 · KHO WEI JIE' })).toHaveTextContent('Hong Leong Bank •••• 4821 · salary account · 1 request')
    expect(within(win).getByRole('region', { name: 'PV 2 · LI SEAN' })).toHaveTextContent('Bill back Dream Crafter · RM 80.00?')
    const submit = within(win).getByRole('button', { name: 'Submit 2 for approval' })
    expect(submit).toHaveAttribute('data-off', 'true')
    fireEvent.change(within(win).getByLabelText('PV 1 line 1 category'), { target: { value: '9087' } })
    fireEvent.change(within(win).getByLabelText('PV 2 line 1 category'), { target: { value: '9087' } })
    expect(win).toHaveTextContent('LI SEAN: Each split’s Bill back is needed.')
    fireEvent.click(within(within(win).getByRole('group', { name: 'Bill back Dream Crafter?' })).getByRole('button', { name: 'No' }))
    expect(submit).not.toHaveAttribute('data-off')
    await act(async () => {
      fireEvent.click(submit)
    })
    expect(mocks.createPv).toHaveBeenCalledTimes(2)
    const [first, second] = mocks.createPv.mock.calls.map(([fd]) => fd as FormData)
    expect([first.get('payee_name'), first.get('payment_request_ids'), first.get('source_rows[0][account_code]'), first.get('bank_account_id'), first.get('submit')]).toEqual([
      'KHO WEI JIE', '["33333333-3333-4333-8333-333333333333"]', '9087', 'bank-hl', null,
    ])
    expect([second.get('payee_name'), second.get('source_rows[0][pool]'), second.get('payment_request_bill')]).toEqual([
      'LI SEAN', 'dept_pool_hr', JSON.stringify([{ share: '55555555-5555-4555-8555-555555555555', billBack: false }]),
    ])
    expect(mocks.together).toHaveBeenCalledWith(['pv-1', 'pv-2'])
    expect(mocks.flash).toHaveBeenCalledWith('2 PVs submitted together — with the Principal')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('Reject the ticked: one reason for all, each requester reads it', async () => {
    mocks.rejectMany.mockResolvedValue({ ok: true, rejected: 2, failed: [] })
    await draw(withStaff(staff(), LI))
    fireEvent.click(screen.getByRole('button', { name: 'Tick KHO WEI JIE' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tick LI SEAN' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reject the ticked' }))
    const sheet = screen.getByRole('dialog', { name: 'Reject 2 requests?' })
    fireEvent.change(within(sheet).getByLabelText('Reason'), { target: { value: 'Attach the tax invoice, not the quote' } })
    await act(async () => {
      fireEvent.click(within(sheet).getByRole('button', { name: 'Reject 2' }))
    })
    expect(mocks.rejectMany).toHaveBeenCalledWith(['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'], 'Attach the tax invoice, not the quote', { '33333333-3333-4333-8333-333333333333': '2026-10-29T02:00:00Z', '44444444-4444-4444-8444-444444444444': '2026-10-29T02:00:00Z' })
    expect(mocks.flash).toHaveBeenCalledWith('2 requests rejected — back with their requesters')
  })

  it('no boxes without Create or Void / Approve; without Void or Approve, no Reject', async () => {
    await draw({ ...withStaff(staff()), can: { pay: false, sendBack: false } })
    expect(screen.queryByRole('group', { name: 'Several at once' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Tick / })).toBeNull()
  })

  it('with Create alone: Create PV, no Reject', async () => {
    await draw({ ...withStaff(staff()), can: { pay: true, sendBack: false } })
    expect(screen.queryByRole('button', { name: 'Reject the ticked' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Create PV for the ticked' })).toBeInTheDocument()
  })
})
