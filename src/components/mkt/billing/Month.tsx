'use client'

import type { CSSProperties } from 'react'
import { fig, monthLong, monthName, monthShort, plus, rm, type MonthSum } from '@/lib/marketing/bill-book'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import b from './billing.module.css'

/** ‹ December 2026 › — in the bar, and under it where the bar has no room. `left`: something further back is still to submit. */
export function MonthNav({ month, now, from, to, left, turn, phone }: { month: string; now: string; from: string; to: string; left: string | null; turn: (month: string) => void; phone?: boolean }) {
  const [was, next] = [plus(month, -1), plus(month, 1)]
  const back = monthName(was) + (left ? `. ${monthName(left)} is still to submit` : '')
  return (
    <div className={`${b.nav}${phone ? ` ${b.navPhone}` : ''}`}>
      <button type="button" className={f.round} title={back} aria-label={back} disabled={month <= from} onClick={() => turn(was)}><Icon name="left" />{left ? <i className={b.left} aria-hidden="true" /> : null}</button>
      <b aria-live={phone ? undefined : 'polite'}>{monthName(month)}</b>
      <button type="button" className={f.round} title={monthName(next)} aria-label={monthName(next)} disabled={month >= to} onClick={() => turn(next)}><Icon name="right" /></button>
      {month === now ? null : <button type="button" className={`${f.btn} ${b.plain}`} onClick={() => turn(now)}>This month</button>}
    </div>
  )
}

/** The month in one figure — against the month before it, or so far —, what it is made of, and the months around it. `own`: what Finance billed of it by hand, beside it and no part of it. */
export default function Month({ month, of, sum, own = 0, turn }: { month: string; of: string; sum: MonthSum; own?: number; turn: (month: string) => void }) {
  const top = Math.max(1, ...sum.bars.map(x => x.rec + x.one))
  const tip = sum.soon ? `What is already sold for ${monthName(month)}` : sum.before === null ? undefined : `${monthName(plus(month, -1))}: ${rm(sum.before)}`
  const total = fig(sum.total)
  return (
    <section className={`${b.side} ${b.sum}`} aria-label={(of ? `${of}, ` : '') + monthName(month)}>
      <div className={b.hero}>
        <span>{monthLong(month)}</span>
        <b title={tip} className={total.length > 9 ? b.long : undefined}><small>RM</small>{total}</b>
        {sum.soon ? <em title={tip}>so far</em> : sum.more ? (
          <em className={sum.more > 0 ? b.more : undefined} title={tip}><Icon name={sum.more > 0 ? 'mup' : 'mdown'} />{fig(Math.abs(sum.more))}</em>
        ) : null}
      </div>
      <div className={b.keys}>
        <p><i className={`${b.key} ${b.rec}`} aria-hidden="true" /><span>Recurring</span><b>{rm(sum.rec)}</b></p>
        <p><i className={`${b.key} ${b.one}`} aria-hidden="true" /><span>One-time</span><b>{rm(sum.one)}</b></p>
        {own ? <p className={b.apart}><i className={`${b.key} ${b.none}`} aria-hidden="true" /><span>Finance’s own invoices</span><b>{rm(own)}</b></p> : null}
      </div>
      <div className={b.chart} role="group" aria-label="Month by month">
        {sum.bars.map(x => {
          const says = `${monthName(x.month)}: ${rm(x.rec + x.one)}`
          return (
            <button
              key={x.month} type="button" className={`${b.col}${x.soon ? ` ${b.soon}` : ''}${x.rec && x.one ? '' : ` ${b.flat}`}`} aria-pressed={x.month === month}
              style={{ '--r': (x.rec / top * 100).toFixed(2), '--o': (x.one / top * 100).toFixed(2) } as CSSProperties}
              title={`${says}\nRecurring ${fig(x.rec)} · One-time ${fig(x.one)}`} aria-label={says + (x.open ? ', to submit' : '')} onClick={() => turn(x.month)}
            >
              <span><i className={`${b.i} ${b.rec}`} /><i className={`${b.i} ${b.one}`} /><b>{fig(Math.round((x.rec + x.one) * 100) / 100)}</b></span>
              <small>{monthShort(x.month)}{x.open && x.month !== month ? <i aria-hidden="true" /> : null}</small>
            </button>
          )
        })}
      </div>
    </section>
  )
}
