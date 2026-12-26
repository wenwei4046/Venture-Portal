'use client'

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { CAMP_MAX_OFFERS, giveOf, noOffer, OFFER_KINDS, offerId, wholeFigure, type CampOffer, type OfferKind } from '@/lib/marketing/campaigns'
import type { CampFields } from '@/lib/marketing/campaign-edit'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Marks } from '../talk'
import s from './campaign.module.css'

// What the customer gets, a line each (note 10): Enter begins one more of the same, Backspace on an empty line takes it off,
// and one left empty goes by itself. A voucher has the parts the POS keeps of one. Each line keeps its own id for good.

/** Changes what stands on the screen, from what it is by then; `typed`: kept a moment after the typing stops. */
export type Put = (change: (now: CampFields) => Partial<CampFields>, typed?: boolean) => CampFields

const LEAVE = 120
const figure = (n: number | null) => (n === null ? '' : n.toLocaleString('en-MY'))
/** `max`: how many digits. */
const PARTS: readonly { key: 'value' | 'stock' | 'min'; name: string; max: number }[] = [{ key: 'value', name: 'RM', max: 7 }, { key: 'stock', name: 'Stock', max: 7 }, { key: 'min', name: 'Min. items', max: 3 }]

/** One figure of a voucher, whole. What is typed behind a decimal point is seen while one types and never becomes part of it;
 * the field left, it is gone. */
function Figure({ value, max, can, onFigure }: { value: number | null; max: number; can: boolean; onFigure: (n: number | null) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <input
      inputMode="numeric" readOnly={!can} value={typed ?? figure(value)} onBlur={() => setTyped(null)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
      onChange={e => {
        const words = e.target.value
        setTyped(/\d\./.test(words) ? words : null)
        onFigure(wholeFigure(words, max))
      }}
    />
  )
}

export default function Offers({ offers, put, settle, can }: { offers: readonly CampOffer[]; put: Put; settle: () => void; can: boolean }) {
  const { choose, isOpen } = useDrop()
  const lines = useRef(new Map<string, HTMLInputElement>())
  const want = useRef<string | null>(null)
  const timer = useRef(0)
  // A line just begun, or the one above the one taken off, is written on next.
  useEffect(() => {
    const el = want.current === null ? null : lines.current.get(want.current)
    want.current = null
    el?.focus({ preventScroll: true })
  })
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const change = (id: string, v: Partial<CampOffer>, typed = true) => put(now => ({ offers: now.offers.map(o => (o.id === id ? { ...o, ...v } : o)) }), typed)
  const cut = (id: string) => put(now => ({ offers: now.offers.filter(o => o.id !== id) }))
  const full = offers.length >= CAMP_MAX_OFFERS
  const begin = (kind: OfferKind, after: string | null) => put(now => {
    if (now.offers.length >= CAMP_MAX_OFFERS) return {}
    const o: CampOffer = { id: offerId(now.offers), kind, text: '', value: null, stock: null, min: null }
    const at = after === null ? now.offers.length : now.offers.findIndex(x => x.id === after) + 1
    want.current = o.id
    return { offers: [...now.offers.slice(0, at), o, ...now.offers.slice(at)] }
  }, true)

  const keys = (o: CampOffer, i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!noOffer(o)) begin(o.kind, o.id)
    } else if (e.key === 'Backspace' && noOffer(o) && !o.text) {
      e.preventDefault()
      if (i) want.current = offers[i - 1].id
      cut(o.id)
    }
  }
  const leave = (o: CampOffer) => (e: FocusEvent<HTMLDivElement>) => {
    const box = e.currentTarget
    if (box.contains(e.relatedTarget)) return
    settle()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (isOpen() || box.contains(document.activeElement)) return
      put(now => (now.offers.some(x => x.id === o.id && noOffer(x)) ? { offers: now.offers.filter(x => x.id !== o.id) } : {}))
    }, LEAVE)
  }
  if (!can && !offers.length) return <span className={s.nothing}>–</span>
  return (
    <div className={s.offers}>
      {offers.map((o, i) => {
        const g = giveOf(o.kind)
        return (
          <div key={o.id} className={s.offer} onBlur={leave(o)} data-part={`offer:${o.id}`} data-name="Offer">
            {can ? (
              <button
                type="button" className={s.kind} title={g.name} aria-label={g.name} aria-haspopup="listbox"
                onClick={e => choose(e, { label: 'Offer', now: o.kind, items: OFFER_KINDS.map(k => ({ v: k.v, name: k.name, icon: k.icon })), pick: v => { want.current = o.id; change(o.id, { kind: v as OfferKind }, false) } })}
              >
                <Icon name={g.icon} />
              </button>
            ) : <span className={s.kind} title={g.name}><Icon name={g.icon} /></span>}
            <input
              ref={el => { if (el) lines.current.set(o.id, el); else lines.current.delete(o.id) }}
              className={s.in} placeholder={g.name} aria-label={`Offer ${i + 1}`} maxLength={120} readOnly={!can} value={o.text}
              onChange={e => change(o.id, { text: e.target.value })} onKeyDown={can ? keys(o, i) : undefined}
            />
            <Marks part={`offer:${o.id}`} className={s.onOffer} />
            {can ? <button type="button" className={s.cut} title="Remove" aria-label={`Remove offer ${i + 1}`} onClick={() => cut(o.id)}><Icon name="x" /></button> : null}
            {o.kind === 'voucher' ? (
              <div className={s.vouch}>
                {PARTS.map(p => (
                  <label key={p.key}>
                    {p.name}
                    <Figure value={o[p.key]} max={p.max} can={can} onFigure={n => change(o.id, { [p.key]: n })} />
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        )
      })}
      {can ? (
        <button
          type="button" className={`${f.round} ${s.plus}`} title={full ? `At most ${CAMP_MAX_OFFERS} offers` : 'Add offer'} aria-label="Add offer" aria-haspopup="menu" disabled={full}
          onClick={e => choose(e, { label: 'Offer', items: OFFER_KINDS.map(k => ({ name: k.name, icon: k.icon, do: () => { begin(k.v, null) } })) })}
        >
          <Icon name="plus" />
        </button>
      ) : null}
    </div>
  )
}
