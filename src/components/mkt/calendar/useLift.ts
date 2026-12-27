'use client'

import { useEffect, useRef, type PointerEvent as Press, type RefObject } from 'react'
import { addDays } from '@/lib/marketing/board'
import type { CalCard } from '@/lib/marketing/cal-views'
import { reduced } from '@/lib/marketing/motion'
import { dayInWeek, refusal } from '@/lib/marketing/move'
import { isOn } from '../frame/press'
import { dayUnder, weekUnder } from './usePull'
import s from './cal.module.css'

// Take a stage's card to another day (note 11 keeps 24 December's drag): to a day, or in By company to another week of its own
// company. A mouse lifts it once it moves, a finger or a pen once it has held it and moves — held still it gets its list instead. The day it
// may land on lights up, near an edge the page scrolls along; let go where it may not land, or Esc, it goes back — before it left
// its own line, it was a press (frame/press.ts).

const LIFT = 300
const FAR = 6
/** A wider one is carried small, under the pointer, so that it hides no day it may land on. */
const WIDE = 320
const OFF = 12
const EDGE = 72
const EASE = 'cubic-bezier(.2, .8, .2, 1)'

export function useLift({ page, scroller, card, today, from, weeks, columns, busy, onLift, onDrop, onRefused }: {
  page: RefObject<HTMLElement | null>
  scroller: RefObject<HTMLElement | null>
  /** The card on an element (its `data-card`), where one may take it anywhere. */
  card: (id: string) => CalCard | undefined
  today: string
  /** By company: the Monday of its first week, and how many it shows. */
  from: string
  weeks: number
  /** …side by side: a phone has them one after the other, and no place there is a week. */
  columns: boolean
  /** Asked as the press comes, and as a held finger moves: something else has it. */
  busy: () => boolean
  onLift: () => void
  onDrop: (c: CalCard, day: string) => void
  onRefused: (why: string) => void
}) {
  const end = useRef<((back: boolean) => void) | null>(null)
  const held = useRef(false)
  const lifted = useRef(false)
  const now = useRef({ today, from, weeks, busy, onLift, onDrop, onRefused })
  now.current = { today, from, weeks, busy, onLift, onDrop, onRefused }
  useEffect(() => () => end.current?.(false), [])
  // The page stays where it is under a finger that has a card.
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const hold = (e: TouchEvent) => { if (held.current && e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', hold, { passive: false })
    return () => el.removeEventListener('touchmove', hold)
  }, [scroller])

  const grab = (e: Press<HTMLElement>) => {
    if (e.button || e.ctrlKey || !e.isPrimary || end.current || busy()) return
    const el = (e.target as Element).closest<HTMLElement>('[data-card]')
    const c = el && card(el.dataset.card ?? '')
    const root = page.current
    if (!el || !c || !root) return
    const { pointerId, pointerType, clientX: x0, clientY: y0 } = e
    const touch = pointerType !== 'mouse'
    const board = el.closest<HTMLElement>('[data-board]')
    if (board && !columns) return
    let x = x0
    let y = y0
    let ghost: HTMLElement | null = null
    let hot: HTMLElement | null = null
    let frame = 0
    let k = 1
    let home = { left: 0, top: 0 }
    let left = false

    /** The day it would land on: none off the days, or where it stands already. */
    const land = (): { day: string; at: HTMLElement } | null => {
      const { today: t, from: f, weeks: n } = now.current
      if (board) {
        const box = board.getBoundingClientRect()
        if (y < box.top - 24 || y > box.bottom + 24 || x < box.left || x > box.right) return null
        const week = weekUnder(board, x, n)
        const day = dayInWeek(addDays(f, week * 7), c, t)
        return day ? { day, at: board } : null
      }
      const day = dayUnder(x, y)
      const at = day ? document.elementsFromPoint(x, y).find((q): q is HTMLElement => q instanceof HTMLElement && q.dataset.day === day) : undefined
      return day && at ? { day, at } : null
    }
    const cool = () => {
      hot?.removeAttribute('data-hot')
      hot?.style.removeProperty('--hot')
      hot = null
    }
    const aim = () => {
      const l = land()
      const ok = l && l.day !== c.on && !refusal(c.move, l.day, now.current.today) ? l : null
      if (ok?.at !== hot) cool()
      if (!ok) return
      hot = ok.at
      hot.setAttribute('data-hot', '')
      if (board) hot.style.setProperty('--hot', String(weekUnder(board, x, now.current.weeks)))
    }
    const draw = () => {
      const box = scroller.current
      if (box) {
        const b = box.getBoundingClientRect()
        if (y > b.bottom - EDGE * k) box.scrollTop += 9
        else if (y < b.top + (EDGE + 40) * k) box.scrollTop -= 9
      }
      if (ghost) ghost.style.transform = `translate(${home.left + (x - x0) / k}px, ${home.top + (y - y0) / k}px)`
      aim()
      frame = requestAnimationFrame(draw)
    }
    const lift = () => {
      now.current.onLift()
      window.getSelection?.()?.removeAllRanges()
      const R = root.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      k = R.width / root.offsetWidth || 1
      const wide = box.width / k > WIDE
      home = wide ? { left: (x0 - R.left) / k + OFF, top: (y0 - R.top) / k + OFF } : { left: (box.left - R.left) / k, top: (box.top - R.top) / k }
      const copy = el.cloneNode(true) as HTMLElement
      for (const a of ['data-row', 'data-card', 'data-on', 'href']) copy.removeAttribute(a)
      copy.setAttribute('aria-hidden', 'true')
      copy.classList.add(s.ghost)
      if (wide) copy.classList.add(s.small)
      else copy.style.width = `${box.width / k}px`
      copy.style.transform = `translate(${home.left}px, ${home.top}px)`
      root.append(copy)
      ghost = copy
      held.current = lifted.current = true
      el.setAttribute('data-lifted', '')
      root.classList.add(s.carry)
      frame = requestAnimationFrame(draw)
    }
    const stop = (back: boolean) => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', esc, true)
      end.current = null
      held.current = lifted.current = false
      cool()
      root.classList.remove(s.carry)
      const copy = ghost
      ghost = null
      const gone = () => {
        copy?.remove()
        el.removeAttribute('data-lifted')
      }
      if (!copy || !back || reduced() || !copy.animate) return gone()
      const box = el.getBoundingClientRect()
      const R = root.getBoundingClientRect()
      copy.animate([{ transform: copy.style.transform }, { transform: `translate(${(box.left - R.left) / k}px, ${(box.top - R.top) / k}px)` }], { duration: 220, easing: EASE }).finished.then(gone, gone)
    }
    /** The press that let a card go opens nothing. */
    const quiet = () => {
      const eat = (v: Event) => { v.stopPropagation(); v.preventDefault() }
      window.addEventListener('click', eat, true)
      window.setTimeout(() => window.removeEventListener('click', eat, true), touch ? 350 : 60)
    }
    const move = (v: PointerEvent) => {
      if (v.pointerId !== pointerId) return
      x = v.clientX
      y = v.clientY
      left ||= !isOn(el.getBoundingClientRect(), x, y)
      if (ghost || Math.hypot(x - x0, y - y0) < FAR) return
      // A finger that moves first scrolls the page; one whose hold opened the list has that.
      if ((touch && !held.current) || now.current.busy()) return stop(false)
      lift()
    }
    const up = (v: PointerEvent) => {
      if (v.pointerId !== pointerId) return
      if (!ghost) return stop(false)
      x = v.clientX
      y = v.clientY
      const l = land()
      if (left || touch) quiet()
      if (!left || !l || l.day === c.on) return stop(true)
      const why = refusal(c.move, l.day, now.current.today)
      stop(!!why)
      if (why) now.current.onRefused(why)
      else now.current.onDrop(c, l.day)
    }
    const cancel = (v: PointerEvent) => { if (v.pointerId === pointerId) stop(true) }
    const esc = (v: KeyboardEvent) => {
      if (v.key !== 'Escape' || !ghost) return
      v.preventDefault()
      v.stopImmediatePropagation()
      stop(true)
      window.addEventListener('pointerup', quiet, { once: true })
    }
    const timer = touch ? window.setTimeout(() => { held.current = true }, LIFT) : 0
    end.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', esc, true)
  }
  return {
    grab,
    /** Whether a card is in the hand: a finger held on it then opens no list. */
    lifted: () => lifted.current,
  }
}
