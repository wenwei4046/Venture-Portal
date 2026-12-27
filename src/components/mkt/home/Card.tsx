'use client'

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './home.module.css'

// A window of the house — the trophies, a picture, the arcade, a model of one's own: over the room, which stays there dimmed.
// A press beside it, × or Esc closes it; the keys stay inside; the focus goes back to what opened it.

export default function Card({ name, width, onClose, children }: { name: string; width?: number; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEscape(true, onClose)
  const [was] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)))
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true })
    return () => {
      if (!document.activeElement || document.activeElement === document.body) was?.focus?.({ preventScroll: true })
    }
  }, [was])
  const keep = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button, input')].filter(x => !(x as HTMLButtonElement).disabled && x.tabIndex >= 0 && x.getClientRects().length)
    const i = all.indexOf(document.activeElement as HTMLElement)
    if (!all.length || (e.shiftKey ? i > 0 : i !== all.length - 1)) return
    e.preventDefault()
    all[e.shiftKey ? all.length - 1 : 0].focus()
  }
  return (
    <div className={s.over} onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className={s.card} style={width ? ({ width: `min(${width}px, 100%)` } as CSSProperties) : undefined} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} onKeyDown={keep}>
        <header>
          <h2>{name}</h2>
          <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        </header>
        {children}
      </div>
    </div>
  )
}
