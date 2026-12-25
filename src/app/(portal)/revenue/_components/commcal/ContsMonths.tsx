'use client'

import { useRouter } from 'next/navigation'
import { formatMoneyBare } from '@/lib/utils'
import { cancelWarmIntent, warmOnIntent } from '@/lib/nav-warm'
import { addUp } from '@/lib/commission/conts-orders'
import { GridHead, GridRow, GridTable, hv } from '@/components/hrv/kit'
import type { CommCalMonth } from './CommCalBody'
import { runChip } from './run-chip'
import s from './CommCal.module.css'
import t from './Tally.module.css'

// IR's and DC's months (2026-12-25, the user: "这样我才能 track 到 total sales order 的 amount"): what our team sold in The Conts
// ERP, what the customers have paid of it, and the share billed for it. Then the month's own run, as every sub-department's.

const COLS = 'minmax(140px,1.4fr) 76px minmax(124px,1fr) minmax(124px,1fr) minmax(116px,1fr) 128px minmax(116px,1fr)'
const MIN = 870
const PAD = { padding: '11px 14px' }
const RIGHT = { textAlign: 'right' as const }

export default function ContsMonths({ months, share, onHeld }: { months: CommCalMonth[]; /** "10%" */ share: string; onHeld: () => void }) {
  const router = useRouter()
  const num = `${hv.right} ${hv.mono}`
  const total = (of: (m: CommCalMonth) => number) => addUp(months.map(of))
  return (
    <div className={t.scroll}>
      <GridTable label="Months with sales data" scroll={false} style={{ minWidth: MIN }}>
        <GridHead
          cols={COLS}
          cellStyle={PAD}
          cells={['Month', { label: 'Orders', style: RIGHT }, { label: 'Total sales', style: RIGHT }, { label: 'Collected', style: RIGHT }, { label: `${share} of sales`, style: RIGHT }, 'Run', { label: 'Commission', style: RIGHT }]}
        />
        {months.map((m, i) => (
          <GridRow key={m.period} cols={COLS} zebra={i % 2 === 1} onClick={() => router.push(m.href)} title={`Open ${m.label}`} onMouseEnter={() => warmOnIntent(router, m.href)} onMouseLeave={cancelWarmIntent}>
            <div role="cell" style={PAD}>
              <div className={s.monthLabel}>{m.label}</div>
              {m.conts?.held ? (
                <button type="button" className={`${hv.linkBtn} ${s.claims}`} onClick={e => { e.stopPropagation(); onHeld() }}>{m.conts.held} held</button>
              ) : null}
            </div>
            <span role="cell" className={num} style={PAD}>{m.conts?.orders ?? m.orders}</span>
            <span role="cell" className={`${num} ${t.strong}`} style={PAD}>{formatMoneyBare(m.conts?.sales ?? 0)}</span>
            <span role="cell" className={num} style={PAD}>{formatMoneyBare(m.conts?.collected ?? 0)}</span>
            <span role="cell" className={num} style={PAD}>{formatMoneyBare(m.conts?.share ?? 0)}</span>
            <span role="cell" style={PAD}>{runChip(m.run)}</span>
            <span role="cell" className={num} style={PAD}>{m.run ? formatMoneyBare(m.run.total) : '—'}</span>
          </GridRow>
        ))}
        {months.length > 1 ? (
          <div className={t.total} style={{ gridTemplateColumns: COLS }} role="row">
            <span role="cell" style={PAD}>Total</span>
            <span role="cell" className={num} style={PAD}>{months.reduce((n, m) => n + (m.conts?.orders ?? m.orders), 0)}</span>
            <span role="cell" className={num} style={PAD}>{formatMoneyBare(total(m => m.conts?.sales ?? 0))}</span>
            <span role="cell" className={num} style={PAD}>{formatMoneyBare(total(m => m.conts?.collected ?? 0))}</span>
            <span role="cell" className={num} style={PAD}>{formatMoneyBare(total(m => m.conts?.share ?? 0))}</span>
            <span role="cell" style={PAD} />
            <span role="cell" className={num} style={PAD}>{formatMoneyBare(total(m => m.run?.total ?? 0))}</span>
          </div>
        ) : null}
      </GridTable>
    </div>
  )
}
