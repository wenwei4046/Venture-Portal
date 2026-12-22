import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

// 2026-12-22 — Knock off advance: filled with the less of the advance's rest and the invoice's.

const mocks = vi.hoisted(() => ({ knockOffAdvance: vi.fn(), refresh: vi.fn() }))
vi.mock('../actions', () => ({ knockOffAdvance: mocks.knockOffAdvance }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('@/components/hrv/toast', () => ({ flash: vi.fn() }))

import KnockOffAdvance from './KnockOffAdvance'

const ADV = [
  { id: 'a1', no: 'HV-OR-202612-0901', date: '2026-12-01', payer: 'Hookka', companyId: 'hk', amount: 5000, used: 0, left: 5000 },
  { id: 'a2', no: 'HV-OR-202612-0902', date: '2026-12-10', payer: 'Hookka', companyId: 'hk', amount: 1000, used: 0, left: 1000 },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.knockOffAdvance.mockResolvedValue({ ok: true, voucherId: 'pv-ko' })
})

describe('Knock off advance', () => {
  it('shows nothing when the customer has no advance', () => {
    const { container } = render(<KnockOffAdvance invoiceId="inv" invoiceNo="HV-INV-1" owed={3000} advances={[]} today="2026-12-22" />)
    expect(container.textContent).toBe('')
  })
  it('an invoice smaller than the advance: fills the invoice’s whole rest and knocks it off', async () => {
    render(<KnockOffAdvance invoiceId="inv" invoiceNo="HV-INV-1" owed={3000} advances={ADV} today="2026-12-22" />)
    fireEvent.click(screen.getByRole('button', { name: /Knock off advance · RM 6,000.00 left/ }))
    expect((document.getElementById('ko-amount') as HTMLInputElement).value).toBe('3000.00')
    expect(screen.getByText(/RM 2,000.00 of the advance stays for the next invoice/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Knock off' }))
    await waitFor(() => expect(mocks.knockOffAdvance).toHaveBeenCalledWith({ invoiceId: 'inv', advanceId: 'a1', amount: 3000, date: '2026-12-22' }))
    expect(mocks.refresh).toHaveBeenCalled()
  })
  it('an invoice bigger than the advance chosen: fills what the advance has left', () => {
    render(<KnockOffAdvance invoiceId="inv" invoiceNo="HV-INV-1" owed={8000} advances={ADV} today="2026-12-22" />)
    fireEvent.click(screen.getByRole('button', { name: /Knock off advance/ }))
    fireEvent.change(document.getElementById('ko-advance')!, { target: { value: 'a2' } })
    expect((document.getElementById('ko-amount') as HTMLInputElement).value).toBe('1000.00')
    expect(screen.getByText(/RM 7,000.00 of the invoice is still to receive/)).toBeInTheDocument()
  })
  it('says the refusal', async () => {
    mocks.knockOffAdvance.mockResolvedValueOnce({ ok: false, reason: 'The period of Dec 2026 is locked' })
    render(<KnockOffAdvance invoiceId="inv" invoiceNo="HV-INV-1" owed={3000} advances={ADV} today="2026-12-22" />)
    fireEvent.click(screen.getByRole('button', { name: /Knock off advance/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Knock off' }))
    expect(await screen.findByText('The period of Dec 2026 is locked')).toBeInTheDocument()
  })
})
