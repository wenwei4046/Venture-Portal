import { describe, expect, it } from 'vitest'
import { nextAt, payoutWords, stillToCollect, waitsFor } from './payout-words'

// 2026-12-26: a commission paid out in tranches reads the same on Comm Cal, All bills, a bill's page and the AI connector.
describe('what a tranche’s figure is of', () => {
  it('says the part a month pays first, and nothing where all of it is paid at once', () => {
    expect(payoutWords({ share: 0.5, whole: 330, paidBefore: 0 })).toBe('50% of RM 330.00')
    expect(payoutWords({ share: 0.3333, whole: 1_000, paidBefore: 0 })).toBe('33.33% of RM 1,000.00')
    expect(payoutWords({ share: 1, whole: 330, paidBefore: 0 })).toBeNull()
  })
  it('says what a balance is left of', () => {
    expect(payoutWords({ share: 1, whole: 330, paidBefore: 165, from: 0.5 })).toBe('RM 330.00 less RM 165.00 paid')
    expect(payoutWords({ share: 0.75, whole: 330, paidBefore: 165, from: 0.5 })).toBe('75% of RM 330.00 less RM 165.00 paid')
  })
  it('says what was paid on a cancelled order as it is taken back', () => {
    expect(payoutWords({ share: 0, whole: 0, paidBefore: 165, from: 0.5 })).toBe('RM 165.00 was paid')
  })
  it('calls an order that pays nobody yet by what it waits for', () => {
    expect([waitsFor(false), waitsFor(true)]).toEqual(['Deposit pending', 'Waiting for payment'])
  })
  it('says what the rest waits for', () => {
    const next = { paid: 1, needed: 11_000, short: 9_350, pays: 0.5 }
    expect([nextAt(next), stillToCollect(next)]).toEqual(['Next at 100% collected', 'RM 9,350.00 to collect'])
  })
})
