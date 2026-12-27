'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'

// Point at a row and its audit trail shows beside the pointer (note 05; the prototype's `peek` and `place`): at the upper
// right of it, gliding along, never over that row — under it where there is no room on top, on the left near the right edge.
// None on a touch screen, nor where the page is as narrow as a phone's.

const WAIT = 240
const LEAVE = 50
const NARROW = 640
const EDGE = 12
const OFF = 14
const GAP = 8

export interface Peek {
  /** The row it is of. */
  on: string | null
  /** The page it stands in, and itself. */
  page: React.RefObject<HTMLDivElement | null>
  look: React.RefObject<HTMLDivElement | null>
  over: (e: PointerEvent<HTMLElement>) => void
  out: () => void
  /** By the keys: at the row that has the focus. */
  show: (row: HTMLElement | null) => void
  hide: () => void
  moved: () => void
}

export function usePeek(busy: () => boolean): Peek {
  const page = useRef<HTMLDivElement>(null)
  const look = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState<string | null>(null)
  const st = useRef<{ key: string | null; row: HTMLElement | null; at: [number, number] | null; timer: number; left: boolean }>({ key: null, row: null, at: null, timer: 0, left: false })
  const drawn = useRef<string | null>(null)

  const place = useCallback((first = false, along = false) => {
    const { row, at } = st.current
    const el = look.current
    const root = page.current
    const list = el?.firstElementChild as HTMLElement | null
    if (!el || !root || !row?.isConnected || !list) return
    const R = root.getBoundingClientRect()
    const k = R.width / root.offsetWidth || 1
    const W = root.offsetWidth
    const H = root.offsetHeight
    const box = row.getBoundingClientRect()
    const c = { l: (box.left - R.left) / k, r: (box.right - R.left) / k, t: (box.top - R.top) / k, b: (box.bottom - R.top) / k }
    const px = at ? (at[0] - R.left) / k : (c.l + c.r) / 2
    const py = at ? (at[1] - R.top) / k : (c.t + c.b) / 2
    const w = list.offsetWidth + 16
    const h = list.offsetHeight + 16
    const fit = (v: number, a: number, b: number) => Math.max(a, Math.min(v, b))
    const end = H - EDGE
    // A row: over it, from the pointer to the right. A card: beside it, its foot at the pointer.
    const card = c.r - c.l < W * 0.6 && (c.r + GAP + w <= W - EDGE || c.l - GAP - w >= EDGE)
    const right = card ? c.r + GAP : px + OFF
    const left = (card ? c.l - GAP : px - OFF) - w
    const over = (card ? py - OFF : c.t - 6) - h
    const s = st.current
    s.left = card ? right + w > W - EDGE : right + Math.max(w, 400) > W - EDGE - (s.left && (!first || along) ? 48 : 0) && left >= EDGE
    const x = fit(s.left ? left : right, EDGE, W - EDGE - w)
    const y = card || over >= EDGE || c.b + 6 + h > end ? fit(over, EDGE, Math.max(EDGE, end - h)) : c.b + 6
    const jump = first && !along
    el.style.transition = jump ? 'none' : ''
    Object.assign(el.style, { translate: `${Math.round(x)}px ${Math.round(y)}px`, width: `${w}px`, height: `${h}px`, visibility: 'visible' })
    if (!jump) return
    el.style.transformOrigin = `${s.left ? w : 0}px ${y < c.t ? h : 0}px`
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      el.animate?.([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    }
  }, [])

  // From one row to the next the window glides along and its words fade over.
  useEffect(() => {
    const was = drawn.current
    drawn.current = on
    if (!on) return
    place(true, !!was)
    if (was && was !== on && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      look.current?.firstElementChild?.animate?.([{ opacity: 0.1 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
    }
  }, [on, place])
  useEffect(() => () => window.clearTimeout(st.current.timer), [])

  const hide = useCallback(() => {
    const s = st.current
    window.clearTimeout(s.timer)
    s.key = null
    setOn(null)
  }, [])
  const show = useCallback((row: HTMLElement | null) => {
    if (!row?.dataset.row || (page.current?.offsetWidth ?? 0) <= NARROW) return
    // The row left a moment ago takes nothing with it.
    window.clearTimeout(st.current.timer)
    Object.assign(st.current, { key: row.dataset.row, row, at: null })
    setOn(row.dataset.row)
  }, [])
  const out = useCallback(() => {
    const s = st.current
    window.clearTimeout(s.timer)
    s.key = null
    s.timer = window.setTimeout(() => setOn(null), LEAVE)
  }, [])
  const over = useCallback((e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return
    const row = (e.target as Element).closest<HTMLElement>('[data-row]')
    if (!row) return
    const s = st.current
    const key = row.dataset.row ?? null
    const at: [number, number] = [e.clientX, e.clientY]
    if (s.key === key) {
      // The same task may stand in two places: it is told beside the one pointed at.
      Object.assign(s, { row, at })
      if (drawn.current === key) place()
      return
    }
    if (busy() || (page.current?.offsetWidth ?? 0) <= NARROW) return
    window.clearTimeout(s.timer)
    Object.assign(s, { key, row, at })
    s.timer = window.setTimeout(() => setOn(key), drawn.current ? 0 : WAIT)
  }, [busy, place])
  const moved = useCallback(() => { if (drawn.current) place() }, [place])

  return { on, page, look, over, out, show, hide, moved }
}

