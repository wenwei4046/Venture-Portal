import { formatMoney } from '@/lib/utils'
import { shareLabel, type PayoutNext } from './payout-steps'

/**
 * How the pages word a commission paid out in tranches (2026-12-26, `payout-steps.ts`) — Comm Cal's ledgers, All bills, a bill's
 * page and the Revenue app say it the same way.
 */

/** The small word on an order that pays nobody yet: short of its deposit, or — its commission paid out in tranches — of the first of them. */
export const waitsFor = (tranches: boolean): string => (tranches ? 'Waiting for payment' : 'Deposit pending')

/** A figure of it: the share open with this payment, what the whole comes to, what earlier months paid; `from` on the rest of an order. */
export interface PayoutFigure { share: number; whole: number; paidBefore: number; from?: number }

/**
 * What a payment is of: "50% of RM 330.00"; the rest of an earlier month's order, "RM 330.00 less RM 165.00 paid"; what a cancelled
 * one takes back, "RM 165.00 was paid". Null: all of it, at once.
 */
export function payoutWords({ share, whole, paidBefore, from }: PayoutFigure): string | null {
  if (share === 0) return `${formatMoney(paidBefore)} was paid`
  const open = share < 1 ? `${shareLabel(share)} of ${formatMoney(whole)}` : formatMoney(whole)
  return from !== undefined ? `${open} less ${formatMoney(paidBefore)} paid` : share < 1 ? open : null
}

/** What the rest waits for: "Next at 100% collected" — the customer's money is collected, the commission paid out. */
export const nextAt = (next: Pick<PayoutNext, 'paid'>): string => `Next at ${shareLabel(next.paid)} collected`
/** …and how much of it is still to come in: "RM 9,350.00 to collect". */
export const stillToCollect = (next: Pick<PayoutNext, 'short'>): string => `${formatMoney(next.short)} to collect`
