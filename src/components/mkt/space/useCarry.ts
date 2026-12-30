'use client'

import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent as Press, type RefObject } from 'react'
import type { SpaceLane, SpaceStep } from '@/lib/marketing/space-lanes'
import { clickOn, isOn } from '../frame/press'
import { calm } from './useGlide'

// Take a card and drop it in its next lane (note 02; the prototype's `grab`): the same steps as its buttons. A mouse lifts it
// once it moves, a finger once it has held it; the lanes it may go to light up, the others step back; near an edge the page
// scrolls. What still has to be filled in or looked at shakes its head — its button leads to it. Let go anywhere else, or
// Esc, it goes back — before it left its own place, it was a press (frame/press.ts). A finger that held a card and let go
// without moving gets its list, as a right click.

export type Moves = Partial<Record<SpaceLane, SpaceStep>> | null | undefined
export interface Held {
  key: string
  from: SpaceLane
  to: readonly SpaceLane[]
  over: SpaceLane | null
}

const LIFT = 300
const FAR = 6
const EDGE = 72
const EASE = 'cubic-bezier(.2, .8, .2, 1)'

interface Grip {
  x: number
  y: number
  up: boolean
  /** Lets go of it as it is: `back`, to where it was. */
  end: (back: boolean) => void
}

export function useCarry({ board, scroller, moves, onLift, onDrop, onHeld }: {
  board: RefObject<HTMLElement | null>
  scroller: RefObject<HTMLElement | null>
  /** Where a card may go; null: its page first; undefined: nowhere. */
  moves: (key: string) => Moves
  onLift: () => void
  onDrop: (key: string, what: SpaceStep) => void
  /** Held by a finger and let go where it was. */
  onHeld: (el: HTMLElement, at: { clientX: number; clientY: number }) => void
}) {
  const [held, setHeld] = useState<Held | null>(null)
  const grip = useRef<Grip | null>(null)
  const quietTo = useRef(0)
  const on = useRef({ moves, onLift, onDrop, onHeld })
  on.current = { moves, onLift, onDrop, onHeld }

  const letGo = useCallback(() => grip.current?.end(true), [])
  useEffect(() => () => grip.current?.end(false), [])
  // The page stays where it is under a finger that carries a card.
  useEffect(() => {
    const el = board.current
    if (!el) return
    const hold = (e: TouchEvent) => { if (grip.current?.up && e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', hold, { passive: false })
    return () => el.removeEventListener('touchmove', hold)
  })

  const grab = (e: Press<HTMLElement>) => {
    if (e.button || !e.isPrimary || grip.current) return
    const target = e.target as Element
    const el = target.closest<HTMLElement>('article[data-row]')
    const lane = el?.closest<HTMLElement>('[data-lane]')
    if (!el || !lane || target.closest('button')) return
    const key = el.dataset.row ?? ''
    const from = lane.dataset.lane as SpaceLane
    // What one is in charge of is looked at there; it is taken on in its own lane.
    if (from === 'charge') return
    const may = on.current.moves(key)
    if (may === undefined) return
    const { pointerId, pointerType, clientX: x0, clientY: y0 } = e
    const touch = pointerType !== 'mouse'
    const place = el.getBoundingClientRect()
    const k = place.width / el.offsetWidth || 1
    const box = scroller.current
    const top = box?.scrollTop ?? 0
    const to = Object.keys(may ?? {}) as SpaceLane[]
    let far = false
    let left = false
    let over: SpaceLane | null = null
    let frame = 0

    const quiet = () => { quietTo.current = performance.now() + 350 }
    const g: Grip = {
      x: x0, y: y0, up: false,
      end: back => {
        window.clearTimeout(timer)
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', drop)
        window.removeEventListener('pointercancel', cancel)
        window.removeEventListener('keydown', esc, true)
        grip.current = null
        setHeld(null)
        const was = el.style.transform
        el.style.transform = ''
        if (back && was && !calm()) el.animate?.([{ transform: was, zIndex: 3 }, { transform: 'none', zIndex: 3 }], { duration: 220, easing: EASE })
      },
    }
    /** Over before the button came up: letting go of it opens nothing, whenever that is. */
    const mute = () => {
      const after = () => {
        quiet()
        window.removeEventListener('pointerup', after)
        window.removeEventListener('pointercancel', after)
      }
      window.addEventListener('pointerup', after)
      window.addEventListener('pointercancel', after)
    }
    const no = () => {
      g.end(false)
      mute()
      const b = el.querySelector<HTMLElement>('button')
      const ink = 'rgb(var(--mv-ink))'
      if (!calm()) el.animate?.([0, -5, 5, -3, 3, 0].map(n => ({ transform: `translateX(${n}px)` })), { duration: 280 })
      b?.animate?.([{ boxShadow: `0 0 0 2px ${ink}` }, { boxShadow: `0 0 0 2px ${ink}`, offset: 0.7 }, { boxShadow: '0 0 0 2px transparent' }], { duration: 900 })
    }
    const lift = () => {
      if (g.up) return
      if (!may) return no()
      g.up = true
      window.getSelection?.()?.removeAllRanges()
      on.current.onLift()
      setHeld({ key, from, to, over: null })
      frame = requestAnimationFrame(draw)
    }
    /** The lane it is over, or right beside: none while it is still over its own. */
    const find = (): SpaceLane | null => {
      const f = lane.getBoundingClientRect()
      if (!far || (g.x >= f.left && g.x <= f.right && g.y >= f.top && g.y <= f.bottom)) return null
      let best: SpaceLane | null = null
      let near = Infinity
      for (const t of board.current?.querySelectorAll<HTMLElement>('[data-drop]') ?? []) {
        const r = t.getBoundingClientRect()
        const dx = Math.max(r.left - g.x, 0, g.x - r.right)
        const dy = Math.max(r.top - g.y, 0, g.y - r.bottom)
        if (dx <= 24 * k && dx * 4 + dy < near) {
          near = dx * 4 + dy
          best = t.dataset.lane as SpaceLane
        }
      }
      return best
    }
    const draw = () => {
      if (box && far) {
        const b = box.getBoundingClientRect()
        if (g.y > b.bottom - EDGE * k) box.scrollTop += 9
        else if (g.y < b.top + (EDGE + 40) * k) box.scrollTop -= 9
      }
      el.style.transform = `translate(${(g.x - x0) / k}px, ${(g.y - y0) / k + (box?.scrollTop ?? 0) - top}px) scale(1.03)`
      const now = find()
      if (now !== over) {
        over = now
        setHeld({ key, from, to, over })
      }
      frame = requestAnimationFrame(draw)
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      g.x = ev.clientX
      g.y = ev.clientY
      left ||= !isOn(place, g.x, g.y)
      if (Math.hypot(g.x - x0, g.y - y0) < FAR) return
      if (!g.up) {
        // A finger that moves first scrolls the page.
        if (touch) return g.end(false)
        if (!may && !left) return
        lift()
        if (!may) return
      }
      far = true
    }
    const drop = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      if (!g.up) return g.end(false)
      const where = far ? find() : null
      const what = where && may?.[where]
      if (what) {
        quiet()
        // Where it was let go is where it glides on from.
        on.current.onDrop(key, what)
        return g.end(false)
      }
      g.end(true)
      if (touch && !far) on.current.onHeld(el, { clientX: g.x, clientY: g.y })
      // The browser's own click goes to what lay under the card in the hand.
      if (!touch && !left) clickOn(target, ev)
      quiet()
    }
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointerId) g.end(g.up) }
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !g.up) return
      ev.preventDefault()
      ev.stopImmediatePropagation()
      g.end(true)
      mute()
    }
    const timer = touch ? window.setTimeout(lift, LIFT) : 0
    grip.current = g
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', esc, true)
  }

  const stop = (e: MouseEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
  }
  return {
    held,
    letGo,
    /** Whether a card is in the hand: a right click then opens nothing. */
    lifted: () => !!grip.current?.up,
    /** The press that let a card go opens nothing. */
    swallowed: (e: MouseEvent<HTMLElement>) => {
      if (!grip.current?.up && performance.now() > quietTo.current) return false
      stop(e)
      return true
    },
    grab,
  }
}
