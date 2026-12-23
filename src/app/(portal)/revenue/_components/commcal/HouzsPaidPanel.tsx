'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { formatMoney, formatMoneyBare } from '@/lib/utils'
import { billHref } from '@/lib/commission/workbench-nav'
import {
  filterHouzsPaid, HOUZS_CARRIES, HOUZS_PAID_STATES, type HouzsCarry, type HouzsInvoiceMonth, type HouzsPaidFilter, type HouzsPaidRow, type HouzsPaidState, type HouzsPaidView,
} from '@/lib/commission/houzs-paid'
import { tallyDay, tallyMonthLong, tallyMonthShort } from '@/lib/commission/tally'
import { Card, Cards, Chip, GridEmpty, GridHead, GridRow, GridTable, SectHead, btn, hv } from '@/components/hrv/kit'
import { Select } from '@/components/hrv/select'
import t from './Tally.module.css'

// Comm Cal › Tally › By sales order (2026-12-24, the user: "它是要有一个 table 就是 sales order number，然后 paid …
// 我不知道哪一张 sales order 是已经给了，哪一张 sales order 是没有给的"). Every sales order beside what Houzs Century
// really paid Houzs Venture on it — the ERP's own closed months, not the date rule *By month* reads — and, where it paid
// nothing, why. Under it, each month's invoice beside what its orders add up to. Read-only.

const COLS = 'minmax(136px,1.2fr) minmax(100px,1fr) 128px 128px minmax(108px,.9fr) minmax(108px,.9fr) minmax(128px,1fr) minmax(176px,1.4fr)'
const MIN = 1014
const INVOICE_COLS = 'minmax(128px,1fr) minmax(168px,1.4fr) minmax(116px,1fr) minmax(116px,1fr) minmax(116px,1fr)'
const INVOICE_MIN = 646
const PAD = { padding: '11px 12px' }
const RIGHT: CSSProperties = { textAlign: 'right', ...PAD }
const NUM = `${hv.right} ${hv.mono}`
/** Rows drawn at a time: a year of Fair is some 1,500 orders. */
const PAGE = 100

const orders = (n: number) => `${n.toLocaleString('en')} order${n === 1 ? '' : 's'}`
const STATE = new Map(HOUZS_PAID_STATES.map(s => [s.state, s]))

function Amount({ value }: { value: number }) {
  return <span className={value < 0 ? t.neg : undefined}>{formatMoneyBare(value)}</span>
}

