'use client'

import { useMemo, useState, useTransition, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { formatDate, formatMoney, formatMoneyBare } from '@/lib/utils'
import { officeToday } from '@/lib/office-time'
import { billHref } from '@/lib/commission/workbench-nav'
import {
  addUp, claimHalves, claimStage, CLAIM_FILTERS, CLAIM_PART_WORD, contsTotals, firstWaitsFor, lastWaitsFor, orderCount as orders, percent, type ClaimFilter, type ClaimHalf, type ClaimStage, type ContsClaim, type ContsOrder,
} from '@/lib/commission/conts-orders'
import { Card, Cards, Chip, Facts, GridEmpty, GridHead, GridRow, GridTable, SectHead, btn, hv } from '@/components/hrv/kit'
import { Drawer, Window } from '@/components/hrv/overlay'
import { flash } from '@/components/hrv/toast'
import { recordContsClaim, takeBackContsClaim } from '../../conts-actions'
import type { ContsView } from '../../_lib/conts-orders'
import s from './CommCal.module.css'
import t from './Tally.module.css'

// Comm Cal › Claims (2026-12-25, the user: "是 10% of the total sales。到时会分为两期去 claim：1. First payment 收到后，我们就会
// claim 他 total revenue 50% 的 10% · 2. 最后一个 payment 从 customer 那边收完之后，我们就会 claim 他 balance 50%"; and of the first,
// 2026-12-26: "follow by erp batch payment only"). Each order with its two parts: what may be claimed now, what was claimed already,
// or what it waits for. What is due is the database's answer (conts_claim_rows); recording a claim keeps it, and is refused when the
// figures moved since the page was opened.

const COLS = '38px minmax(140px,1.3fr) minmax(104px,1fr) 104px 118px 118px minmax(132px,1fr) minmax(132px,1fr)'
const MIN = 936
const CLAIM_COLS = '116px minmax(120px,1fr) 84px minmax(120px,1fr) minmax(120px,1fr) minmax(108px,1fr)'
const CLAIM_MIN = 720
const PAD = { padding: '11px 12px' }
const RIGHT: CSSProperties = { textAlign: 'right', ...PAD }
const NUM = `${hv.right} ${hv.mono}`
/** Rows drawn at a time. */
const PAGE = 100


function Amount({ value }: { value: number }) {
  return <span className={value < 0 ? t.neg : undefined}>{formatMoneyBare(value)}</span>
}

export default function ContsClaims({ view, sub, canEdit }: { view: ContsView; sub: { id: string; name: string; slug: string }; canEdit: boolean }) {
  const totals = useMemo(() => contsTotals(view.orders), [view.orders])
  const rows = useMemo(() => view.orders.flatMap(o => { const stage = claimStage(o); return stage ? [{ o, stage }] : [] }), [view.orders])
  const [filter, setFilter] = useState<ClaimFilter>(rows.some(r => r.o.open !== 0) ? 'due' : 'all')
  const [search, setSearch] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [claiming, setClaiming] = useState(false)
  const [reading, setReading] = useState<string | null>(null)

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const found = rows.filter(({ o }) => { const text = `${o.docNo} ${o.customer} ${o.salesperson} ${o.project}`.toLowerCase(); return words.every(w => text.includes(w)) })
  const listed = CLAIM_FILTERS.find(f => f.key === filter)!
  const list = found.filter(r => listed.has(r.o, r.stage))
  const due = list.filter(r => r.o.open !== 0).map(r => r.o)
  // The ticked ones, listed or not; with none ticked, everything listed that is due. Never more than was ticked: another PC may
  // have claimed them since.
  const picked = ticked.size > 0 ? rows.flatMap(r => (r.o.open !== 0 && ticked.has(r.o.docNo) ? [r.o] : [])) : due
  const total = addUp(picked.map(o => o.open))
  const claims = view.claims
  const live = claims.filter(c => !c.cancelledAt)
  const toggle = (docNo: string) => setTicked(was => { const next = new Set(was); if (!next.delete(docNo)) next.add(docNo); return next })
  const everyTicked = due.length > 0 && due.every(o => ticked.has(o.docNo))

  return (
    <>
      <Cards label={`Claims for ${sub.name}`} count={4} style={{ marginBottom: 26 }}>
        <Card
          label="To claim now" value={formatMoney(totals.due)} icon="receipt" tone={totals.due > 0 ? 'primary' : 'default'}
          note={totals.backOrders > 0 ? `${orders(totals.dueOrders)} · ${formatMoney(totals.back)} to give back` : orders(totals.dueOrders)}
          onClick={() => setFilter('due')}
        />
        <Card label="Waiting for payment" value={formatMoney(totals.later)} note={totals.noTerms > 0 ? `${orders(totals.noTerms)} with no payment terms` : 'Not paid by the customers yet'} icon="calendar" onClick={() => setFilter('waiting')} />
        <Card label="Claimed" value={formatMoney(totals.claimed)} note={`${live.length} claim${live.length === 1 ? '' : 's'}`} icon="percent" onClick={() => setFilter('claimed')} />
        <Card label={`${percent(view.feed.billPct)} of total sales`} value={formatMoney(totals.share)} note={`of ${formatMoney(totals.sales)}`} icon="percent" onClick={() => setFilter('all')} />
      </Cards>

      <SectHead title="Sales orders" count={orders(list.length).toUpperCase()} />
      <div className={hv.toolbar} style={{ marginBottom: 12 }}>
        <input
          type="search" className={hv.input} style={{ flex: '1 1 200px', minWidth: 0 }} placeholder="Order, customer or salesperson" aria-label="Search sales orders"
          value={search} onChange={e => { setSearch(e.target.value); setShown(PAGE) }}
        />
        {ticked.size > 0 ? <button type="button" className={hv.linkBtn} style={{ fontSize: 12.5 }} onClick={() => setTicked(new Set())}>Clear {ticked.size} ticked</button> : null}
        {canEdit && picked.length > 0 ? (
          <button type="button" className={btn('primary')} style={{ padding: '8px 16px' }} onClick={() => setClaiming(true)}>
            Claim {orders(picked.length)} · {formatMoney(total)}
          </button>
        ) : null}
      </div>
      <div className={t.pills} role="group" aria-label="Claims">
        {CLAIM_FILTERS.map(f => (
          <button key={f.key} type="button" className={hv.pill} aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setShown(PAGE) }}>
            {f.label} <span className={hv.pillCount}>{found.filter(r => f.has(r.o, r.stage)).length}</span>
          </button>
        ))}
      </div>

      <div className={t.scroll}>
        <GridTable label="Sales orders" scroll={false} style={{ minWidth: MIN }}>
          <GridHead
            cols={COLS}
            cellStyle={PAD}
            cells={[
              canEdit && due.length > 0 ? (
                <input key="all" type="checkbox" aria-label="Tick every order to claim" checked={everyTicked} onChange={() => setTicked(everyTicked ? new Set() : new Set(due.map(o => o.docNo)))} />
              ) : '',
              'Sales order', 'Salesperson', 'Date',
              { label: 'Total sales', style: RIGHT }, { label: 'Collected', style: RIGHT }, { label: 'First payment', style: RIGHT }, { label: 'Last payment', style: RIGHT },
            ]}
          />
          {list.length === 0 ? <GridEmpty>None</GridEmpty> : null}
          {list.slice(0, shown).map(({ o, stage }, i) => (
            <OrderRow key={o.docNo} o={o} stage={stage} claims={claims} sub={sub.slug} zebra={i % 2 === 1} tick={canEdit && o.open !== 0 ? { on: ticked.has(o.docNo), toggle: () => toggle(o.docNo) } : null} />
          ))}
          {list.length > 0 ? (
            <div className={t.total} style={{ gridTemplateColumns: COLS }} role="row">
              <span role="cell" style={{ ...PAD, gridColumn: 'span 4' }}>{orders(list.length)}</span>
              <span role="cell" className={NUM} style={PAD}>{formatMoneyBare(addUp(list.map(r => r.o.total)))}</span>
              <span role="cell" className={NUM} style={PAD}>{formatMoneyBare(addUp(list.map(r => r.o.paid)))}</span>
              <span role="cell" style={{ ...PAD, gridColumn: 'span 2' }} />
            </div>
          ) : null}
        </GridTable>
      </div>
      {list.length > shown ? (
        <div className={t.more}>
          <button type="button" className={btn('outline')} onClick={() => setShown(n => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>
        </div>
      ) : null}

      <div className={t.detail}>
        <SectHead title="Claims" count={`${live.length} CLAIM${live.length === 1 ? '' : 'S'}`} />
        <div className={t.scroll}>
          <GridTable label="Claims" scroll={false} style={{ minWidth: CLAIM_MIN }}>
            <GridHead cols={CLAIM_COLS} cellStyle={PAD} cells={['Claimed', 'Invoice no.', { label: 'Orders', style: RIGHT }, { label: 'Amount', style: RIGHT }, 'By', 'Status']} />
            {claims.length === 0 ? <GridEmpty>None</GridEmpty> : null}
            {claims.map((c, i) => (
              <GridRow key={c.id} cols={CLAIM_COLS} zebra={i % 2 === 1} onClick={() => setReading(c.id)} title="Open the claim">
                <span role="cell" className={`${hv.mono} ${t.day}`} style={PAD}>{formatDate(c.on)}</span>
                <span role="cell" style={PAD}>{c.invoiceNo ?? '—'}</span>
                <span role="cell" className={NUM} style={PAD}>{c.lines.length}</span>
                <span role="cell" className={`${NUM} ${t.strong}`} style={PAD}><Amount value={c.total} /></span>
                <span role="cell" style={PAD}>{c.byName ?? '—'}</span>
                <span role="cell" style={PAD}>{c.cancelledAt ? <Chip tone="plain" title={`By ${c.cancelledByName ?? '—'} on ${formatDate(c.cancelledAt)}`}>Taken back</Chip> : <Chip tone="ledger">Claimed</Chip>}</span>
              </GridRow>
            ))}
          </GridTable>
        </div>
      </div>

      {claiming ? <ClaimWindow orders={picked} total={total} sub={sub} onClose={() => setClaiming(false)} onDone={() => { setTicked(new Set()); setClaiming(false) }} /> : null}
      <ClaimDrawer claim={claims.find(c => c.id === reading) ?? null} orders={view.orders} canEdit={canEdit} onClose={() => setReading(null)} />
    </>
  )
}

const HALF_TONE = { due: 'alert', claimed: 'ledger', waiting: 'plain' } as const

/** `waits`: why it is not to be claimed yet, and `hint` how much that is. */
function Half({ half, waits, hint }: { half: ClaimHalf; waits: string; hint?: string }) {
  const word = half.state === 'waiting' ? waits : half.state === 'due' ? 'Claim now' : 'Claimed'
  return (
    <div role="cell" className={hv.right} style={PAD}>
      <div className={hv.mono}><Amount value={half.amount} /></div>
      <Chip soft tone={HALF_TONE[half.state]} title={half.on ? `${half.state === 'claimed' ? 'Claimed' : 'Paid'} ${formatDate(half.on)}${half.invoiceNo ? ` · ${half.invoiceNo}` : ''}` : hint} style={{ marginTop: 4 }}>
        {word}{half.state === 'claimed' && half.on ? ` · ${formatDate(half.on).slice(0, 6)}` : ''}
      </Chip>
    </div>
  )
}

/** The ERP's first batch in figures: "1ST PAYMENT RM 30,000.00 · RM 12,000.00 paid · RM 5,000.00 for finance to confirm". */
const firstHint = ({ batches }: ContsOrder) => (batches
  ? [`${batches.first.label} ${formatMoney(batches.first.amount)}`, `${formatMoney(batches.first.paid)} paid`, ...(batches.first.waiting > 0 ? [`${formatMoney(batches.first.waiting)} for finance to confirm`] : [])].join(' · ')
  : undefined)

function OrderRow({ o, stage, claims, sub, zebra, tick }: { o: ContsOrder; stage: ClaimStage; claims: ContsClaim[]; sub: string; zebra: boolean; tick: { on: boolean; toggle: () => void } | null }) {
  const router = useRouter()
  const open = o.orderId
  const { first, last } = claimHalves(o, claims)
  return (
    <GridRow cols={COLS} zebra={zebra} selected={tick?.on} onClick={open ? () => router.push(billHref(sub, o.month, open, null)) : undefined} title={open ? `Open ${o.docNo}` : undefined}>
      <span role="cell" style={PAD} onClick={e => e.stopPropagation()}>{tick ? <input type="checkbox" aria-label={`Tick ${o.docNo}`} checked={tick.on} onChange={tick.toggle} /> : null}</span>
      <div role="cell" style={PAD}>
        <div className={`${hv.mono} ${t.doc}`}>{o.docNo}</div>
        {o.customer ? <div className={t.brand} style={{ whiteSpace: 'normal' }}>{o.customer}</div> : null}
        {stage === 'waiting' && !o.counts && o.note ? <div className={t.note}>{o.note}</div> : null}
      </div>
      <span role="cell" style={PAD}>{o.salesperson}</span>
      <span role="cell" className={`${hv.mono} ${t.day}`} style={PAD}>{formatDate(o.date)}</span>
      <span role="cell" className={`${NUM} ${t.strong}`} style={PAD}>{formatMoneyBare(o.total)}</span>
      <div role="cell" className={hv.right} style={PAD}>
        <div className={hv.mono}>{formatMoneyBare(o.paid)}</div>
        {o.total > 0 && o.paid > 0 ? <div className={t.ref}>{Math.round((o.paid / o.total) * 100)}%</div> : null}
      </div>
      {stage === 'back' ? (
        <div role="cell" className={hv.right} style={{ ...PAD, gridColumn: 'span 2' }}>
          <div className={hv.mono}><Amount value={o.open} /></div>
          <Chip soft tone="danger" style={{ marginTop: 4 }}>To give back</Chip>
          <div className={t.note}>{o.takenOut ? 'Not counted by hand' : o.counts ? 'Its total went down' : o.note}</div>
        </div>
      ) : <><Half half={first} waits={firstWaitsFor(o)} hint={firstHint(o)} /><Half half={last} waits={lastWaitsFor(o)} /></>}
    </GridRow>
  )
}

function ClaimWindow({ orders: picked, total, sub, onClose, onDone }: { orders: ContsOrder[]; total: number; sub: { id: string; name: string }; onClose: () => void; onDone: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const parts = (['first', 'balance', 'full', 'back'] as const).map(part => ({ part, list: picked.filter(o => o.part === part) })).filter(p => p.list.length > 0)
  return (
    <Window open onClose={onClose} width={440} scrim={0.22} z={32} label="Record a claim" style={{ borderRadius: 14, border: '1px solid rgb(229 228 223)', boxShadow: '0 16px 48px rgb(43 31 23 / .2)' }}>
      <form
        className={s.form}
        action={fd => {
          setError('')
          start(async () => {
            const r = await recordContsClaim(sub.id, picked.map(o => o.docNo), total, String(fd.get('on') ?? ''), String(fd.get('invoice_no') ?? ''), String(fd.get('note') ?? ''))
            router.refresh()
            if (!r.ok) return setError(r.reason)
            onDone()
            flash(`Claim recorded · ${formatMoney(total)}`)
          })
        }}
      >
        <div className={s.formTitle}>Record a claim</div>
        <Facts
          rows={[
            ...parts.map(p => ({ l: CLAIM_PART_WORD[p.part], v: <span className={hv.mono}>{formatMoney(addUp(p.list.map(o => o.open)))} · {orders(p.list.length)}</span> })),
            { l: 'Total', v: <b className={hv.mono} style={{ fontWeight: 600 }}>{formatMoney(total)}</b> },
          ]}
        />
        <label className={s.field}>
          <span className={s.fieldLabel}>Claimed on</span>
          <input name="on" type="date" required defaultValue={officeToday()} className={hv.input} style={{ width: 200 }} />
        </label>
        <label className={s.field}>
          <span className={s.fieldLabel}>Invoice no. (optional)</span>
          <input name="invoice_no" maxLength={60} className={hv.input} />
        </label>
        <label className={s.field}>
          <span className={s.fieldLabel}>Note (optional)</span>
          <input name="note" maxLength={300} className={hv.input} />
        </label>
        {error ? <p className={s.dsError} role="alert">{error}</p> : null}
        <div className={s.formFoot}>
          <button type="button" className={btn('outline')} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn('primary')} style={{ padding: '8px 16px' }} disabled={pending || picked.length === 0}>{pending ? 'Saving…' : 'Record claim'}</button>
        </div>
      </form>
    </Window>
  )
}

function ClaimDrawer({ claim, orders: all, canEdit, onClose }: { claim: ContsClaim | null; orders: ContsOrder[]; canEdit: boolean; onClose: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const customers = new Map(all.map(o => [o.docNo, o.customer]))
  if (!claim) return null
  return (
    <Drawer
      open onClose={onClose} width={480} eyebrow={claim.invoiceNo ?? 'Claim'} title={formatMoney(claim.total)} titleStyle={{ fontSize: 20, marginTop: 4 }}
      footer={canEdit && !claim.cancelledAt ? (
        <button
          type="button" className={btn('danger')} disabled={pending}
          onClick={() => {
            if (!window.confirm(`Take this claim of ${formatMoney(claim.total)} back? Its ${orders(claim.lines.length)} can be claimed again.`)) return
            setError('')
            start(async () => {
              const r = await takeBackContsClaim(claim.id)
              router.refresh()
              if (!r.ok) return setError(r.reason)
              onClose()
              flash('Claim taken back')
            })
          }}
        >
          Take back
        </button>
      ) : undefined}
    >
      <div className={s.dsBody}>
        <Facts
          rows={[
            { l: 'Claimed on', v: formatDate(claim.on) },
            { l: 'Recorded by', v: claim.byName ?? '—' },
            ...(claim.note ? [{ l: 'Note', v: claim.note }] : []),
            ...(claim.cancelledAt ? [{ l: 'Taken back', v: `${formatDate(claim.cancelledAt)}${claim.cancelledByName ? ` · ${claim.cancelledByName}` : ''}` }] : []),
          ]}
        />
        {error ? <p className={s.dsError} role="alert">{error}</p> : null}
        <div>
          {claim.lines.map(l => (
            <div key={l.docNo} className={s.dsListRow}>
              <span>
                <b>{l.docNo}</b> <span className={s.quiet}>{customers.get(l.docNo) ?? ''}</span>
                <div className={s.dsId}>{CLAIM_PART_WORD[l.part]} · {percent(l.billPct)} of {formatMoneyBare(l.sales)}</div>
              </span>
              <span className={hv.mono}><Amount value={l.amount} /></span>
            </div>
          ))}
        </div>
      </div>
    </Drawer>
  )
}
