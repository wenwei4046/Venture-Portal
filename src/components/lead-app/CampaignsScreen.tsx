'use client'

import { ONE_LINE, TITLE, lv } from './parts'
import type { CampaignCard } from './pages-vm'

/**
 * Campaigns (the handoff's screen 5 — LeadPhone.dc.html lines 131–145; real data, read-only, at the user's word): a card
 * a campaign — its name, the status tag (Sent · Scheduled · Draft, a square dot), the brand, one line of what it did or
 * when it goes. Writing and scheduling stay on a computer: a tap says so.
 */
export default function CampaignsScreen({ cards, onOpen }: { cards: CampaignCard[]; onOpen: () => void }) {
  const DOT = { pos: lv('pos'), warn: lv('warn'), disabled: lv('disabled') }
  return (
    <div data-campaigns="" style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '10px 20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 style={{ ...TITLE, margin: 0, fontSize: 30, lineHeight: 1.2, color: lv('fg') }}>Campaigns</h1>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {cards.map(c => (
          <button key={c.id} type="button" onClick={onOpen}
            style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '15px 16px', borderRadius: 18, border: `1px solid ${lv('line')}`, textAlign: 'left', color: lv('fg') }}>
            <span style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ ...ONE_LINE, flex: 1, minWidth: 0, fontSize: 16, fontWeight: 500 }}>{c.name}</strong>
              <span style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, height: 22, padding: '0 9px', borderRadius: 11, background: lv('surface-sel'), fontSize: 12, fontWeight: 500, color: lv('fg-2') }}>
                <span style={{ width: 7, height: 7, borderRadius: 2, background: DOT[c.dot] }} />{c.status}
              </span>
            </span>
            <span style={{ fontSize: 13, color: lv('fg-4') }}>{c.brand}</span>
            <span style={{ fontSize: 14, color: lv('fg-2') }}>{c.line}</span>
          </button>
        ))}
        {cards.length === 0 ? <div style={{ padding: '6px', fontSize: 14, color: lv('fg-3') }}>No campaigns yet</div> : null}
      </div>
    </div>
  )
}
