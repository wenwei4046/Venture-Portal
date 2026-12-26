import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { OrderStanding } from '@/lib/commission/payout-steps'
import type { PaidPart } from '../../../../../_lib/payouts'
import PayoutSection from './PayoutSection'

// A bill's page, IR's and DC's (2026-12-26): what each payment lets out of its commission, and who was paid what.
const STEPS = [{ paid: 0.15, pays: 0.5 }, { paid: 1, pays: 0.5 }]
const part = (over: Partial<PaidPart> = {}): PaidPart => ({
  staffId: 'h', periodMonth: '2026-12-01', order_id: 'o', order_no: 'TC-1', order_date: '2026-12-10', sale_month: '2026-12-01', component: 'own', seller_id: 'h', brand: null,
  total: 11_000, basis: 11_000, rate: 0.03, factor: 1, share: 0.5, amount: 165, paid_before: 0, payeeName: 'HECTOR', sellerName: 'HECTOR', ...over,
})
const stands = (over: Partial<OrderStanding> = {}): OrderStanding => ({ total: 11_000, collected: 1_650, firstDue: 1_650, firstIn: true, stopped: null, cancelledOn: null, ...over })
const texts = (name: string) => within(screen.getByRole('table', { name })).getAllByRole('row').slice(1).map(r => r.textContent)
afterEach(cleanup)

describe('PayoutSection', () => {
  it('says what each tranche needs and which are in', () => {
    render(<PayoutSection steps={STEPS} standing={stands()} parts={[]} />)
    expect(texts('Its tranches')).toEqual(['1RM 1,650.0015% of the order50%Collected', '2RM 9,350.0085% of the order50%RM 9,350.00 to collect'])
    expect(screen.queryByRole('table', { name: 'Its commission paid out' })).toBeNull()
  })
  // "第二个 50% 不是 top up 50%，而是给多 50% of 100 千的 revenue": each payment is its own, and says what of itself is still to come.
  it('says each payment on its own, one that pays nothing out too', () => {
    const four = [{ paid: 0.15, pays: 0.5 }, { paid: 0.65, pays: 0.2 }, { paid: 0.95, pays: 0 }, { paid: 1, pays: 0.3 }]
    render(<PayoutSection steps={four} standing={stands({ total: 100_000, collected: 20_000 })} parts={[]} />)
    expect(texts('Its tranches')).toEqual([
      '1RM 15,000.0015% of the order50%Collected', '2RM 50,000.0050% of the order20%RM 45,000.00 to collect', '3RM 30,000.0030% of the order0%RM 30,000.00 to collect', '4RM 5,000.005% of the order30%RM 5,000.00 to collect',
    ])
  })
  it('lists every payment: the salesperson’s, the override, and the balance of a later month', () => {
    render(<PayoutSection steps={STEPS} standing={stands({ collected: 11_000 })} parts={[
      part(), part({ staffId: 'a', payeeName: 'ALEX', component: 'override', rate: 0.01, amount: 55 }), part({ periodMonth: '2027-01-01', share: 1, paid_before: 165 }),
    ]} />)
    expect(texts('Its commission paid out')).toEqual([
      'Dec 2026HECTOROwn sale50% of RM 330.00RM 165.00', 'Dec 2026ALEXOverride on HECTOR50% of RM 110.00RM 55.00', 'Jan 2027HECTOROwn saleRM 330.00 less RM 165.00 paidRM 165.00', 'Paid outRM 385.00',
    ])
  })
  it('says no more is paid while the ERP has stopped it', () => {
    render(<PayoutSection steps={STEPS} standing={stands({ stopped: 'On hold in the ERP' })} parts={[part()]} />)
    expect(screen.getByText('On hold in the ERP').parentElement).toHaveTextContent('No more of its commission is paid while the ERP says: On hold in the ERP.')
  })
  // "need auto deduct" (2026-12-26): a cancelled order's commission comes back.
  it('says what was paid on a cancelled order is taken back, and lists it once it is', () => {
    const cancelled = stands({ stopped: 'Cancelled in the ERP', cancelledOn: '2027-01-20' })
    const { rerender } = render(<PayoutSection steps={STEPS} standing={cancelled} parts={[part()]} />)
    expect(screen.getByText('Cancelled in the ERP').parentElement).toHaveTextContent('Cancelled in the ERP: the RM 165.00 paid out on it is taken back.')
    rerender(<PayoutSection steps={STEPS} standing={cancelled} parts={[part(), part({ periodMonth: '2027-01-01', share: 0, amount: -165, paid_before: 165 })]} />)
    expect(screen.getByText('Cancelled in the ERP').parentElement).toHaveTextContent('Cancelled in the ERP: nothing of its commission is left paid out.')
    expect(texts('Its commission paid out').slice(1)).toEqual(['Jan 2027HECTOROwn saleRM 165.00 was paidRM (165.00)', 'Paid outRM 0.00'])
  })
  it('is what was paid alone where no tranches are set', () => {
    render(<PayoutSection steps={null} standing={stands()} parts={[part({ share: 1, amount: 330 })]} />)
    expect(screen.queryByRole('table', { name: 'Its tranches' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Commission paid out' })).toBeVisible()
    expect(texts('Its commission paid out')).toEqual(['Dec 2026HECTOROwn saleRM 330.00RM 330.00', 'Paid outRM 330.00'])
  })
})
