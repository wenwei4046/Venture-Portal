'use client'

import type { FactField } from '@/lib/marketing/deliveries'
import type { HomeFacts } from '@/lib/marketing/stories'
import s from './deliveries.module.css'

// What is known of a home a sofa stands in (2027-01-01): filled in by its delivery, put right here. It stands beside a photo that is looked at, and on the home itself,
// among its product's.

const LINES: readonly { name: string; of: readonly (readonly [k: FactField, says: string, most: number])[] }[] = [
  { name: 'Layout', of: [['layout', 'Layout', 120]] },
  { name: 'Seat size', of: [['seatSize', 'Seat size', 20]] },
  { name: 'Colour', of: [['colour', 'Colour', 80], ['fabricCode', 'Fabric code', 60]] },
  { name: 'Legs', of: [['leg', 'Legs', 40]] },
  { name: 'Home', of: [['homeType', 'Condo or landed', 40], ['town', 'Town', 80]] },
]

export default function Facts({ f, can, onChange }: { f: HomeFacts; can: boolean; onChange: (k: FactField, v: string) => void }) {
  return (
    <dl className={s.facts}>
      {LINES.map(l => (
        <div key={l.name}>
          <dt>{l.name}</dt>
          <dd>
            {l.of.map(([k, says, most]) => (can
              ? <input key={k} data-long={k === 'town' || undefined} aria-label={says} title={says} placeholder={says} maxLength={most} value={f[k] ?? ''} onChange={e => onChange(k, e.target.value)} />
              : <span key={k} data-long={k === 'town' || undefined} title={says}>{f[k] || '–'}</span>))}
          </dd>
        </div>
      ))}
    </dl>
  )
}
