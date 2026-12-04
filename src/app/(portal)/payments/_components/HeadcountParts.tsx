'use client'

import { useEffect, useState } from 'react'
import { Field, Hint } from '@/components/finv/Dialog'
import { money } from '@/components/finv/form-words'
import fm from '@/components/finv/form.module.css'
import { Select } from '@/components/hrv/select'
import type { HeadcountRead } from '@/lib/payment-requests/model'
import { requestHeadcountParts } from '../actions'
import c from './create.module.css'

// A request sent By headcount, in the Create PV window (2026-12-04 — the user: "提交时选，选用headcount， finance 决定用几时的
// headcount" · "我split by headcount 就会和正常billing allocator 一样" · Bill back Yes by default): Finance picks the headcount —
// the Billing Allocator's current list or a month's snapshot — and sees each company's and department's part, Yes unless
// answered No. A department's part of a payment its own pool makes is kept, never billed to itself. What is left (HV's
// own heads, a company switched off, the sen over) stays with the pool that pays. The database works the parts out again
// when the PV is saved (`payment_requests_attach_pv`).

export interface HeadcountChoice {
  /** 'current' or 'YYYY-MM'; '' until picked. */
  source: string
  /** The parts answered No (`co:<id>` / `dept:<id>`). */
  skip: string[]
  /** The parts on the picked headcount, once read. */
  read: HeadcountRead | null
}

export const NO_HEADCOUNT: HeadcountChoice = { source: '', skip: [], read: null }

const monthWords = (m: string) => {
  const [y, mo] = m.split('-').map(Number)
  return `${new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })} ${y}`
}
const headWords = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2))

export function HeadcountParts({
  request,
  payingPool,
  value,
  onChange,
}: {
  request: { requestId: string; requestNo: string; total: number }
  /** The pool the request's first line pays from. */
  payingPool: string
  value: HeadcountChoice
  onChange: (next: HeadcountChoice) => void
}) {
  const [months, setMonths] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // The months with a snapshot, read once (from the current list's read).
  useEffect(() => {
    let live = true
    requestHeadcountParts(request.requestId, 'current').then(
      (res) => live && res.ok && setMonths(res.read.months),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [request.requestId])

  const pick = async (source: string) => {
    onChange({ source, skip: [], read: null })
    setError(null)
    if (!source) return
    setBusy(true)
    try {
      const res = await requestHeadcountParts(request.requestId, source)
      if (res.ok) onChange({ source, skip: [], read: res.read })
      else setError(res.reason)
    } catch {
      setError('The headcount could not be read. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const answer = (key: string, yes: boolean) =>
    onChange({ ...value, skip: yes ? value.skip.filter((k) => k !== key) : [...new Set([...value.skip, key])] })

  return (
    <Field label={`By headcount · ${request.requestNo} · RM ${money(request.total)}`}>
      <Select round={12} value={value.source} onChange={(e) => pick(e.target.value)} aria-label={`Headcount for ${request.requestNo}`} disabled={busy}>
        <option value="">Which headcount</option>
        <option value="current">Current list</option>
        {months.map((m) => (
          <option key={m} value={m}>
            {monthWords(m)} snapshot
          </option>
        ))}
      </Select>
      {error ? <Hint>{error}</Hint> : null}
      {value.read ? (
        <>
          <div className={c.splits}>
            {value.read.lines.map((l) => {
              const own = !!l.pool && l.pool === payingPool
              return (
                <div key={l.key} className={c.split}>
                  <span className={c.splitText}>
                    <span className={c.splitWho}>
                      {l.name} · RM {money(l.amount)}
                    </span>
                    <span className={c.splitSub}>
                      {headWords(l.heads)} of {headWords(value.read!.totalHeads)} heads{l.key.startsWith('dept:') ? ' · inter-billing' : ''}
                    </span>
                  </span>
                  {own ? (
                    <span className={c.splitDone}>Kept — its own pool pays</span>
                  ) : (
                    <span className={fm.more} role="group" aria-label={`Bill back ${l.name}?`}>
                      <button type="button" className={fm.moreBtn} aria-pressed={!value.skip.includes(l.key)} onClick={() => answer(l.key, true)}>
                        Yes
                      </button>
                      <button type="button" className={fm.moreBtn} aria-pressed={value.skip.includes(l.key)} onClick={() => answer(l.key, false)}>
                        No
                      </button>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
          <Hint>
            Yes drafts an invoice to each — a department’s is an inter-billing one. RM {money(value.read.stays)} stays with the pool that pays (HV’s own heads, a
            company switched off, the sen left over).
          </Hint>
        </>
      ) : null}
    </Field>
  )
}
