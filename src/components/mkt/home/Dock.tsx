'use client'

import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import type { FoodKind, Snack } from '@/lib/marketing/buddy/rules'
import { FOOD_NAME } from '@/lib/marketing/home/words'
import { kitShot, smallShot } from '@/lib/marketing/home/view'
import { foodAt } from './Crew'
import s from './home.module.css'

// What there is to do (Marketing View v2, note 03): the plate of snacks, the ball, and one's own home decorated or a
// colleague's liked. A snack pressed drops on the floor, dragged to somebody it is theirs.

const small = (k: 'toy' | 'sofa', w: number, h: number) => smallShot(kitShot(k), w, h) as CSSProperties

export interface DockProps {
  /** None for whoever may give nothing. */
  plate: readonly Snack[] | null
  open: boolean
  onOpen: () => void
  onBall: () => void
  onDecorate: (() => void) | null
  like: { on: boolean; n: number; flip: () => void } | null
  style?: CSSProperties
}
export default function Dock({ plate, open, onOpen, onBall, onDecorate, like, style }: DockProps) {
  return (
    <div className={`${s.dock} ${s.glass}`} style={style} role="group" aria-label="Play">
      {plate ? (
        <button type="button" className={s.do} aria-haspopup="true" aria-expanded={open} onClick={onOpen} data-snacks="">
          <i className={`${s.food} ${s.doFood}`} style={foodAt(plate[plate.length - 1]?.food ?? 'cake')} />
          <span>Snacks</span>
          {plate.length ? <b>{plate.length > 99 ? '99+' : plate.length}</b> : null}
        </button>
      ) : null}
      <button type="button" className={s.do} onClick={onBall}><i className={s.sheet} style={small('toy', 34, 34)} /><span>Ball</span></button>
      {onDecorate ? <button type="button" className={s.do} onClick={onDecorate}><i className={s.sheet} style={small('sofa', 50, 36)} /><span>Decorate</span></button> : null}
      {like ? (
        <button type="button" className={s.do} aria-pressed={like.on} title={like.n ? `${like.n} ${like.n === 1 ? 'heart' : 'hearts'}` : undefined} onClick={like.flip}><i className={s.like} /><span>Like</span></button>
      ) : null}
    </div>
  )
}

export function Foods({ plate, style, onServe, onTake, onCarry, onDrop, onClose }: {
  plate: readonly Snack[]
  style?: CSSProperties
  /** Pressed: on the floor. */
  onServe: (s: Snack) => void
  /** Taken in the hand, carried, let go of — or not after all. */
  onTake: (s: Snack) => void
  onCarry: (e: PointerEvent<HTMLElement>) => void
  onDrop: (e: PointerEvent<HTMLElement>, s: Snack, off: boolean) => void
  onClose: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  useEscape(true, onClose)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  const dish = useRef<{ s: Snack; x: number; y: number; far: boolean } | null>(null)
  const dropped = useRef(false)
  const kinds = new Map<FoodKind, Snack[]>()
  for (const x of plate) kinds.set(x.food, [...(kinds.get(x.food) ?? []), x])
  const end = (e: PointerEvent<HTMLElement>, off: boolean) => {
    const d = dish.current
    dish.current = null
    if (!d?.far) return
    dropped.current = true
    onDrop(e, d.s, off)
  }
  return (
    <div className={`${s.foods} ${s.glass}`} style={style} role="group" aria-label="Snacks" tabIndex={-1} ref={box}>
      {[...kinds].map(([food, l]) => (
        <button
          key={food} type="button" className={s.snack} title={FOOD_NAME[food]} aria-label={`Give ${FOOD_NAME[food].toLowerCase()}${l.length > 1 ? `, ${l.length} left` : ''}`}
          onClick={() => { if (dropped.current) dropped.current = false; else onServe(l[0]) }}
          onPointerDown={e => {
            dropped.current = false
            if (e.button) return
            e.currentTarget.setPointerCapture?.(e.pointerId)
            dish.current = { s: l[0], x: e.clientX, y: e.clientY, far: false }
          }}
          onPointerMove={e => {
            const d = dish.current
            if (!d) return
            if (!d.far) {
              if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return
              d.far = true
              onTake(d.s)
            }
            onCarry(e)
          }}
          onPointerUp={e => end(e, false)} onPointerCancel={e => end(e, true)}
        >
          <i className={s.food} style={foodAt(food)} />
          {l.length > 1 ? <b>{l.length}</b> : null}
        </button>
      ))}
      {plate.length ? null : <p>Finish a stage to earn one</p>}
    </div>
  )
}
