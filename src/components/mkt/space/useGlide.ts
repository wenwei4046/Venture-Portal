'use client'

import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'

// One step on, and the card glides from its lane to the next (note 02; the prototype's `glide`): every card is where it was
// for a moment, then goes to where it now stands — the one that moved slower, over the others. Where it went out of sight,
// the page is told so. Nothing moves for whoever asked for less motion.

const EASE = 'cubic-bezier(.2, .8, .2, 1)'
const WAIT = 600

export const calm = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

interface Before {
  key: string
  was: Map<string, { el: HTMLElement; box: DOMRect }>
  /** The key that was pressed: the focus goes on with the card. */
  keys: boolean
  until: number
}

/** The place of a card under In charge: its task may have one in another lane besides, and that is the one that goes on. */
export const CHARGE = 'charge:'
const spots = (root: HTMLElement | null) => [...(root?.querySelectorAll<HTMLElement>('[data-spot]') ?? [])]

/** `landed`: told once the card has moved — is it in sight where it now stands? `spot`: a place of its own on the page; `row`:
 * the task it is of. */
export function useGlide(root: RefObject<HTMLElement | null>, scroller: RefObject<HTMLElement | null>, landed: (key: string, seen: boolean) => void) {
  const before = useRef<Before | null>(null)
  const note = useCallback((key: string) => {
    const was: Before['was'] = new Map(spots(root.current).map(el => [el.dataset.spot ?? '', { el, box: el.getBoundingClientRect() }]))
    const on = document.activeElement
    before.current = { key, was, until: performance.now() + WAIT, keys: on instanceof HTMLElement && !!on.closest(`[data-spot]`) && on.matches(':focus-visible') }
  }, [root])

  useLayoutEffect(() => {
    const b = before.current
    if (!b) return
    if (performance.now() > b.until) { before.current = null; return }
    const now = spots(root.current)
    const its = now.filter(el => el.dataset.row === b.key && !el.dataset.spot?.startsWith(CHARGE))
    const own = its.find(el => el.offsetWidth > 0) ?? its[0] ?? null
    const from = own && b.was.get(own.dataset.spot ?? '')
    const box = own?.getBoundingClientRect()
    // Not drawn again yet: its lane has not changed, nor its place in it.
    if (own && from && own === from.el && box && Math.abs(box.top - from.box.top) + Math.abs(box.left - from.box.left) < 2) return
    before.current = null
    const R = scroller.current?.getBoundingClientRect()
    const shown = !!own && !!box && own.offsetWidth > 0
    landed(b.key, shown && !(R && (box.top < R.top + 60 || box.top > R.bottom - 60)))
    if (b.keys && shown && (!document.activeElement || document.activeElement === document.body)) {
      const step = own.querySelector<HTMLElement>('button:not(:disabled)') ?? own.querySelector<HTMLElement>('a[href]') ?? own
      step.focus({ preventScroll: true })
    }
    if (calm()) return
    for (const el of now) {
      const a = b.was.get(el.dataset.spot ?? '')?.box
      if (!a || !el.animate || !a.width) continue
      const c = el.getBoundingClientRect()
      const k = c.width / el.offsetWidth || 1
      const [x, y] = [(a.left - c.left) / k, (a.top - c.top) / k]
      if (!c.width || Math.abs(x) + Math.abs(y) < 2) continue
      const mine = el === own
      // A line of a quiet list has no ground of its own while it flies.
      const ground = mine && !el.matches('article') ? { position: 'relative', background: 'rgb(var(--mv-sheet))', boxShadow: '0 8px 24px -8px rgb(var(--mv-black) / .3)' } : {}
      el.animate([{ transform: `translate(${x}px, ${y}px)`, zIndex: mine ? 3 : 1, ...ground }, { transform: 'none', zIndex: mine ? 3 : 1, ...ground }], { duration: mine ? 340 : 240, easing: EASE })
    }
  })

  return note
}
