'use client'

import { useEffect, useRef, useState } from 'react'
import type { MktSub } from '@/lib/marketing/board'
import { LAYERS, type CalKind } from '@/lib/marketing/calendar'
import type { CardHue } from '@/lib/marketing/calendar-cards'
import Seg from './Seg'
import SubsMenu from './SubsMenu'
import { HUE, Sign } from './signs'
import s from './glass.module.css'

// InHub's Filter: a panel that grows out of its button and stays open while you choose.

const LAYER_HUE: Record<CalKind, CardHue> = { post: 'post', due: 'stage', meet: 'meet', ads: 'ads' }

export interface Filters { layers: Record<CalKind, boolean>; subs: string[]; who: string | null; hideDone: boolean }

export default function FilterPanel({ f, set, me, subs, counts, on, onClear, cover }: {
  f: Filters
  set: (part: Partial<Filters>) => void
  me: string | null
  subs: MktSub[]
  counts: Record<CalKind, number>
  /** How many filters are on. */
  on: number
  onClear: () => void
  /** The later weeks under dust: how the month is drawn, not a filter. */
  cover: { on: boolean; turn: (on: boolean) => void }
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      btn.current?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={box} className={s.filter}>
      <button ref={btn} type="button" className={`${s.btn}${on ? ` ${s.btnOn}` : ''}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Sign of="filter" />
        <span>Filter</span>
        {on ? <span className={s.cnt}>{on}</span> : null}
      </button>
      <div className={`${s.fpanel}${open ? ` ${s.fopen}` : ''}`} role="group" aria-label="Filter" inert={!open}>
        <header>
          <h3>Filter</h3>
          {on ? <button type="button" className={s.link} onClick={onClear}>Clear all</button> : null}
        </header>
        {me ? (
          <div className={s.frow}>
            <span className={s.flabel}>Person</span>
            <Seg label="Person" items={[{ key: 'all', label: 'Everyone' }, { key: 'me', label: 'Me' }]} value={!f.who ? 'all' : f.who === me ? 'me' : ''} onPick={k => set({ who: k === 'me' ? me : null })} />
          </div>
        ) : null}
        <div className={s.frow}>
          <span className={s.flabel}>Subsidiary</span>
          <SubsMenu subs={subs} picked={f.subs} onPick={ids => set({ subs: ids })} />
        </div>
        <div className={s.frow}>
          <span className={s.flabel}>Show</span>
          <div className={s.layers}>
            {LAYERS.map(l => (
              <button key={l.key} type="button" className={`${s.layer}${f.layers[l.key] ? ` ${s.layerOn}` : ''}`} aria-pressed={f.layers[l.key]} onClick={() => set({ layers: { ...f.layers, [l.key]: !f.layers[l.key] } })}>
                <span className={`${s.box} ${HUE[LAYER_HUE[l.key]]}`} aria-hidden="true" />
                <span>{l.label}</span>
                <span className={s.layerN}>{counts[l.key]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className={s.frow}>
          <span className={s.flabel}>Status</span>
          <Seg label="Status" items={[{ key: 'all', label: 'All' }, { key: 'open', label: 'Hide done' }]} value={f.hideDone ? 'open' : 'all'} onPick={k => set({ hideDone: k === 'open' })} />
        </div>
        <div className={s.frow}>
          <span className={s.flabel}>Later weeks</span>
          <Seg label="Later weeks" items={[{ key: 'show', label: 'Shown' }, { key: 'cover', label: 'Covered' }]} value={cover.on ? 'cover' : 'show'} onPick={k => cover.turn(k === 'cover')} />
        </div>
      </div>
    </div>
  )
}
