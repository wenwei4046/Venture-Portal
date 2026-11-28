'use client'

import { ONE_LINE, lv } from './parts'

/**
 * Profile's punch card (2026-11-28, LeadPhone.dc.html lines 155–159 — README › 6: "this is `MeCard` in Lead View's
 * look"): the dark card, the server's clock at 26, today's state over its line (`todayCard`'s words), and the white
 * pill with rust words that opens the camera — none once the day is done or there is nothing to punch.
 */
export default function PunchCard({ clock, title, sub, button, onPunch }: {
  clock: string
  title: string
  sub: string
  /** "Clock in" / "Clock out"; null: no button. */
  button: string | null
  onPunch: () => void
}) {
  return (
    <div data-punch="" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 16, background: lv('fg'), color: lv('surface') }}>
      <span style={{ flex: 'none', fontSize: 26, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{clock}</span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ ...ONE_LINE, fontSize: 12, color: lv('dark-sub') }}>{sub}</span>
      </span>
      {button ? (
        <button type="button" onClick={onPunch}
          style={{ flex: 'none', height: 44, padding: '0 18px', borderRadius: 22, display: 'flex', alignItems: 'center', background: lv('surface'), color: lv('accent'), fontSize: 14, fontWeight: 600 }}>
          {button}
        </button>
      ) : null}
    </div>
  )
}
