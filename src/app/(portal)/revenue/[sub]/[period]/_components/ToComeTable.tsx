'use client'

import Link from 'next/link'
import { nextAt, stillToCollect } from '@/lib/commission/payout-words'
import { monthShort } from '@/lib/commission/row-origin'
import { comesOf, toComeTotal, type PayoutToCome } from '@/lib/commission/workbench'
import { formatMoney as money } from '@/lib/utils'
import s from './commission-workbench.module.css'

/**
 * Commission begun and not all paid out (payment tranches, 2026-12-26): whose it is, what was paid, what is left and what the
 * customer has to pay for the next part. One line a person an order pays — its salesperson, and each upline their override. What a
 * cancelled order still has to take back is a line below zero: it comes off their next commission.
 */
export default function ToComeTable({ rows, label, hrefOf, onPerson }: {
  rows: readonly PayoutToCome[]
  label: string
  hrefOf: (order: { periodMonth: string; orderId: string }) => string
  /** Opens the person's ledger: the whole team's list. */
  onPerson?: (staffId: string) => void
}) {
  return <div className={s.tableFrame}>
    <div className={s.tableScroll} role="region" aria-label={`${label}, scroll horizontally`} tabIndex={0}>
      <table className={s.table} aria-label={label}>
        <thead><tr><th className={s.stickyFirst}>Sales order</th><th>Paid to</th><th>Order total</th><th>Collected</th>
          <th>Commission</th><th>Paid out</th><th>Next</th><th className={s.stickyTotal}>To come</th></tr></thead>
        <tbody>{rows.map(row => { const comes = comesOf(row); return <tr key={row.key}>
          <td className={s.stickyFirst}><Link href={hrefOf({ periodMonth: row.saleMonth, orderId: row.orderId })}>{row.orderNo}</Link><small>{monthShort(row.saleMonth)} order</small></td>
          <td>{onPerson ? <button type="button" className={s.ghostButton} onClick={() => onPerson(row.payeeStaffId)}>{row.payeeName}</button> : row.payeeName}
            <small>{row.component === 'own' ? 'Own sale' : `Override on ${row.sellerName}`}</small></td>
          <td className={s.numeric}>{money(row.total)}</td>
          <td className={s.numeric}>{money(row.collected)}<small className={s.muted}>{row.total > 0 ? `${Math.round(row.collected / row.total * 1000) / 10}% of the order` : ''}</small></td>
          <td className={s.numeric}>{money(row.whole)}</td>
          <td className={s.numeric}>{money(row.paid)}</td>
          <td>{row.stopped ? <><span className="chip danger"><span className="dot" />{row.stopped}</span>{row.left < 0 && <small className={s.muted}>Off their next commission</small>}</>
            : row.left < 0 ? 'Off their next commission'
            : row.next ? <>{nextAt(row.next)}<small className={s.muted}>{stillToCollect(row.next)}</small></> : <span className={s.muted}>—</span>}</td>
          {/* An order its ERP has stopped pays nothing more while it says so. */}
          <td className={s.stickyTotal}>{comes === null ? <span className={s.muted}>—</span> : money(comes)}</td>
        </tr> })}</tbody>
        <tfoot><tr><td className={s.stickyFirst}>Total</td><td colSpan={6}>{new Set(rows.map(row => row.orderId)).size} sales orders</td><td className={s.stickyTotal}>{money(toComeTotal(rows))}</td></tr></tfoot>
      </table>
      {!rows.length && <div className={s.empty}>Nothing begun is waiting.</div>}
    </div>
  </div>
}
