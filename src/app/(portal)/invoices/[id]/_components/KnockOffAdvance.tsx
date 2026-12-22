'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DateField } from '@/components/finv/DateField'
import { DialogButton, DialogForm, Field, FinDialog, Hint, Input } from '@/components/finv/Dialog'
import { num } from '@/components/finv/form-words'
import fm from '@/components/finv/form.module.css'
import { Select } from '@/components/hrv/select'
import { flash } from '@/components/hrv/toast'
import { knockOffAmount, type CustomerAdvance } from '@/lib/customer-advance'
import { poolLabel } from '@/lib/pools'
import { knockOffAdvance } from '../actions'

// Knock off advance (2026-12-22 — the user: "到时开单了knock off"): the customer's advance pays this invoice — as much
// as the advance has left or the invoice still owes, whichever is less. The rest of the invoice is received as usual;
// the rest of the advance waits for the next invoice. No bank moves, no journal entry: the money and the AR were booked
// when the advance came in.

const f2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const day = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

/** Where the advance's money goes: from the pool it came into, to the invoice's. */
export function poolWords(from: string, to: string[]): string {
  const others = to.filter((p) => p !== from)
  if (others.length === 0) return `Pool: stays in ${poolLabel(from)} — the advance came into the invoice’s own pool.`
  return `Pool: moves from ${poolLabel(from)} to ${others.map(poolLabel).join(' and ')}, the invoice’s pool.`
}

export default function KnockOffAdvance({
  invoiceId,
  invoiceNo,
  owed,
  advances,
  today,
  invoicePools = [],
}: {
  invoiceId: string
  invoiceNo: string
  owed: number
  advances: CustomerAdvance[]
  today: string
  /** The pool(s) a receipt on this invoice credits — where the knock-off moves the advance's money (2026-12-22). */
  invoicePools?: string[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [advanceId, setAdvanceId] = useState(advances[0]?.id ?? '')
  const pick = advances.find((a) => a.id === advanceId) ?? null
  const [amount, setAmount] = useState(pick ? knockOffAmount(pick.left, owed).toFixed(2) : '')
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (advances.length === 0) return null
  const totalLeft = advances.reduce((s, a) => s + a.left, 0)
  const max = pick ? knockOffAmount(pick.left, owed) : 0
  const value = num(amount)
  const problem = !pick ? 'Choose the advance.' : !(value > 0) ? 'Enter the amount.' : value > max + 0.005 ? `At most RM ${f2(max)}.` : null

  const choose = (id: string) => {
    setAdvanceId(id)
    const a = advances.find((x) => x.id === id)
    setAmount(a ? knockOffAmount(a.left, owed).toFixed(2) : '')
  }
  const close = () => {
    if (busy) return
    setOpen(false)
    setError(null)
  }
  const save = async () => {
    if (problem || busy || !pick) return
    setBusy(true)
    setError(null)
    try {
      const res = await knockOffAdvance({ invoiceId, advanceId: pick.id, amount: value, date })
      if (!res.ok) {
        setError(res.reason)
        return
      }
      setOpen(false)
      const rest = Math.round((owed - value) * 100) / 100
      flash(rest > 0.005 ? `RM ${f2(value)} knocked off — RM ${f2(rest)} still owed on ${invoiceNo}` : `${invoiceNo} paid from the advance`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The knock-off did not go through.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="mt-4 w-full rounded-md border border-current px-3 py-2 text-sm" onClick={() => setOpen(true)}>
        Knock off advance · RM {f2(totalLeft)} left
      </button>
      <FinDialog open={open} onClose={close} title="Knock off advance" sub={`${invoiceNo} · RM ${f2(owed)} still owed`} locked={busy}>
        <DialogForm
          buttons={
            <>
              <DialogButton disabled={busy} onClick={close}>
                Cancel
              </DialogButton>
              <DialogButton kind="primary" off={!!problem} disabled={busy} onClick={save}>
                Knock off
              </DialogButton>
            </>
          }
        >
          <Field label="Advance" htmlFor="ko-advance">
            <Select id="ko-advance" round={12} className={fm.select} value={advanceId} onChange={(e) => choose(e.target.value)}>
              {advances.map((a) => (
                <option key={a.id} value={a.id}>
                  {`${a.no ?? 'Receipt'} · ${day(a.date)} · RM ${f2(a.left)} left of ${f2(a.amount)}`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Amount RM" htmlFor="ko-amount">
            <Input id="ko-amount" mono align="right" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </Field>
          <Field label="Knock-off date">
            <DateField value={date} onChange={setDate} today={today} label="Knock-off date" />
          </Field>
          <Hint>
            {pick && pick.left > owed + 0.005
              ? `The invoice is paid in full; RM ${f2(Math.round((pick.left - owed) * 100) / 100)} of the advance stays for the next invoice.`
              : pick && pick.left < owed - 0.005
                ? `The advance is used up; RM ${f2(Math.round((owed - pick.left) * 100) / 100)} of the invoice is still to receive.`
                : 'The advance pays the invoice exactly.'}{' '}
            No bank moves and no journal entry — both were booked when the advance came in.
          </Hint>
          {pick && invoicePools.length > 0 ? <Hint>{poolWords(pick.pool, invoicePools)}</Hint> : null}
          {error ? <Hint danger>{error}</Hint> : problem && amount ? <Hint>{problem}</Hint> : null}
        </DialogForm>
      </FinDialog>
    </>
  )
}
