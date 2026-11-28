'use client'

import { PHONE_PERIODS, type PhoneInsight, type PhonePeriod } from '@/lib/leads/insight'
import { TITLE, lv } from './parts'
import { brandRateRows, funnelRows } from './pages-vm'

/**
 * Insight (the handoff's screen 5 — LeadPhone.dc.html lines 103–129; real data at the user's word): the period switch
 * (7 days · 30 days · This quarter), the sand card *From message to sale* — each step's count, its share of the chats
 * and its bar — and *Phone rate by brand*. The figures are worked on the server (`readPhoneInsight`).
 */
export default function InsightScreen({ period, onPeriod, data, problem }: {
  period: PhonePeriod
  onPeriod: (p: PhonePeriod) => void
  /** Null while the period is read. */
  data: PhoneInsight | null
  problem: string | null
}) {
  const funnel = data ? funnelRows(data.funnel) : null
  const brands = data ? brandRateRows(data.brands) : null
  const TONE = { accent: lv('accent'), pos: lv('pos'), fg: lv('fg') }
  return (
    <div data-insight="" style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '10px 20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 style={{ ...TITLE, margin: 0, fontSize: 30, lineHeight: 1.2, color: lv('fg') }}>Insight</h1>
      <div role="tablist" aria-label="Period" style={{ flex: 'none', display: 'flex', padding: 3, borderRadius: 10, background: lv('surface-sel') }}>
        {PHONE_PERIODS.map(([id, label]) => {
          const on = id === period
          return (
            <button key={id} type="button" role="tab" aria-selected={on} onClick={() => onPeriod(id)}
              style={{ flex: 1, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: on ? 600 : 500,
                background: on ? lv('surface') : 'transparent', boxShadow: on ? `0 1px 2px ${lv('fg', 0.12)}` : 'none', color: lv('fg') }}>
              {label}
            </button>
          )
        })}
      </div>
      {problem ? (
        <div role="alert" style={{ padding: '14px 16px', borderRadius: 14, background: lv('accent-tint'), color: lv('accent'), fontSize: 14 }}>{problem}</div>
      ) : null}
      {data?.onlyTests ? <span style={{ padding: '0 6px', fontSize: 12, color: lv('fg-4') }}>Test chats only</span> : null}
      <div style={{ flex: 'none', borderRadius: 16, background: lv('page'), border: `1px solid ${lv('line')}`, padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span style={{ fontSize: 11, fontWeight: 500, letterSpacing: '.1em', textTransform: 'uppercase', color: lv('fg-3') }}>From message to sale</span>
        {(funnel ?? ['Chats', 'Got phone', 'Handed to sales', 'Came to showroom', 'Closed'].map(label => ({ label, n: null, pct: '', width: '0%', tone: 'accent' as const }))).map(s => (
          <div key={s.label} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ flex: 1, fontSize: 14 }}>{s.label}</span>
              <span style={{ fontSize: 12, color: lv('fg-3'), fontVariantNumeric: 'tabular-nums' }}>{s.pct}</span>
              <span style={{ minWidth: 36, textAlign: 'right', fontSize: 18, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{s.n ?? '—'}</span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: lv('line') }}>
              <div style={{ height: 6, borderRadius: 3, background: TONE[s.tone], width: s.width, transition: 'width .3s cubic-bezier(.2,.8,.2,1)' }} />
            </div>
          </div>
        ))}
      </div>
      <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ padding: '0 6px', fontSize: 11, fontWeight: 500, letterSpacing: '.1em', textTransform: 'uppercase', color: lv('fg-4') }}>Phone rate by brand</span>
        <div style={{ borderRadius: 16, background: lv('surface'), border: `1px solid ${lv('line')}`, overflow: 'hidden' }}>
          {(brands ?? []).map((b, k) => (
            <div key={b.name} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderTop: k ? `1px solid ${lv('line-2')}` : 0 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500 }}>{b.name}</span>
              <span style={{ fontSize: 13, color: lv('fg-3'), fontVariantNumeric: 'tabular-nums' }}>{b.sub}</span>
              <span style={{ minWidth: 44, textAlign: 'right', fontSize: 17, fontWeight: 500, color: lv('pos'), fontVariantNumeric: 'tabular-nums' }}>{b.rate}</span>
            </div>
          ))}
          {brands && brands.length === 0 ? <div style={{ padding: '14px 16px', fontSize: 14, color: lv('fg-3') }}>No brands yet</div> : null}
          {!brands ? <div style={{ padding: '14px 16px', fontSize: 14, color: lv('fg-4') }}>…</div> : null}
        </div>
      </div>
    </div>
  )
}
