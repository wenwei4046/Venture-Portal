'use client'

import { useState, useTransition } from 'react'
import { officeToday } from '@/lib/office-time'
import { recordLoanRepaymentParts, recordRepayment } from '../actions'
import { formatMoney } from '@/lib/utils'
import type { PaymentType } from '@/types'

interface Props {
  loanId: string
  outstanding: number
  /** Settle all (2026-12-10) — opened from the Repayment Schedule's By company: what is still to settle, its interest
   *  and principal recorded together (lib/deal-return's settleOf). */
  settle?: { principal: number; interest: number } | null
  /** A repaid loan's interest still owed (2026-12-22): only Interest / Penalty are offered, the interest filled with it
   *  and capped at it. Null on an active loan. */
  interestLeft?: number | null
  /** The banks the money may land in, the primary first (2026-12-22); none → the server takes the primary. */
  banks?: ReadonlyArray<{ id: string; label: string }>
}

/** Interest + principal, recorded together — each its own record, interest first (recordLoanRepaymentParts). */
type FormType = PaymentType | 'both'

const PAYMENT_TYPES: { value: FormType; label: string }[] = [
  { value: 'interest', label: 'Interest' },
  { value: 'principal', label: 'Principal' },
  { value: 'penalty', label: 'Penalty' },
  { value: 'both', label: 'Interest + principal' },
]

