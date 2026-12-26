'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { Layer } from '../frame/Layer'
import f from '../frame/frame.module.css'
import s from './library.module.css'

// A window beside what was pressed, never over it: to its right, else its left, else under or over it — on a phone the whole
// page. It grows out of the press; a press elsewhere, Esc or what opened it closes it. While the page scrolls it stays.

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const phone = () => window.matchMedia?.('(max-width: 640px)').matches ?? false
const fit = (v: number, least: number, most: number) => Math.max(least, Math.min(v, most))
/** The page's text size, which what is drawn at the end of the document does not have by itself. */
export const zoomOf = (room: Element | null) => (room ? getComputedStyle(room).getPropertyValue('--mv-zoom').trim() || '1' : '1')

/** Where the page lies in the window, for what stands over it at the end of the document. */
export function useRoom(room: RefObject<HTMLElement | null>): CSSProperties {
  const [at, set] = useState<CSSProperties>({})
  useLayoutEffect(() => {
    const el = room.current
    if (!el) return
    const read = () => {
      const r = el.getBoundingClientRect()
      set({ '--x': `${r.left}px`, '--y': `${r.top}px`, '--w': `${r.width}px`, '--h': `${r.height}px`, '--mv-zoom': zoomOf(el) } as CSSProperties)
    }
    read()
    const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    eye?.observe(el)
    window.addEventListener('resize', read)
    return () => {
      eye?.disconnect()
      window.removeEventListener('resize', read)
    }
  }, [room])
  return at
}

export interface BesideProps {
  /** What it is about: another thing, and it moves there. */
  what: string
  label: string
  className?: string
  room: RefObject<HTMLElement | null>
  scroller: RefObject<HTMLElement | null>
  /** What it stands beside. */
  near: () => HTMLElement | null
  /** Where the pointer pressed. */
  point: RefObject<{ x: number; y: number } | null>
  /** Opened in the place of what stood there: it stays where it is. */
  held: RefObject<boolean>
  /** In a list: under the line, not beside it. */
  under: boolean
  /** Closes it as a press elsewhere does. */
  shut: RefObject<(back?: boolean) => void>
  onGone: () => void
  children: ReactNode
}

export default function Beside(props: BesideProps) {
  return <Layer><Box {...props} /></Layer>
}

function Box({ what, label, className = '', room, scroller, near, point, held, under: line, shut, onGone, children }: BesideProps) {
  const box = useRef<HTMLDivElement>(null)
  const at = useRef({ x: 0, y: 0 })
  const going = useRef<Animation | null>(null)
  const now = useRef({ near, onGone, line })
  now.current = { near, onGone, line }

  const put = useCallback((first: boolean) => {
    const pop = box.current
    const page = room.current
    if (!pop || !page) return
    pop.style.maxHeight = ''
    if (phone()) {
      pop.style.left = pop.style.top = pop.style.transformOrigin = ''
      return
    }
    const R = page.getBoundingClientRect()
    const k = R.width / page.offsetWidth || 1
    const W = page.offsetWidth
    const H = page.offsetHeight
    const place = (x: number, y: number) => {
      pop.style.left = `${Math.round(R.left / k + x)}px`
      pop.style.top = `${Math.round(R.top / k + y)}px`
    }
    const by = now.current.near()
    if (!by) return place(84, 84)
    const G = 8
    const top = 72
    const end = H - 12
    const read = () => {
      const c = by.getBoundingClientRect()
      return { l: (c.left - R.left) / k, r: (c.right - R.left) / k, t: (c.top - R.top) / k, b: (c.bottom - R.top) / k }
    }
    let c = read()
    if (first && scroller.current && (c.t < top || c.b > end)) {
      scroller.current.scrollTop += c.t < top ? c.t - top - 50 : c.b - end
      c = read()
    }
    const px = point.current ? (point.current.x - R.left) / k : (c.l + c.r) / 2
    const py = point.current ? (point.current.y - R.top) / k : (c.t + c.b) / 2
    const w = pop.offsetWidth
    const h = pop.scrollHeight
    let most = end - top
    let { x, y } = at.current
    const right = c.r + G + w <= W - 12
    if ((!now.current.line || by.tagName === 'BUTTON') && (right || c.l - G - w >= 12)) {
      x = right ? c.r + G : c.l - G - w
      y = first ? fit(c.t, top, Math.max(top, end - h)) : Math.max(top, Math.min(y, end - h))
    } else {
      const below = end - c.b - G
      const over = c.t - G - top
      const down = h <= below || below >= over
      if (Math.max(below, over) < 300) {
        x = fit(c.l + W * 0.4, 12, W - w - 12)
        y = fit(c.t, top, Math.max(top, end - h))
      } else {
        most = down ? below : over
        if (first) x = fit(px - w / 2, 12, W - w - 12)
        y = down ? c.b + G : c.t - G - Math.min(h, most)
      }
    }
    at.current = { x, y }
    pop.style.maxHeight = `${Math.max(200, Math.round(most))}px`
    place(x, y)
    if (first) pop.style.transformOrigin = `${Math.round(px - x)}px ${Math.round(py - y)}px`
  }, [room, scroller, point])

  // Opened, or about something else now.
  useLayoutEffect(() => {
    const pop = box.current
    if (!pop) return
    if (going.current) {
      going.current.onfinish = null
      going.current.cancel()
      going.current = null
    }
    const stays = held.current
    held.current = false
    put(!stays)
    if (stays) pop.scrollTop = 0
    if (!pop.contains(document.activeElement)) pop.focus({ preventScroll: true })
    if (calm()) return
    pop.animate?.(stays ? [{ opacity: 0.3 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: stays ? 160 : 220, easing: stays ? 'linear' : 'cubic-bezier(.2, .8, .2, 1)' })
  }, [what, put, held])

  const close = useCallback((back = false) => {
    const pop = box.current
    const by = now.current.near()
    if (going.current) return
    if (back) (by?.tagName === 'BUTTON' ? by : by?.querySelector('button'))?.focus({ preventScroll: true })
    if (!pop?.animate || calm()) return now.current.onGone()
    const last = pop.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 110, easing: 'ease-in', fill: 'forwards' })
    last.onfinish = () => now.current.onGone()
    going.current = last
  }, [])
  useEffect(() => {
    shut.current = close
    return () => { shut.current = () => undefined }
  }, [shut, close])
  useEscape(true, () => close(true))

  useEffect(() => {
    // Its own presses, a list's and what stands on the page to be pressed decide themselves; any other closes it.
    const away = (e: MouseEvent) => {
      const t = e.target
      if (!(t instanceof Element) || !t.isConnected || box.current?.contains(t) || t.closest('[data-do]')) return
      const layer = t.closest('[data-mv]')
      if (layer && !layer.hasAttribute('data-mv-room')) return
      close()
    }
    const again = () => put(false)
    const el = scroller.current
    const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(again)
    if (box.current) for (const x of box.current.children) eye?.observe(x)
    document.addEventListener('click', away)
    el?.addEventListener('scroll', again, { passive: true })
    window.addEventListener('resize', again)
    return () => {
      eye?.disconnect()
      document.removeEventListener('click', away)
      el?.removeEventListener('scroll', again)
      window.removeEventListener('resize', again)
    }
  }, [close, put, scroller, what])

  return (
    <div ref={box} className={`${f.mv} ${s.pop} ${className}`} style={{ '--mv-zoom': zoomOf(room.current) } as CSSProperties} data-mv="" role="dialog" aria-label={label} tabIndex={-1}>
      {children}
    </div>
  )
}
