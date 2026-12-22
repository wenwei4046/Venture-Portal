import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { inTimeZone } from '@/test/time-zone'

// 2026-10-08: the form's payment date starts on "today" and may not pass it.
// Drawn first on the server (UTC), that was yesterday until 08:00 in the
// office — the field opened on the wrong day, refused today, and disagreed
// with the browser that drew it again.

const mocks = vi.hoisted(() => ({
  recordRepayment: vi.fn(async (_fd: FormData) => undefined),
  recordLoanRepaymentParts: vi.fn(async (_fd: FormData): Promise<{ ok: true } | { ok: false; reason: string }> => ({ ok: true })),
}))
vi.mock('../actions', () => mocks)

import RepaymentForm from './RepaymentForm'

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-10-31T16:30:00Z'), toFake: ['Date'] }) // 00:30 on 1 Nov in the office
})
afterEach(() => vi.useRealTimers())

describe('the repayment form, after midnight', () => {
  it("opens on the office's today and allows it, drawn the same by the server and the browser", () => {
    const html = (zone: string) => inTimeZone(zone, () => renderToString(<RepaymentForm loanId="loan-1" outstanding={40000} />))
    const server = html('UTC')
    expect(html('Asia/Kuala_Lumpur')).toBe(server)
    const page = document.createElement('div')
    page.innerHTML = server
    const date = page.querySelector('input[name="payment_date"]') as HTMLInputElement
    expect(date.getAttribute('value')).toBe('2026-11-01')
    expect(date.getAttribute('max')).toBe('2026-11-01')
  })
})

// 2026-12-10 — Settle all: opened from the Repayment Schedule, the interest and the principal are recorded together.
describe('the repayment form, Settle all', () => {
  it('starts on Interest + principal with what is still to settle, and records both', async () => {
    render(<RepaymentForm loanId="loan-1" outstanding={48905.36} settle={{ principal: 48905.36, interest: 6106.51 }} />)
    expect((document.getElementById('payment_type') as HTMLSelectElement).value).toBe('both')
    expect((document.getElementById('repayment_interest') as HTMLInputElement).value).toBe('6106.51')
    expect((document.getElementById('repayment_principal') as HTMLInputElement).value).toBe('48905.36')
    fireEvent.submit(document.querySelector('form')!)
    await waitFor(() => expect(mocks.recordLoanRepaymentParts).toHaveBeenCalledTimes(1))
    const fd = mocks.recordLoanRepaymentParts.mock.calls[0][0]
    expect(fd.get('loan_id')).toBe('loan-1')
    expect(fd.get('repayment_interest')).toBe('6106.51')
    expect(fd.get('repayment_principal')).toBe('48905.36')
    expect(mocks.recordRepayment).not.toHaveBeenCalled()
    expect(await screen.findByText('Repayment recorded.')).toBeInTheDocument()
  })
  it('says why when refused', async () => {
    mocks.recordLoanRepaymentParts.mockResolvedValueOnce({ ok: false, reason: 'Period closed' })
    render(<RepaymentForm loanId="loan-1" outstanding={400} settle={{ principal: 400, interest: 0 }} />)
    fireEvent.submit(document.querySelector('form')!)
    expect(await screen.findByText('Period closed')).toBeInTheDocument()
  })
  it('is a single type, as before, when not opened to settle', () => {
    render(<RepaymentForm loanId="loan-1" outstanding={400} />)
    expect((document.getElementById('payment_type') as HTMLSelectElement).value).toBe('interest')
    expect(document.getElementById('amount')).toBeInTheDocument()
  })
})

// 2026-12-22 — a fully repaid loan with interest still owed (The Cont's 10,000, RM 1,600.04): Interest / Penalty only,
// the interest filled with what is owed and capped at it, and the bank it came into.
describe('the repayment form, on a repaid loan', () => {
  it('offers only Interest and Penalty, filled with the interest still owed', async () => {
    const banks = [{ id: 'bank-hl', label: 'Hong Leong Bank · 9248' }, { id: 'bank-al', label: 'Alliance Bank · 9511' }]
    render(<RepaymentForm loanId="loan-1" outstanding={0} interestLeft={1600.04} banks={banks} />)
    const type = document.getElementById('payment_type') as HTMLSelectElement
    expect([...type.options].map((o) => o.value)).toEqual(['interest', 'penalty'])
    const amount = document.getElementById('amount') as HTMLInputElement
    expect(amount.value).toBe('1600.04')
    expect(amount.max).toBe('1600.04')
    const bank = document.getElementById('bank_account_id') as HTMLSelectElement
    expect(bank.value).toBe('bank-hl')
    fireEvent.change(bank, { target: { value: 'bank-al' } })
    fireEvent.submit(document.querySelector('form')!)
    await waitFor(() => expect(mocks.recordRepayment).toHaveBeenCalled())
    const fd = mocks.recordRepayment.mock.calls.at(-1)![0]
    expect([fd.get('payment_type'), fd.get('amount'), fd.get('bank_account_id')]).toEqual(['interest', '1600.04', 'bank-al'])
  })
})