export default function RepaymentForm({ loanId, outstanding, settle = null, interestLeft = null, banks = [] }: Props) {
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const repaid = interestLeft !== null
  const [paymentType, setPaymentType] = useState<FormType>(settle && !repaid ? 'both' : 'interest')
  const types = repaid ? PAYMENT_TYPES.filter((t) => t.value === 'interest' || t.value === 'penalty') : PAYMENT_TYPES

  const today = officeToday()

  async function handleSubmit(formData: FormData) {
    setMessage(null)
    startTransition(async () => {
      try {
        if (paymentType === 'both') {
          const res = await recordLoanRepaymentParts(formData)
          if (!res.ok) {
            setMessage({ type: 'error', text: res.reason })
            return
          }
        } else {
          await recordRepayment(formData)
        }
        setMessage({ type: 'success', text: 'Repayment recorded.' })
        // Reset form
        const form = document.getElementById('repayment-form') as HTMLFormElement
        if (form) form.reset()
      } catch (err) {
        setMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unknown error',
        })
      }
    })
  }

  return (
    <form
      id="repayment-form"
      action={handleSubmit}
      className="bg-surface border border-hairline rounded-md p-6 max-w-3xl"
    >
      <input type="hidden" name="loan_id" value={loanId} />
      {repaid ? (
        <p className="mb-4 text-sm font-serif italic text-graphite" role="status">
          Principal repaid — record the interest received here: {formatMoney(interestLeft)} is still owed. Use the day it reached the bank.
        </p>
      ) : settle ? (
        <p className="mb-4 text-sm font-serif italic text-graphite" role="status">
          Settle all — filled with what is still to settle on the Repayment Schedule: interest {formatMoney(settle.interest)} + principal{' '}
          {formatMoney(settle.principal)}. Check it, then record.
        </p>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        {/* Payment type */}
        <div>
          <label
            htmlFor="payment_type"
            className="block text-sm font-sans font-medium text-graphite mb-1.5"
          >
            Type
          </label>
          <select
            id="payment_type"
            name="payment_type"
            value={paymentType}
            onChange={(e) => setPaymentType(e.target.value as FormType)}
            className="w-full px-3 py-2 bg-paper border border-hairline rounded-md text-sm text-ink focus:outline-none focus:border-accent-border"
          >
            {types.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {paymentType === 'both' ? (
          <>
            <BothField id="repayment_interest" label="Interest" defaultValue={settle ? settle.interest.toFixed(2) : ''} />
            <BothField id="repayment_principal" label="Principal" defaultValue={settle ? Math.min(settle.principal, outstanding).toFixed(2) : ''} max={outstanding} />
          </>
        ) : (
          <div>
            <label
              htmlFor="amount"
              className="block text-sm font-sans font-medium text-graphite mb-1.5"
            >
              Amount
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted font-mono">
                RM
              </span>
              <input
                id="amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                max={paymentType === 'principal' ? outstanding : repaid && paymentType === 'interest' ? interestLeft : undefined}
                defaultValue={repaid && paymentType === 'interest' ? interestLeft.toFixed(2) : undefined}
                key={paymentType}
                required
                className="w-full pl-10 pr-3 py-2 bg-paper border border-hairline rounded-md text-sm font-mono tabular font-medium text-ink focus:outline-none focus:border-accent-border"
                placeholder="0.00"
              />
            </div>
            {paymentType === 'principal' ? (
              <p className="font-serif italic text-muted text-xs mt-1.5">
                Max: {formatMoney(outstanding)} (current outstanding)
              </p>
            ) : repaid && paymentType === 'interest' ? (
              <p className="font-serif italic text-muted text-xs mt-1.5">Max: {formatMoney(interestLeft)} (interest still owed)</p>
            ) : null}
          </div>
        )}

        {/* Payment date */}
        <div>
          <label
            htmlFor="payment_date"
            className="block text-sm font-sans font-medium text-graphite mb-1.5"
          >
            Payment date
          </label>
          <input
            id="payment_date"
            name="payment_date"
            type="date"
            required
            defaultValue={today}
            max={today}
            className="w-full px-3 py-2 bg-paper border border-hairline rounded-md text-sm font-mono text-ink focus:outline-none focus:border-accent-border"
          />
        </div>
      </div>

      {banks.length > 1 ? (
        <div className="mb-4 max-w-xs">
          <label htmlFor="bank_account_id" className="block text-sm font-sans font-medium text-graphite mb-1.5">
            Received into
          </label>
          <select
            id="bank_account_id"
            name="bank_account_id"
            defaultValue={banks[0].id}
            className="w-full px-3 py-2 bg-paper border border-hairline rounded-md text-sm text-ink focus:outline-none focus:border-accent-border"
          >
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="mb-4">
        <label
          htmlFor="notes"
          className="block text-sm font-sans font-medium text-graphite mb-1.5"
        >
          Notes <span className="text-muted font-normal">(optional)</span>
        </label>
        <input
          id="notes"
          name="notes"
          type="text"
          className="w-full px-3 py-2 bg-paper border border-hairline rounded-md text-sm text-ink placeholder:text-muted focus:outline-none focus:border-accent-border"
          placeholder="Bank transfer reference, statement period, etc."
        />
      </div>

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="bg-accent hover:bg-accent-hover text-white font-serif italic text-sm px-4 py-2 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isPending ? 'Recording…' : 'Record repayment'}
        </button>
        {message ? (
          <span
            className={
              message.type === 'success'
                ? 'text-sm font-serif italic text-ledger'
                : 'text-sm font-serif italic text-danger'
            }
            role="status"
          >
            {message.text}
          </span>
        ) : null}
      </div>
    </form>
  )
}

function BothField({ id, label, defaultValue, max }: { id: string; label: string; defaultValue: string; max?: number }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-sans font-medium text-graphite mb-1.5">
        {label}
      </label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted font-mono">RM</span>
        <input
          id={id}
          name={id}
          type="number"
          step="0.01"
          min="0"
          max={max}
          defaultValue={defaultValue}
          className="w-full pl-10 pr-3 py-2 bg-paper border border-hairline rounded-md text-sm font-mono tabular font-medium text-ink focus:outline-none focus:border-accent-border"
          placeholder="0.00"
        />
      </div>
      {max !== undefined ? <p className="font-serif italic text-muted text-xs mt-1.5">Max: {formatMoney(max)} (current outstanding)</p> : null}
    </div>
  )
}
