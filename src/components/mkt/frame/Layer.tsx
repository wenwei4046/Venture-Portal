'use client'

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useEscape } from '@/components/hrv/overlay'
import { onSheets } from './onSheet'
import s from './frame.module.css'

// What stands over the page: a list, the account, the bell, a window. Each is drawn at the end of the document, over the
// drawers of the pages and the Working Buddies, and wears the view's look through its ground (shell/MktPage.tsx).

export interface Ground {
  className: string
  style: CSSProperties
  /** How much larger a page of the new look is drawn at the text size chosen. */
  zoom?: number
}
const GroundContext = createContext<Ground>({ className: '', style: {} })
export const GroundProvider = GroundContext.Provider
export const useGround = () => useContext(GroundContext)

const never = () => () => {}
/** Drawn by the browser alone: a page may arrive with a window open (its address asks for it), and what stands at the end of
 * the document has no place in what the server sent, nor while the browser takes that over. */
export function Layer({ children }: { children: ReactNode }) {
  const ground = useContext(GroundContext)
  const here = useSyncExternalStore(never, () => true, () => false)
  if (!here) return null
  return createPortal(<div className={`${ground.className} contents`} style={ground.style}>{children}</div>, document.body)
}

/** Arrow up and down through the rows (`data-opt`) of a list, round and round. */
export function rove(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-opt]:not(:disabled)')]
  const i = all.indexOf(document.activeElement as HTMLElement)
  all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
}

/** A list on screen, and what opened it. */
export const listOf = new WeakMap<Element, HTMLElement>()
/** What a window opens from: where the focus is — on a line of a list, which goes as it is pressed, what opened that list. */
export function opener(): HTMLElement | null {
  const on = document.activeElement as HTMLElement | null
  const list = on?.closest('[data-drop]')
  return (list && listOf.get(list)) || (on === document.body ? null : on)
}

/** Focus goes into the box as it opens and back to what opened it (`to`) as it closes, unless something else took it meanwhile.
 * It stands in the layer, after the box: there once the box is. */
export function Focus({ box, to }: { box: RefObject<HTMLElement | null>; to?: HTMLElement | null }) {
  const [was] = useState(() => to ?? opener())
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true })
    return () => {
      if (document.activeElement === document.body || !document.activeElement) was?.focus?.({ preventScroll: true })
    }
  }, [box, was])
  return null
}

/** A small panel of the frame: the account over the person's name, the bell's list. A press beside it, or Esc, closes it. On a
 * phone a sheet from below. */
export function Pop({ label, className, role = 'dialog', onClose, children }: {
  label: string
  className: string
  role?: 'dialog' | 'menu'
  onClose: () => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [sheet] = useState(onSheets)
  useEscape(true, onClose)
  return (
    <Layer>
      <div className={sheet ? s.sheetDim : s.clear} onClick={onClose} aria-hidden="true" />
      <div ref={box} className={`${s.mv} ${s.pop} ${className}${sheet ? ` ${s.asSheet}` : ''}`} data-mv="" role={role} aria-label={label} tabIndex={-1} onKeyDown={rove}>
        {children}
      </div>
      <Focus box={box} />
    </Layer>
  )
}

/** Tab goes round inside a window. What is opened over it — a photo, large — keeps its own. */
export function keepIn(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab' || !e.currentTarget.contains(document.activeElement)) return
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea')].filter(x => !(x as HTMLButtonElement).disabled && x.getClientRects().length)
  if (!all.length) return
  const i = all.indexOf(document.activeElement as HTMLElement)
  if (e.shiftKey ? i <= 0 : i === all.length - 1) {
    e.preventDefault()
    all[e.shiftKey ? all.length - 1 : 0].focus()
  }
}

/** A window over everything: the page dimmed behind it, the keys kept inside it. */
export function MvWindow({ label, onClose, wide, look, children }: { label: string; onClose: () => void; wide?: boolean; /** A window's own size and look. */ look?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEscape(true, onClose)
  return (
    <Layer>
      <div className={`${s.mv} ${s.over}`} data-mv="" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
        <div ref={box} className={`${s.window}${wide ? ` ${s.wide}` : ''}${look ? ` ${look}` : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onKeyDown={keepIn}>
          {children}
        </div>
      </div>
      <Focus box={box} />
    </Layer>
  )
}
