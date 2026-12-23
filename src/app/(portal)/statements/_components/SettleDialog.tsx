'use client'

import { useEffect, useState } from 'react'
import { DateField } from '@/components/finv/DateField'
import { DialogButton, DialogForm, Field, FinDialog, Hint, Input } from '@/components/finv/Dialog'
import { num } from '@/components/finv/form-words'
import fm from '@/components/finv/form.module.css'
import { Select } from '@/components/hrv/select'
import { hubSettleInvoices } from '../invoice-actions'
import { advancesForInvoices, knockOffAdvanceMany } from '@/app/(portal)/invoices/[id]/actions'
import { knockOffPlan, type CustomerAdvance } from '@/lib/customer-advance'
import type { HubInvoice } from '../_lib/invoice-model'

// Settle (2026-10-14, the Finance revamp v2 — D10, the prototype's `settle`
// sheet): *Settle 2 invoices* · *HOUZS Century (HC) · one receipt*, a card of
// what each still owes and their total, Into bank and Received date, then
// *Cancel* and *Settle & create receipt*. One receipt for one payer's invoices
// (settleInvoicesConsolidated, its every rule). Ours, kept from Service
// Billing's settle: one invoice may be settled for PART of what it owes — the
// amount received starts at the whole balance; less leaves it open.
// Paid from an advance (2026-12-22 — "可以bull settle 吗？" → "可以，帮我加"): when the payer has an advance with money
// left, *Paid from* offers it. Then no receipt is made and no bank moves — the advance is knocked off each invoice in
// turn (knockOffAdvanceMany), each taking what it owes until the advance runs out.

const f2 = (n: number) =>
  n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
const rm = (n: number) => `RM ${f2(n)}`
const r2 = (n: number) => Math.round(n * 100) / 100

