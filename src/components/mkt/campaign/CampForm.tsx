'use client'

import type { ReactNode } from 'react'
import { CAMP_KINDS, type CampKit } from '@/lib/marketing/campaigns'
import type { CampFields } from '@/lib/marketing/campaign-edit'
import { Icon } from '../frame/icons'
import { Marks } from '../talk'
import Offers, { type Put } from './Offers'
import Period from './Period'
import Products from './Products'
import s from './campaign.module.css'

// What a campaign says of itself (note 10): what kind it is, its theme, on which products, what the customer gets, its photos —
// and, beside them, its days. The window of a new one and the page of one are the same.

export default function CampForm({ now, put, settle, can, kit, holidays, today, sub, onSub, start, onHalf, photos, most }: {
  now: CampFields
  put: Put
  /** A field that is typed in is left. */
  settle: () => void
  can: boolean
  kit: CampKit
  holidays: ReadonlyMap<string, string>
  today: string
  sub: string | null
  onSub?: (sub: string) => void
  start?: string
  onHalf?: (on: boolean) => void
  /** Its photos' tiles. */
  photos: ReactNode
  most: number
}) {
  return (
    <div className={s.body}>
      <div className={s.fields}>
        <div className={s.kinds} role="radiogroup" aria-label="Type" data-part="type" data-name="Type">
          {CAMP_KINDS.map(k => (
            <button key={k.v} type="button" role="radio" aria-checked={now.kind === k.v} disabled={!can} onClick={() => { if (now.kind !== k.v) put(() => ({ kind: k.v })) }}>
              <Icon name={k.icon} />{k.name}
            </button>
          ))}
          <Marks part="type" className={s.onType} />
        </div>
        <label className={s.row} data-part="theme" data-name="Theme">
          <span>Theme</span>
          <input
            className={s.in} aria-label="Theme" placeholder={can ? undefined : '–'} maxLength={120} readOnly={!can} value={now.theme}
            onChange={e => { const theme = e.target.value; put(() => ({ theme }), true) }} onBlur={settle} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); settle() } }}
          />
          <Marks part="theme" className={s.onRow} />
        </label>
        <div className={s.row} data-part="product" data-name="Product"><span>Product</span><Products products={now.products} put={put} kit={kit} sub={sub} onSub={onSub} most={most} can={can} /><Marks part="product" className={s.onRow} /></div>
        <div className={s.row} data-part="offer" data-name="Offer"><span>Offer</span><Offers offers={now.offers} put={put} settle={settle} can={can} /><Marks part="offer" className={s.onRow} /></div>
        <div className={s.row} data-part="photo" data-name="Photo"><span>Photo</span>{photos}<Marks part="photo" className={s.onRow} /></div>
      </div>
      <Period from={now.from} until={now.until} today={today} holidays={holidays} can={can} start={start} onHalf={onHalf} onPick={(from, until) => { put(() => ({ from, until })) }} />
    </div>
  )
}
