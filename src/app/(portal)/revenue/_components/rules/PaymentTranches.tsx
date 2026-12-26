'use client'

import { MAX_PAYOUT_STEPS, typedTotal, type PayoutStepTyped } from '@/lib/commission/payout-steps'
import s from './rules.module.css'

// Rules › Scheme rules › Payment tranches (2026-12-26 — the user: "我可以分为 1、2、3、4 这样子，然后我设多少 percent，多少 percent 就开始
// payout"). A row a tranche: what this payment is of the order, and how much of its commission is paid out with it — each its own,
// nothing added up on the way ("不是累积"). The foot is the two totals, red where the customer would pay more than the order, and
// where the payouts do not come to 100%.
export default function PaymentTranches({ rows, canManage, onChange }: { rows: PayoutStepTyped[]; canManage: boolean; onChange: (rows: PayoutStepTyped[]) => void }) {
  const paid = typedTotal(rows, 'payment'), out = typedTotal(rows, 'pays')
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
  const total = (value: number | null, off: boolean) => (
    <td>
      <span className={s.trancheCell} data-off={value !== null && off ? 'true' : undefined}>
        <span className={s.trancheTotal}>{value}</span>
        {value === null ? null : <span className={s.trancheUnit}>%</span>}
      </span>
    </td>
  )
  return (
    <div className={s.trancheBox}>
      <table className={s.tranches} aria-label="Payment tranches">
        <thead>
          <tr>
            <th aria-label="Tranche"><span className={s.trancheOf}>Tranche</span></th>
            <th>Customer pays</th>
            <th>Commission paid out</th>
            {canManage ? <th aria-label="Remove" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((_, i) => (
            <tr key={i}>
              <td className={s.trancheNo}>{i + 1}</td>
              {cell(i, 'payment', 'customer pays', 'of the order')}
              {cell(i, 'pays', 'commission paid out', 'of the commission')}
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
        <tfoot>
          <tr>
            <td>Total</td>
            {total(paid, (paid ?? 0) > 100)}
            {total(out, out !== 100)}
            {canManage ? <td /> : null}
          </tr>
        </tfoot>
      </table>
      {canManage && rows.length < MAX_PAYOUT_STEPS ? (
        <button type="button" className={s.addRow} onClick={() => onChange([...rows, { payment: '', pays: '' }])}>
          + Add tranche
        </button>
      ) : null}
    </div>
  )
}
