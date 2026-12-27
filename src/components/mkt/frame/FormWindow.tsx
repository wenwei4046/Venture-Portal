'use client'

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { useDrop } from './Drop'
import { Focus, keepIn, Layer, opener, useGround } from './Layer'
import s from './form.module.css'
import f from './frame.module.css'

// The window something new is made in (notes 08–10; the prototype's `ap_form`): over the page alone — the menu beside it stays
// —, in the middle, no taller than the page; what is long scrolls in it and its last button stays in sight. It grows out of
// what opened it. Esc, its ✕ and a press beside it close it: what was typed is whoever's opened it to keep.
// `own`: a window of another shape (a claim with its invoice) brings the look of its room and of its box, and how it comes up.

interface Room { left: number; top: number; width: number; height: number }
/** The page's own place: the shell says which it is; in another view, what the page is drawn on; else the whole window. */
const stage = () => document.querySelector<HTMLElement>('[data-mv-stage]') ?? document.querySelector<HTMLElement>('[data-mkt-own]')

export default function FormWindow({ label, className = '', own, stepped, onClose, children }: {
  label: string
  className?: string
  own?: { room: string; box: string }
  /** Its address says that it is open: a step of the browser's history by itself. */
  stepped?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { zoom = 1 } = useGround()
  return (
    <Layer>
      <Window label={label} className={className} own={own} stepped={stepped} onClose={onClose} zoom={zoom}>{children}</Window>
    </Layer>
  )
}

function Window({ label, className, own, stepped, onClose, zoom, children }: { label: string; className: string; own?: { room: string; box: string }; stepped?: boolean; onClose: () => void; zoom: number; children: ReactNode }) {
  const { shut } = useDrop()
  const box = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)
  const [from] = useState(opener)
  const [room, setRoom] = useState<Room | null>(null)
  useEscape(true, onClose, stepped)
  useLayoutEffect(() => {
    const on = stage()
    const see = () => {
      // In the measure of what is drawn larger with the text size chosen.
      const r = on?.getBoundingClientRect() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
      setRoom({ left: r.left / zoom, top: r.top / zoom, width: r.width / zoom, height: r.height / zoom })
    }
    see()
    window.addEventListener('resize', see)
    const eye = on && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(see) : null
    if (on) eye?.observe(on)
    return () => {
      window.removeEventListener('resize', see)
      eye?.disconnect()
    }
  }, [zoom])
  const there = room !== null
  const shaped = !!own
  // It grows from where it was opened; the keys start at what is written first (`data-first`) — under a finger they wait for it.
  useLayoutEffect(() => {
    const el = box.current
    if (!there || !el) return
    if (!window.matchMedia?.('(hover: none)').matches) el.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true })
    if (shaped || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const a = from?.isConnected ? from.getBoundingClientRect() : null
    const b = el.getBoundingClientRect()
    if (a) el.style.transformOrigin = `${(a.left + a.right) / 2 - b.left}px ${(a.top + a.bottom) / 2 - b.top}px`
    const grow = el.animate?.([{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    return () => grow?.cancel()
  }, [there, from, shaped])
  if (!room) return null
  return (
    <div
      className={`${f.mv} ${s.room}${own ? ` ${own.room}` : ''}`} data-mv="" data-mv-room=""
      style={{ ...room, '--mv-zoom': zoom } as CSSProperties}
      onPointerDown={e => { pressed.current = e.target === e.currentTarget }}
      // A press that closed a list, or one that began on the words in the window, closes nothing more.
      onClick={e => { if (e.target === e.currentTarget && pressed.current && !shut()) onClose() }}
    >
      <div ref={box} className={own?.box ?? `${s.form} ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onKeyDown={keepIn}>
        {children}
      </div>
      <Focus box={box} to={from} />
    </div>
  )
}
