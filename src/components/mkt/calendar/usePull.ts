'use client'

import { useEffect, useRef, useState, type PointerEvent as Press } from 'react'
import { addDays } from '@/lib/marketing/board'

// Press on a day and pull to another: a campaign for exactly those (note 11). In By company one pulls over a company's own
// weeks. A mouse's alone — a finger that moves scrolls the page. Esc lets go of it, and the press that ends it opens nothing.

export interface Pulled { from: string; until: string; co: string }
const NEAR = 5

/** The day under a point, whatever lies over it. `only`: what a day is there — the list beside the month has days too. */
export const dayUnder = (x: number, y: number, only = '[data-day]') => document.elementsFromPoint?.(x, y).find((e): e is HTMLElement => e instanceof HTMLElement && e.matches(only))?.dataset.day ?? ''
const DAYS = 'button[data-day]'
/** Which of a company's weeks a point is over. */
export const weekUnder = (board: HTMLElement, x: number, weeks: number) => {
  const box = board.getBoundingClientRect()
  return Math.max(0, Math.min(weeks - 1, Math.floor(((x - box.left) / box.width) * weeks)))
}

export function usePull({ may, from, weeks, columns, co, onStart, onPulled }: {
  /** Asked as the press comes: nothing else is in the way. */
  may: () => boolean
  /** By company: the Monday of its first week, and how many it shows. */
  from: string
  weeks: number
  /** …side by side: a phone has them one after the other, and no place there is a week. */
  columns: boolean
  /** The company in view. */
  co: string
  onStart: () => void
  onPulled: (p: Pulled) => void
}) {
  const [span, setSpan] = useState<Pulled | null>(null)
  const end = useRef<(() => void) | null>(null)
  useEffect(() => () => end.current?.(), [])

  const pull = (e: Press<HTMLElement>) => {
    if (e.button || !e.isPrimary || e.pointerType !== 'mouse' || end.current || !may()) return
    const target = e.target as Element
    const board = target.closest('[data-row], button:not([data-day])') ? null : target.closest<HTMLElement>('[data-board]')
    if (board ? !columns : !target.closest(DAYS)) return
    const x0 = e.clientX
    const whose = board?.dataset.board ?? co
    const at = (v: { clientX: number; clientY: number }) => (board ? addDays(from, 7 * weekUnder(board, v.clientX, weeks)) : dayUnder(v.clientX, v.clientY, DAYS))
    const a = at(e)
    if (!a) return
    let b = a
    let far = false
    const both = (): Pulled => {
      const [first, last] = a < b ? [a, b] : [b, a]
      return { from: first, until: board ? addDays(last, 6) : last, co: whose }
    }
    const move = (v: PointerEvent) => {
      if (board && !far && Math.abs(v.clientX - x0) < NEAR) return
      const d = at(v)
      if (!d || (far && d === b)) return
      if (!far && (d !== a || board)) {
        far = true
        window.getSelection?.()?.removeAllRanges()
        onStart()
      }
      b = d
      if (far) setSpan(both())
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('keydown', esc, true)
      end.current = null
      setSpan(null)
    }
    const up = () => {
      stop()
      if (!far) return
      const eat = (v: Event) => { v.stopPropagation(); v.preventDefault() }
      window.addEventListener('click', eat, true)
      window.setTimeout(() => window.removeEventListener('click', eat, true), 60)
      if (a !== b || board) onPulled(both())
    }
    const esc = (v: KeyboardEvent) => {
      if (v.key !== 'Escape') return
      v.stopPropagation()
      const was = far
      stop()
      // Its button is still down: letting go of it presses no day.
      if (!was) return
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', eat, { capture: true, once: true })
      window.addEventListener('pointerup', () => window.setTimeout(() => window.removeEventListener('click', eat, true), 60), { once: true })
    }
    end.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('keydown', esc, true)
  }
  return { span, pull }
}
