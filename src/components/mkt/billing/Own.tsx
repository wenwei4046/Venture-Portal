'use client'

import { ownTotal, rm, type BookCo, type BookOwn } from '@/lib/marketing/bill-book'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { Mark, STANDS } from './parts'
import b from './billing.module.css'

/** What it is called wherever it stands. */
export const OWN = 'Finance’s own invoices'
const IS: Record<BookOwn['is'], { name: string; icon: IconName }> = { draft: { name: 'Draft', icon: 'note' }, sent: STANDS.sent, paid: STANDS.paid }

/** What Finance billed of a month by hand (2026-12-27 — the user, on Billing live: "同公司同月已有 invoice 就显示"): read, no more — it is part of no sum of the
 * page. One company's, an invoice a line; every company's, a line each, which leads there. */
export default function Own({ list, cos, pick }: { list: readonly BookOwn[]; cos?: readonly BookCo[]; pick?: (co: string) => void }) {
  if (!list.length) return null
  return (
    <section className={f.sheet} aria-label={OWN}>
      <header className={b.head}>
        <i className={b.disc} data-is="own" aria-hidden="true"><Icon name="bill" /></i>
        <h2>{OWN}</h2>
        <small>{rm(ownTotal(list))}</small>
      </header>
      {cos && pick ? cos.map(co => {
        const mine = list.filter(o => o.co === co.id)
        return mine.length ? (
          <button key={co.id} type="button" className={b.row} onClick={() => pick(co.code)} title={`${co.name}\n${mine.map(o => `${o.no}: ${rm(o.total)}`).join('\n')}`}>
            <Mark co={co} />
            <span className={b.names}>{mine.length > 1 ? `${mine.length} invoices` : mine[0].no}</span>
            <b className={b.rm}>{rm(ownTotal(mine))}</b>
            <Icon name="right" />
          </button>
        ) : null
      }) : list.map(o => (
        <div key={o.id} className={b.ownRow}>
          <span>{o.no}</span>
          <small className={b.state} data-is={o.is}><Icon name={IS[o.is].icon} />{IS[o.is].name}</small>
          <b className={b.rm}>{rm(o.total)}</b>
        </div>
      ))}
    </section>
  )
}
