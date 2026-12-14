'use client'

import type { ReactNode } from 'react'
import { Ic } from './icons'
import RichText from '@/app/(portal)/leads/_components/RichText'
import { EASE, ONE_LINE, TITLE, lv } from './parts'
import type { InfoSection, QuickRow } from './pages-vm'

/**
 * Profile › Lead View's three pages (2026-11-28, part ③ — the user: "做手机只读页"; the handoff draws their rows only):
 * Quick replies, General info and Working hours, read only, pushed over Profile as Me's pages are (the whole width,
 * .32s on the house curve; *‹ Profile* rust 14/600; the title Georgia 28). Changing any of them is the computer's.
 */

export function PushedPage({ open, title, line, onBack, children }: {
  open: boolean
  title: string
  /** A live line under the title (Working hours' open or closed now) — never a description. */
  line?: string | null
  onBack: () => void
  children: ReactNode
}) {
  return (
    <div role="dialog" aria-label={title} aria-hidden={!open}
      style={{ position: 'absolute', inset: 0, zIndex: 22, display: 'flex', flexDirection: 'column', paddingTop: 'var(--lv-top)', background: lv('surface'),
        transform: open ? 'translateX(0)' : 'translateX(100%)', transition: `transform .32s ${EASE}`, pointerEvents: open ? 'auto' : 'none' }}>
      <div style={{ flex: 'none', height: 44, display: 'flex', alignItems: 'center', padding: '0 12px' }}>
        <button type="button" onClick={onBack} aria-label="Back to Profile"
          style={{ height: 44, display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px', fontSize: 14, fontWeight: 600, color: lv('accent') }}>
          <Ic name="chevronLeft" size={20} />Profile
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '2px 20px calc(32px + var(--safe-bottom))', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <h1 style={{ ...TITLE, margin: 0, fontSize: 28, lineHeight: 1.2, color: lv('fg') }}>{title}</h1>
          {line ? <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.45, color: lv('fg-3') }}>{line}</p> : null}
        </div>
        {children}
      </div>
    </div>
  )
}

const CARD = { borderRadius: 16, background: lv('surface'), border: `1px solid ${lv('line')}`, overflow: 'hidden' } as const
const LABEL = { padding: '0 6px', fontSize: 11, fontWeight: 500, letterSpacing: '.1em', textTransform: 'uppercase', color: lv('fg-4') } as const

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={LABEL}>{label}</span>
      <div style={CARD}>{children}</div>
    </div>
  )
}

/** Quick replies: the shortcut in rust, the brand it is for, the words — the most used first, as the reply box offers them. */
export function QuickRepliesBody({ rows }: { rows: QuickRow[] }) {
  if (!rows.length) return <div style={{ fontSize: 14, color: lv('fg-3') }}>No quick replies yet</div>
  return (
    <div style={CARD}>
      {rows.map((r, k) => (
        <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '12px 16px', borderTop: k ? `1px solid ${lv('line-2')}` : 0 }}>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: lv('accent') }}>{r.shortcut}</span>
            <span style={{ ...ONE_LINE, flex: 1, minWidth: 0, fontSize: 12, color: lv('fg-4') }}>{r.brand}</span>
            <span style={{ flex: 'none', fontSize: 12, color: lv('fg-4'), fontVariantNumeric: 'tabular-nums' }}>{r.used}×</span>
          </span>
          <span style={{ fontSize: 14, lineHeight: 1.45, color: lv('fg-2'), whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.body}</span>
        </div>
      ))}
    </div>
  )
}

/** General info: each category's cards in use today — the card, the brands it is for, its filled fields; a link opens. */
export function InfoBody({ sections }: { sections: InfoSection[] }) {
  if (!sections.length) return <div style={{ fontSize: 14, color: lv('fg-3') }}>Nothing in use yet</div>
  return (
    <>
      {sections.map(s => (
        <Group key={s.id} label={s.label}>
          {s.cards.map((c, k) => (
            <div key={c.id} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px', borderTop: k ? `1px solid ${lv('line-2')}` : 0 }}>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600 }}>{c.name}</span>
                <span style={{ ...ONE_LINE, flex: 'none', maxWidth: '45%', fontSize: 12, color: lv('fg-4') }}>{c.brands}</span>
              </span>
              {c.fields.map((f, i) => (
                <span key={`${f.label}-${i}`} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {f.label ? <span style={{ fontSize: 11, letterSpacing: '.06em', textTransform: 'uppercase', color: lv('fg-4') }}>{f.label}</span> : null}
                  {f.href
                    ? <a href={f.href} target={f.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" style={{ fontSize: 14, color: lv('accent'), overflowWrap: 'anywhere' }}>{f.value}</a>
                    : <span style={{ fontSize: 14, lineHeight: 1.45, color: lv('fg'), whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><RichText text={f.value} /></span>}
                </span>
              ))}
            </div>
          ))}
        </Group>
      ))}
    </>
  )
}

/** Working hours: the week (today marked), the special dates from today on, and who is on leave. */
export function HoursBody({ week, specials, leave }: {
  week: Array<{ day: string; hours: string; closed: boolean; today: boolean }>
  specials: Array<{ id: string; name: string; when: string; hours: string; now: boolean }>
  leave: Array<{ id: string; name: string; when: string; now: boolean }> | null
}) {
  const row = (k: number) => ({ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderTop: k ? `1px solid ${lv('line-2')}` : 0 }) as const
  return (
    <>
      <Group label="The week">
        {week.map((d, k) => (
          <div key={d.day} style={row(k)}>
            <span style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: d.today ? 600 : 400 }}>
              {d.day}{d.today ? <span aria-label="Today" style={{ width: 6, height: 6, borderRadius: '50%', background: lv('accent') }} /> : null}
            </span>
            <span style={{ fontSize: 14, color: d.closed ? lv('fg-4') : lv('fg'), fontVariantNumeric: 'tabular-nums' }}>{d.hours}</span>
          </div>
        ))}
      </Group>
      {specials.length ? (
        <Group label="Special dates">
          {specials.map((s, k) => (
            <div key={s.id} style={row(k)}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 15, fontWeight: 500 }}>{s.name}</span>
                <span style={{ fontSize: 12, color: lv('fg-3') }}>{s.when}{s.now ? ' · today' : ''}</span>
              </span>
              <span style={{ fontSize: 14, color: s.hours === 'Closed' ? lv('accent') : lv('fg'), fontVariantNumeric: 'tabular-nums' }}>{s.hours}</span>
            </div>
          ))}
        </Group>
      ) : null}
      {leave && leave.length ? (
        <Group label="On leave">
          {leave.map((l, k) => (
            <div key={l.id} style={row(k)}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500 }}>{l.name}</span>
              <span style={{ fontSize: 13, color: l.now ? lv('accent') : lv('fg-3') }}>{l.now ? `Away · ${l.when}` : l.when}</span>
            </div>
          ))}
        </Group>
      ) : null}
    </>
  )
}