export default function SettleDialog({
  invoices: asked,
  banks,
  today,
  onClose,
  onSettled,
}: {
  /** What is being settled — open while there is any. One payer's settleable invoices. */
  invoices: HubInvoice[]
  banks: Array<{ id: string; label: string }>
  /** The office's today. */
  today: string
  onClose: () => void
  /** Done: what to tell the reader. */
  onSettled: (message: string) => void
}) {
  const open = asked.length > 0
  // While it plays out it keeps saying what it settled.
  const [invoices, setInvoices] = useState(asked)
  if (open && asked !== invoices) setInvoices(asked)
  const single = invoices.length === 1
  const total = r2(invoices.reduce((s, i) => s + i.remaining, 0))
  const [bankId, setBankId] = useState(banks[0]?.id ?? '')
  const [date, setDate] = useState(today)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [advances, setAdvances] = useState<CustomerAdvance[]>([])
  const [advanceId, setAdvanceId] = useState('')
  const advance = advances.find((a) => a.id === advanceId) ?? null
  const plan = advance
    ? knockOffPlan(
        advance.left,
        invoices.map((i) => i.remaining),
      )
    : []
  const used = r2(plan.reduce((t, x) => t + x, 0))

  // Each time it opens: the primary bank, today, the whole balance.
  const ids = asked.map((i) => i.id).join(',')
  useEffect(() => {
    if (!ids) return
    const balance = r2(asked.reduce((s, i) => s + i.remaining, 0))
    setBankId(banks[0]?.id ?? '')
    setDate(today)
    setAmount(asked.length === 1 ? balance.toFixed(2) : '')
    setError(null)
    setAdvances([])
    setAdvanceId('')
    let live = true
    advancesForInvoices(asked.map((i) => i.id)).then(
      (list) => {
        if (live) setAdvances(list)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids])

  const close = () => {
    if (!busy) onClose()
  }

  let problem: string | null = null
  if (advance) {
    if (!date) problem = 'Pick the knock-off date.'
  } else if (!bankId) problem = 'Pick the bank it came into.'
  else if (!date) problem = 'Pick the day it was received.'
  else if (single) {
    const got = num(amount)
    if (!(got > 0)) problem = 'The amount received must be more than 0.'
    else if (got > total + 0.005) problem = `That is more than the ${rm(total)} it still owes.`
  }

  const settle = async () => {
    if (problem || busy) return
    setBusy(true)
    setError(null)
    if (advance) {
      try {
        const res = await knockOffAdvanceMany({
          invoiceIds: invoices.map((i) => i.id),
          advanceId: advance.id,
          date,
        })
        if (!res.ok) {
          setError(res.reason)
          return
        }
        onSettled(
          `${res.count} ${res.count === 1 ? 'invoice' : 'invoices'} paid from advance ${advance.no ?? ''} · ${rm(res.total)}` +
            (res.partNo ? ` (${res.partNo} in part)` : '') +
            ` · ${rm(res.left)} of the advance left`,
        )
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The knock-off could not be written.')
      } finally {
        setBusy(false)
      }
      return
    }
    try {
      const res = await hubSettleInvoices({
        invoiceIds: invoices.map((i) => i.id),
        bankAccountId: bankId,
        paymentDate: date,
        partialAmount: single ? r2(num(amount)) : undefined,
      })
      if (!res.ok) {
        setError(res.reason)
        return
      }
      const v = res.value
      onSettled(
        v.isPartial
          ? `Receipt ${v.voucherNo} — part payment ${rm(v.total)}; ${rm(r2(total - v.total))} still to collect`
          : `${v.settledCount} ${v.settledCount === 1 ? 'invoice' : 'invoices'} settled · receipt created`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The receipt could not be written.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FinDialog
      open={open}
      onClose={close}
      title={`Settle ${invoices.length} ${invoices.length === 1 ? 'invoice' : 'invoices'}`}
      sub={invoices[0] ? `${invoices[0].party.name} · ${advance ? 'from advance' : 'one receipt'}` : undefined}
      locked={busy}
    >
      <DialogForm
        onSubmit={settle}
        buttons={
          <>
            <DialogButton disabled={busy} onClick={close}>
              Cancel
            </DialogButton>
            <DialogButton kind="primary" type="submit" off={!!problem} disabled={busy}>
              {busy ? 'Settling…' : advance ? 'Knock off advance' : 'Settle & create receipt'}
            </DialogButton>
          </>
        }
      >
        <div className={fm.summary}>
          {invoices.map((i, k) => (
            <div key={i.id} className={fm.summaryRow}>
              <span className={fm.summaryLabel}>{i.no ?? 'Draft'}</span>
              <span className={fm.summaryValue}>{advance && plan[k] < i.remaining - 0.005 ? `${f2(plan[k])} of ${f2(i.remaining)}` : f2(i.remaining)}</span>
            </div>
          ))}
          <div className={fm.summaryTotal}>
            <span className={fm.summaryTotalLabel}>Total</span>
            <span className={fm.summaryTotalValue}>{rm(total)}</span>
          </div>
        </div>
        {advances.length > 0 ? (
          <Field label="Paid from" htmlFor="settle-from">
            <Select id="settle-from" round={12} className={fm.select} value={advanceId} onChange={(e) => setAdvanceId(e.target.value)}>
              <option value="">Money received into a bank</option>
              {advances.map((a) => (
                <option key={a.id} value={a.id}>
                  {`Advance ${a.no ?? ''} · ${rm(a.left)} left`}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {advance ? null : (
          <Field label="Into bank" htmlFor="settle-bank">
            <Select id="settle-bank" round={12} className={fm.select} value={bankId} onChange={(e) => setBankId(e.target.value)}>
              {banks.length === 0 ? <option value="">No active bank account</option> : null}
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={advance ? 'Knock-off date' : 'Received date'}>
          <DateField value={date} onChange={setDate} today={today} label={advance ? 'Knock-off date' : 'Received date'} />
        </Field>
        {single && !advance ? (
          <Field label="Amount received RM" htmlFor="settle-amount">
            <Input id="settle-amount" mono align="right" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </Field>
        ) : null}
        {advance && !error ? (
          <Hint>
            {used >= total - 0.005
              ? `All ${invoices.length === 1 ? 'of it is' : `${invoices.length} are`} paid from the advance; ${rm(r2(advance.left - used))} of it stays for the next invoice.`
              : `The advance pays ${rm(used)} and is used up; ${rm(r2(total - used))} is still to receive.`}{' '}
            No receipt, no bank, no journal entry — each invoice’s pool takes its share from the advance’s.
          </Hint>
        ) : null}
        {error ? (
          <Hint danger>{error}</Hint>
        ) : problem ? (
          <Hint>{problem}</Hint>
        ) : single && num(amount) < total - 0.005 ? (
          <Hint>Less than {rm(total)} is a part payment — the invoice stays open for the rest.</Hint>
        ) : null}
      </DialogForm>
    </FinDialog>
  )
}
