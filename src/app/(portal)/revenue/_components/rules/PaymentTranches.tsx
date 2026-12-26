'use client'

import { MAX_PAYOUT_STEPS, paidOutSoFar, type PayoutStepTyped } from '@/lib/commission/payout-steps'
import s from './rules.module.css'

// Rules › Scheme rules › Payment tranches (2026-12-26 — the user: "我可以分为 1、2、3、4 这样子，然后我设多少 percent，多少 percent 就开始
// payout"). A row a tranche: how much of the order its customer has paid in all, and how much of its commission is paid out then.
// "So far" adds the payouts up, and is red where they do not end on 100%.
export default function PaymentTranches({ rows, canManage, onChange }: { rows: PayoutStepTyped[]; canManage: boolean; onChange: (rows: PayoutStepTyped[]) => void }) {
  const far = paidOutSoFar(rows)
  const last = far.findLastIndex(f => f !== null)
  const cell = (i: number, key: keyof PayoutStepTyped, label: string, of: string) => (
    <td>
      <span className={s.trancheCell}>
        <input
          className={s.rankInput}
          type="number"
          step="0.01"
          min="0"
          max="100"
          value={rows[i][key]}
          onChange={e => onChange(rows.map((row, n) => (n === i ? { ...row, [key]: e.target.value } : row)))}
          disabled={!canManage}
          aria-label={`Tranche ${i + 1}: ${label}, percent`}
        />
        <span className={s.trancheUnit}>%<span className={s.trancheOf}> {of}</span></span>
      </span>
    </td>
  )
  return (
    <div className={s.trancheBox}>
      <table className={s.tranches} aria-label="Payment tranches">
        <thead>
          <tr>
            <th aria-label="Tranche"><span className={s.trancheOf}>Tranche</span></th>
            <th>Customer has paid</th>
            <th>Commission paid out</th>
            <th className={s.trancheFar}>So far</th>
            {canManage ? <th aria-label="Remove" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((_, i) => (
            <tr key={i}>
              <td className={s.trancheNo}>{i + 1}</td>
              {cell(i, 'paid', 'customer has paid', 'of the order')}
              {cell(i, 'pays', 'commission paid out', 'of the commission')}
              <td className={s.trancheFar} data-off={far[i] !== null && ((far[i] ?? 0) > 100 || (i === last && far[i] !== 100)) ? 'true' : undefined}>
                {far[i] === null ? '' : `${far[i]}%`}
              </td>
              {canManage ? (
                <td>
                  <button type="button" className={s.trancheRemove} aria-label={`Remove tranche ${i + 1}`} onClick={() => onChange(rows.filter((_row, n) => n !== i))}>
                    ×
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {canManage && rows.length < MAX_PAYOUT_STEPS ? (
        <button type="button" className={s.addRow} onClick={() => onChange([...rows, { paid: '', pays: '' }])}>
          + Add tranche
        </button>
      ) : null}
    </div>
  )
}
