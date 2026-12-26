'use client'

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import s from './hrv.module.css'

// Drawers and windows of the HR revamp (2026-10-10), as the prototype draws
// them: inside HR's content frame, over the sheet only — a right drawer
// (400–600px) on a rgb(43 31 23 / .18) scrim, a centred window on .28 — and
// Esc closes the one on top. Outside HR's shell (the Principal's own view
// opens the same pages) they are fixed to the window instead.

const OVERLAY_ROOT = '[data-hrv-overlay]'

/** HR's content frame when it is on screen, else null (fixed to the window). */
function useOverlayRoot(): { root: Element | null; ready: boolean } {
  const [state, setState] = useState<{ root: Element | null; ready: boolean }>({ root: null, ready: false })
  useEffect(() => {
    setState({ root: document.querySelector(OVERLAY_ROOT), ready: true })
  }, [])
  return state
}

// Esc closes the overlay opened last, never every one at once.
interface EscLayer { close: () => void; own: boolean }
const escStack: EscLayer[] = []
const layerEars = new Set<() => void>()
const tellLayers = () => layerEars.forEach(ear => ear())
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || escStack.length === 0) return
  e.preventDefault()
  escStack[escStack.length - 1].close()
}

/** `own`: what is open is a step of the browser's history by itself (its address says so). */
export function useEscape(active: boolean, close: () => void, own = false) {
  const ref = useRef(close)
  ref.current = close
  useEffect(() => {
    if (!active) return
    const layer: EscLayer = { close: () => ref.current(), own }
    escStack.push(layer)
    if (escStack.length === 1) window.addEventListener('keydown', onKey)
    tellLayers()
    return () => {
      const i = escStack.lastIndexOf(layer)
      if (i >= 0) escStack.splice(i, 1)
      if (escStack.length === 0) window.removeEventListener('keydown', onKey)
      tellLayers()
    }
  }, [active, own])
}

/** What is open, one over the other, for a phone whose Back closes it as Esc does (2026-12-27, components/mkt-app/useWay.ts). */
export const openLayers = {
  /** How many Back is to close; one with a step of its own in the history is the browser's to close. */
  count: () => escStack.filter(l => !l.own).length,
  closeTop: () => escStack.filter(l => !l.own).at(-1)?.close(),
  /** Told as one opens or closes. */
  watch: (ear: () => void) => {
    layerEars.add(ear)
    return () => void layerEars.delete(ear)
  },
}

function Portal({ children }: { children: (fixed: boolean) => ReactNode }) {
  const { root, ready } = useOverlayRoot()
  if (!ready) return null
  const target = root ?? document.body
  return createPortal(
    <div className="sheet-theme hrv-overlay" style={{ display: 'contents' }}>{children(!root)}</div>,
    target,
  )
}

/** Puts focus inside an overlay when it opens and gives it back when it closes. */
function useFocusIn(open: boolean) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    panel.current?.focus({ preventScroll: true })
    return () => before?.focus?.({ preventScroll: true })
  }, [open])
  return panel
}

export function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className={s.close} onClick={onClick} aria-label={label}>
      ×
    </button>
  )
}

export function Drawer({
  open,
  onClose,
  width = 440,
  eyebrow,
  eyebrowStyle,
  title,
  titleStyle,
  sub,
  head,
  headStyle,
  children,
  footer,
  bodyStyle,
  bare = false,
  label,
  headGrow = false,
}: {
  open: boolean
  onClose: () => void
  width?: number
  eyebrow?: ReactNode
  eyebrowStyle?: CSSProperties
  title?: ReactNode
  titleStyle?: CSSProperties
  sub?: ReactNode
  /** Replaces eyebrow / title / sub with a head of its own (the × stays). */
  head?: ReactNode
  /** The head's box (round 2's drawers pad it 18px 22px). */
  headStyle?: CSSProperties
  children: ReactNode
  footer?: ReactNode
  bodyStyle?: CSSProperties
  /** The panel only — no head, body or foot of the kit's: the children draw their own (Documentation's preview). */
  bare?: boolean
  /** The dialog's name when `bare` (there is no title to name it). */
  label?: string
  /** A custom head that spans the row (its own buttons before the ×). */
  headGrow?: boolean
}) {
  const id = useId()
  useEscape(open, onClose)
  const panel = useFocusIn(open)
  if (!open) return null
  if (bare) {
    return (
      <Portal>
        {fixed => (
          <>
            <div className={`${s.scrim}${fixed ? ` ${s.scrimFixed}` : ''}`} onClick={onClose} aria-hidden="true" />
            <div
              ref={panel}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={label}
              className={`${s.drawer}${fixed ? ` ${s.drawerFixed}` : ''}`}
              style={{ width, outline: 'none' }}
            >
              {children}
            </div>
          </>
        )}
      </Portal>
    )
  }
  return (
    <Portal>
      {fixed => (
        <>
          <div className={`${s.scrim}${fixed ? ` ${s.scrimFixed}` : ''}`} onClick={onClose} aria-hidden="true" />
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            className={`${s.drawer}${fixed ? ` ${s.drawerFixed}` : ''}`}
            style={{ width, outline: 'none' }}
          >
            <div className={s.drawerHead} style={headStyle}>
              <div id={`${id}-title`} style={headGrow ? { flex: 1, minWidth: 0 } : undefined}>
                {head ?? (
                  <>
                    {eyebrow ? <div className={s.drawerEyebrow} style={eyebrowStyle}>{eyebrow}</div> : null}
                    {title ? <div className={s.drawerTitle} style={titleStyle}>{title}</div> : null}
                    {sub ? <div className={s.drawerSub}>{sub}</div> : null}
                  </>
                )}
              </div>
              <CloseButton onClick={onClose} />
            </div>
            <div className={s.drawerBody} style={bodyStyle}>{children}</div>
            {footer ? <div className={s.drawerFoot}>{footer}</div> : null}
          </div>
        </>
      )}
    </Portal>
  )
}

/** A centred window (the person window, Invite user): `scrim` .28 or .22. */
export function Window({
  open,
  onClose,
  width,
  scrim = 0.28,
  z = 30,
  label,
  children,
  style,
}: {
  open: boolean
  onClose: () => void
  width: number
  scrim?: number
  /** The scrim's z-index; the window sits one above. */
  z?: number
  label: string
  children: ReactNode
  style?: CSSProperties
}) {
  useEscape(open, onClose)
  const panel = useFocusIn(open)
  if (!open) return null
  return (
    <Portal>
      {fixed => (
        <>
          <div
            className={`${s.scrim}${fixed ? ` ${s.scrimFixed}` : ''}`}
            style={{ background: `rgb(43 31 23 / ${scrim})`, zIndex: z }}
            onClick={onClose}
            aria-hidden="true"
          />
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className={`${s.window}${fixed ? ` ${s.windowFixed}` : ''}`}
            style={{ width, zIndex: z + 1, outline: 'none', ...style }}
          >
            {children}
          </div>
        </>
      )}
    </Portal>
  )
}
