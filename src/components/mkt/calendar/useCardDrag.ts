'use client'

import { useEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { spring, type Spring } from '@/lib/marketing/motion'
import s from './glass.module.css'

// InHub's lifted card (js/app.js): with a mouse it lifts as soon as it is moved, with a finger once it is held, so that a
// swipe still scrolls. It leans into the movement, a place it may land on lights up, near an edge the page scrolls along,
// and let go it lands where it now belongs or springs home. Escape lets it go.

const live = (root: HTMLElement, id: string) =>
  [...root.querySelectorAll<HTMLElement>('[data-id]')].find(n => n.dataset.id === id && !n.closest('[data-leaving]')) ?? null

/** Whether a card is held right now: the previews and the buddies' own dragging keep out of the way. */
export const dragging = () => typeof document !== 'undefined' && document.body.dataset.mktDrag === '1'

export interface DragRules {
  may: (id: string) => boolean
  /** null: it may land there; '' nothing would change; words: why not. */
  check: (id: string, place: DOMStringMap) => string | null
  /** The card is put there at once — the page is drawn again before this returns. */
  drop: (id: string, place: DOMStringMap) => void
  refused: (why: string) => void
}

export function useCardDrag(root: RefObject<HTMLElement | null>, rules: DragRules) {
  const now = useRef(rules)
  useEffect(() => {
    now.current = rules
  })
  useEffect(() => {
    const host = root.current
    if (!host) return
    let over: (() => void) | null = null

    const down = (e: PointerEvent) => {
      if (e.button || e.ctrlKey || !e.isPrimary || over || !(e.target instanceof Element)) return
      const el = e.target.closest<HTMLElement>('[data-id]')
      const id = el?.dataset.id
      if (!el || !id || !host.contains(el) || el.closest('[data-leaving]') || !now.current.may(id)) return
      const touch = e.pointerType === 'touch'
      const scroller = host.closest('main')
      const wide = el.closest<HTMLElement>('[data-wide]')
      let x0 = e.clientX
      let y0 = e.clientY
      let x = x0
      let y = y0
      let fly: HTMLElement | null = null
      let sp: Spring | null = null
      let home = el.getBoundingClientRect()
      let moved = false
      let hold = 0
      let still = 0
      let pan = 0
      let lean = 0
      let hot: HTMLElement | null = null

      const spot = () => {
        const all = document.elementsFromPoint(x, y)
        if (all.some(n => n.closest('[data-bar]'))) return null
// By the nearest place around what is hit: a table's row is never hit itself, only its cells.
        for (const n of all) {
          const d = n.closest<HTMLElement>('[data-drop]')
          if (d && host.contains(d)) return d
        }
        return null
      }
      const aim = () => {
        const d = moved ? spot() : null
        const ok = d && now.current.check(id, d.dataset) === null ? d : null
        if (ok === hot) return
        hot?.classList.remove(s.hot)
        ok?.classList.add(s.hot)
        hot = ok
      }
      const roll = () => {
        const push = (v: number, max: number) => (v < 70 ? (v - 70) / 6 : v > max - 70 ? (v - max + 70) / 6 : 0)
        if (moved) {
          const box = scroller?.getBoundingClientRect()
          const dy = box ? push(y - box.top, box.height) : push(y, window.innerHeight)
          if (dy) (scroller ?? window).scrollBy(0, Math.max(-16, Math.min(16, dy)))
          if (wide) {
            const r = wide.getBoundingClientRect()
            const dx = push(x - r.left, r.width)
            if (dx) wide.scrollLeft += Math.max(-16, Math.min(16, dx))
          }
        }
        aim()
        pan = requestAnimationFrame(roll)
      }
      const lift = () => {
        document.body.dataset.mktDrag = '1'
        window.getSelection()?.removeAllRanges()
        home = el.getBoundingClientRect()
        const box = document.createElement('div')
        const ink = getComputedStyle(el)
        box.className = s.fly
        box.setAttribute('aria-hidden', 'true')
        box.style.width = `${home.width}px`
        box.style.fontSize = getComputedStyle(el.parentElement ?? el).fontSize
        box.style.color = ink.color
        box.style.transformOrigin = `${x0 - home.left}px ${y0 - home.top}px`
        const copy = el.cloneNode(true) as HTMLElement
        copy.removeAttribute('data-kin')
        copy.removeAttribute('data-id')
        copy.removeAttribute('href')
        box.append(copy)
        ;(host.closest('.mkt-shell') ?? document.body).append(box)
        fly = box
        el.classList.add(s.lifted)
        sp = spring(p => {
          box.style.transform = `translate(${p.x}px,${p.y}px) rotate(${p.a}deg) scale(${p.s})`
        })
        sp.jump({ x: home.left, y: home.top, a: 0, s: 1 })
        pan = requestAnimationFrame(roll)
      }
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return
        const far = Math.hypot(ev.clientX - x0, ev.clientY - y0)
        if (!fly) {
          if (touch) {
            x = ev.clientX
            y = ev.clientY
            if (far > 10) stop()
            return
          }
          if (far < 6) return
          lift()
        }
        if (far >= 6) moved = true
        lean = lean * 0.8 + Math.max(-7, Math.min(7, (ev.clientX - x) * 0.7)) * 0.2
        x = ev.clientX
        y = ev.clientY
        sp?.to({ x: home.left + x - x0, y: home.top + y - y0, a: lean * 0.9, s: 1.05 }, 0.16, 0.1)
        window.clearTimeout(still)
        still = window.setTimeout(() => {
          lean = 0
          sp?.to({ a: 0 }, 0.35, 0.25)
        }, 70)
      }
      const stop = (ev?: PointerEvent) => {
        if (ev && ev.pointerId !== e.pointerId) return
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', stop)
        window.removeEventListener('pointercancel', stop)
        window.removeEventListener('keydown', key, true)
        window.clearTimeout(hold)
        window.clearTimeout(still)
        cancelAnimationFrame(pan)
        over = null
        const box = fly
        const at = sp
        if (!box || !at) return
        // The click that ends a drag opens nothing.
        const eat = (c: Event) => {
          c.stopPropagation()
          c.preventDefault()
        }
        window.addEventListener('click', eat, true)
        window.setTimeout(() => window.removeEventListener('click', eat, true), touch ? 350 : 30)
        const to = hot
        hot?.classList.remove(s.hot)
        const d = ev?.type === 'pointerup' && moved ? spot() : null
        let land = el
        if (d && d === to) {
          flushSync(() => now.current.drop(id, d.dataset))
          land = live(host, id) ?? el
          land.classList.add(s.lifted)
        } else if (d) {
          const why = now.current.check(id, d.dataset)
          if (why) now.current.refused(why)
        }
        delete document.body.dataset.mktDrag
        const done = () => {
          cancelAnimationFrame(pan)
          land.classList.remove(s.lifted)
          el.classList.remove(s.lifted)
          box.remove()
        }
        if (!land.isConnected || !land.offsetParent) {
          at.to({ s: 0.8 }, 0.15, 0, done)
          return
        }
        // The page may still be closing up around where it lands: the place is followed.
        const goal = () => {
          const r = land.getBoundingClientRect()
          at.to({ x: r.left, y: r.top, a: 0, s: 1 }, 0.42, 0.26, done)
        }
        const chase = () => {
          if (!box.isConnected) return
          if (!land.isConnected) {
            at.stop()
            done()
            return
          }
          goal()
          if (box.isConnected) pan = requestAnimationFrame(chase)
        }
        goal()
        if (box.isConnected) pan = requestAnimationFrame(chase)
      }
      const key = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return
        ev.preventDefault()
        ev.stopPropagation()
        stop()
      }
      if (touch) {
        hold = window.setTimeout(() => {
          if (!el.isConnected) return stop()
          x0 = x
          y0 = y
          lift()
          sp?.to({ s: 1.05 }, 0.3, 0.3)
          navigator.vibrate?.(8)
        }, 350)
      }
      over = () => stop()
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
      window.addEventListener('keydown', key, true)
    }
    // While a card is held the page does not scroll under the finger, nor open the finger's own menu.
    const held = (e: Event) => {
      if (dragging() && e.cancelable) e.preventDefault()
    }
    const native = (e: Event) => e.preventDefault()
    host.addEventListener('pointerdown', down)
    host.addEventListener('dragstart', native)
    host.addEventListener('touchmove', held, { passive: false })
    host.addEventListener('contextmenu', held)
    return () => {
      over?.()
      host.removeEventListener('pointerdown', down)
      host.removeEventListener('dragstart', native)
      host.removeEventListener('touchmove', held)
      host.removeEventListener('contextmenu', held)
      delete document.body.dataset.mktDrag
    }
  }, [root])
}