export default function HouzsPaidPanel({ view, sub }: { view: HouzsPaidView | null; sub: string }) {
  const [state, setState] = useState<HouzsPaidFilter>('all')
  const [month, setMonth] = useState('')
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(PAGE)

  // The pills count what the month and the search leave.
  const inMonth = useMemo(() => (view ? filterHouzsPaid(view.rows, 'all', month, search) : []), [view, month, search])
  const rows = useMemo(() => filterHouzsPaid(inMonth, state, '', ''), [inMonth, state])
  const monthsListed = useMemo(
    () => [...new Set((view?.rows ?? []).flatMap(r => [...(r.dueMonth ? [r.dueMonth] : []), ...r.payments.map(p => p.month)]))].sort().reverse(),
    [view],
  )

  if (!view) {
    return (
      <div className={hv.empty} style={{ padding: '40px 24px' }}>
        Houzs has not sent its commission record yet.
      </div>
    )
  }

  const of = (s: HouzsPaidState) => inMonth.filter(r => r.state === s)
  const owed = (list: HouzsPaidRow[]) => list.reduce((n, r) => n + (r.expected ?? 0), 0)
  // With a month picked, what THAT month paid: an order is paid in more than one.
  const paidIn = (r: HouzsPaidRow) => r.payments.filter(p => month === '' || p.month === month).reduce((n, p) => n + p.amount, 0)
  const paidRows = inMonth.filter(r => paidIn(r) !== 0)
  const unpaid = of('unpaid')
  const excluded = of('excluded')
  const carried = (c: HouzsCarry) => inMonth.filter(r => r.carry === c)
  const weFirst = carried('we_first')
  const houzsFirst = carried('houzs_first')
  const pick = (next: HouzsPaidFilter) => {
    setState(next)
    setShown(PAGE)
  }

  return (
    <>
      <Cards label="What Houzs paid" count={5} style={{ marginBottom: 26 }}>
        <Card label="Houzs paid" value={formatMoney(paidRows.reduce((n, r) => n + paidIn(r), 0))} note={orders(paidRows.length)} icon="receipt" />
        <Card
          label="Not paid, no reason"
          value={formatMoney(owed(unpaid))}
          note={orders(unpaid.length)}
          icon="fileAlert"
          tone={unpaid.length > 0 ? 'alert' : 'default'}
          onClick={() => pick('unpaid')}
        />
        <Card label="Left out by Houzs" value={formatMoney(owed(excluded))} note={orders(excluded.length)} icon="percent" onClick={() => pick('excluded')} />
        <Card label="We paid, Houzs has not" value={formatMoney(owed(weFirst))} note={orders(weFirst.length)} icon="calendar" onClick={() => pick('we_first')} />
        <Card
          label="Houzs paid, we have not"
          value={formatMoney(houzsFirst.reduce((n, r) => n + r.paid, 0))}
          note={orders(houzsFirst.length)}
          icon="calendar"
          onClick={() => pick('houzs_first')}
        />
      </Cards>

      <SectHead title="Sales orders" count={orders(rows.length).toUpperCase()} />
      <div className={hv.toolbar} style={{ marginBottom: 12 }}>
        <input
          type="search"
          className={hv.input}
          style={{ flex: '1 1 200px', minWidth: 0 }}
          placeholder="SO number, Ref No. or salesperson"
          aria-label="Search sales orders"
          value={search}
          onChange={e => {
            setSearch(e.target.value)
            setShown(PAGE)
          }}
        />
        <Select
          aria-label="Houzs's month"
          value={month}
          onChange={e => {
            setMonth(e.target.value)
            setShown(PAGE)
          }}
        >
          <option value="">Every month</option>
          {monthsListed.map(m => <option key={m} value={m}>{tallyMonthLong(m)}</option>)}
        </Select>
      </div>
      <div className={t.pills} role="group" aria-label="Status">
        <button type="button" className={hv.pill} aria-pressed={state === 'all'} onClick={() => pick('all')}>
          All <span className={hv.pillCount}>{inMonth.length}</span>
        </button>
        {HOUZS_PAID_STATES.map(s => {
          const n = of(s.state).length
          return n === 0 && state !== s.state ? null : (
            <button key={s.state} type="button" className={hv.pill} aria-pressed={state === s.state} title={s.title} onClick={() => pick(s.state)}>
              {s.label} <span className={hv.pillCount}>{n}</span>
            </button>
          )
        })}
        {HOUZS_CARRIES.map(c => {
          const n = carried(c.carry).length
          return n === 0 && state !== c.carry ? null : (
            <button key={c.carry} type="button" className={hv.pill} aria-pressed={state === c.carry} title={c.title} onClick={() => pick(c.carry)}>
              {c.label} <span className={hv.pillCount}>{n}</span>
            </button>
          )
        })}
      </div>

      <div className={t.scroll}>
        <GridTable label="Sales orders" scroll={false} style={{ minWidth: MIN }}>
          <GridHead
            cols={COLS}
            cellStyle={PAD}
            cells={[
              'Sales order',
              'Salesperson',
              { label: <span title="Houzs pays by the SO date: in its month, or the month its deposit was reached">SO date</span> },
              { label: <span title="We pay the team by the fair date: in the month whose close takes it">Fair date</span> },
              { label: <span title="Sales × its brand's Bill to HC %">Bill to HC</span>, style: RIGHT },
              { label: <span title="Every month's payment added up, what was taken back included">Houzs paid</span>, style: RIGHT },
              { label: <span title="The closed months that paid it">Paid in</span> },
              'Status',
            ]}
          />
          {rows.length === 0 ? <GridEmpty>None</GridEmpty> : null}
          {rows.slice(0, shown).map((r, i) => <OrderRow key={r.key} r={r} sub={sub} zebra={i % 2 === 1} />)}
          {rows.length > 0 ? (
            <div className={t.total} style={{ gridTemplateColumns: COLS }} role="row">
              <span role="cell" style={{ ...PAD, gridColumn: 'span 4' }}>{orders(rows.length)}</span>
              <span role="cell" className={NUM} style={PAD}>{formatMoneyBare(owed(rows))}</span>
              <span role="cell" className={NUM} style={PAD}><Amount value={rows.reduce((n, r) => n + r.paid, 0)} /></span>
              <span role="cell" style={{ ...PAD, gridColumn: 'span 2' }} />
            </div>
          ) : null}
        </GridTable>
      </div>
      {rows.length > shown ? (
        <div className={t.more}>
          <button type="button" className={btn('outline')} onClick={() => setShown(n => n + PAGE)}>
            Show {Math.min(PAGE, rows.length - shown)} more
          </button>
        </div>
      ) : null}

      <div className={t.detail}>
        <SectHead title="Commission invoices" count={`${view.months.length} PERIOD${view.months.length === 1 ? '' : 'S'}`} />
        <Invoices months={view.months} />
      </div>
    </>
  )
}

/** What we do with it for the team: *Paid Oct 2026* · *We pay Dec 2026* · *We hold*. */
function ourLine({ state, month }: NonNullable<HouzsPaidRow['ours']>): string {
  if (state === 'below_deposit' || month === null) return 'We hold'
  if (state === 'open') return `We pay ${tallyMonthShort(month)}`
  return `${state === 'by_hand' ? 'By hand' : 'We paid'} ${tallyMonthShort(month)}`
}

function OrderRow({ r, sub, zebra }: { r: HouzsPaidRow; sub: string; zebra: boolean }) {
  const router = useRouter()
  const word = STATE.get(r.state)!
  const open = r.bill
  return (
    <GridRow
      cols={COLS}
      zebra={zebra}
      onClick={open ? () => router.push(billHref(sub, open.saleMonth, open.orderId, null)) : undefined}
      title={open ? `Open ${r.orderNo}` : undefined}
    >
      <div role="cell" style={PAD}>
        <div className={`${hv.mono} ${t.doc}`}>{r.orderNo}</div>
        {r.refNo && r.refNo !== r.orderNo ? <div className={t.ref}>{r.refNo}</div> : null}
      </div>
      <span role="cell" style={PAD}>{r.salesperson ?? '—'}</span>
      <div role="cell" style={PAD}>
        <div className={`${hv.mono} ${t.day}`}>{r.soDate ? tallyDay(r.soDate) : '—'}</div>
        {r.dueMonth ? <div className={t.ref}>Houzs · {tallyMonthShort(r.dueMonth)}</div> : null}
      </div>
      <div role="cell" style={PAD}>
        <div className={`${hv.mono} ${t.day}`}>{r.fairDate ? tallyDay(r.fairDate) : '—'}</div>
        {r.ours ? <div className={t.ref}>{ourLine(r.ours)}</div> : null}
      </div>
      <div role="cell" className={hv.right} style={PAD}>
        <div className={hv.mono}>{r.expected === null ? '—' : formatMoneyBare(r.expected)}</div>
        {r.brandName ? <div className={t.brand}>{r.brandName}</div> : null}
      </div>
      <span role="cell" className={`${NUM} ${t.strong}`} style={PAD}>
        {r.payments.length === 0 ? '—' : <Amount value={r.paid} />}
      </span>
      <div role="cell" className={`${hv.mono} ${t.day}`} style={PAD}>
        {r.payments.length === 0 ? '—' : r.payments.map(p => (
          <div key={p.month}>
            {tallyMonthShort(p.month)}
            {r.payments.length > 1 ? <> · <Amount value={p.amount} /></> : null}
          </div>
        ))}
      </div>
      <div role="cell" style={PAD}>
        <Chip tone={word.tone} title={word.title}>{word.label}</Chip>
        {r.note ? <div className={t.note}>{r.note}</div> : null}
      </div>
    </GridRow>
  )
}

const INVOICE_WORD: Record<string, { text: string; tone: 'ledger' | 'alert' | 'plain' }> = {
  PAID: { text: 'Paid', tone: 'ledger' },
  PARTIALLY_PAID: { text: 'Part paid', tone: 'alert' },
  POSTED: { text: 'Not paid yet', tone: 'alert' },
}

function Invoices({ months }: { months: HouzsInvoiceMonth[] }) {
  return (
    <div className={t.scroll}>
      <GridTable label="Commission invoices" scroll={false} style={{ minWidth: INVOICE_MIN }}>
        <GridHead
          cols={INVOICE_COLS}
          cellStyle={PAD}
          cells={[
            'Month',
            'Invoice',
            { label: 'Invoiced', style: RIGHT },
            { label: <span title="What Houzs's close paid, order by order, added up">By order</span>, style: RIGHT },
            { label: <span title="Invoiced less what the orders add up to">Difference</span>, style: RIGHT },
          ]}
        />
        {months.length === 0 ? <GridEmpty>None</GridEmpty> : null}
        {months.map((m, i) => {
          const apart = m.listed === null || m.invoices.length === 0 ? null : Math.round((m.invoiced - m.listed) * 100) / 100
          return (
            <GridRow key={m.month} cols={INVOICE_COLS} zebra={i % 2 === 1}>
              <span role="cell" className={t.month} style={PAD}>{tallyMonthLong(m.month)}</span>
              <div role="cell" style={PAD}>
                {m.invoices.length === 0 ? '—' : m.invoices.map(v => {
                  const word = v.status ? INVOICE_WORD[v.status] : undefined
                  return (
                    <div key={v.no} className={t.chips}>
                      <span className={`${hv.mono} ${t.doc}`}>{v.no}</span>
                      {word ? <Chip tone={word.tone}>{word.text}</Chip> : null}
                    </div>
                  )
                })}
              </div>
              <span role="cell" className={NUM} style={PAD}>{m.invoices.length === 0 ? '—' : formatMoneyBare(m.invoiced)}</span>
              <span role="cell" className={NUM} style={PAD}>{m.listed === null ? '—' : formatMoneyBare(m.listed)}</span>
              <span role="cell" className={`${NUM} ${t.strong}`} style={PAD}>{apart === null ? '—' : <Amount value={apart} />}</span>
            </GridRow>
          )
        })}
      </GridTable>
    </div>
  )
}
