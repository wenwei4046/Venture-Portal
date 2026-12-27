import type { Standing } from '@/lib/marketing/buddy/engine'

// Where the Working Buddies stand at the bottom right of a page (Marketing View v2, note 04 — the prototype's `spot`): never in
// the way. Where the page is empty they stand whole; over a card only their heads show; over a button or a field, while the
// page scrolls and with a window open they are gone — for the keys too. A mouse that comes to them finds them standing, unless
// they would stand before something to press. What lies under them is asked of the page itself, so a page need not know of them.
// Outside React, as the engine is.

export type Place = 'stand' | 'peek' | 'away'
export interface Corner {
  /** Whether they may say something now: `e` what happened (`hi`, `done`, `care-water`, …), with `more` of them there too. */
  mayTalk: (e: string, more?: number) => boolean
  /** Nobody can see them. */
  hidden: () => boolean
  /** Looked at again at once: another page. */
  look: () => void
  stop: () => void
}
export interface CornerHost {
  standing: (more?: number) => Standing | null
  /** What one was saying is over. */
  hush: () => void
  /** On a phone they come out on My Space alone. */
  phone: () => boolean
}

/** Over a card their heads show, this many px of them. */
export const HEADS = 58
const EVERY = 700
/** What a person did to them, not the page: always answered. */
const HANDS = /^(poke|pick|fly|land|eat|love|envy|wake|well)$/
/** Said only where there is room for it. */
const SMALL = /^(hi|idle|chat|envy)$/
const PRESS = 'button, a, input, textarea, select, [role="button"], [role="switch"], [contenteditable="true"]'
const THINGS = `${PRESS}, img, video, canvas, svg, h1, h2, h3, p, li, td, th`
/** A list, a small panel or a window is open. */
const OPEN = '[data-mv][role="listbox"], [data-mv][role="menu"], [data-mv][role="dialog"], [aria-modal="true"]'
/** The page itself: the ground they stand on. A window may have a room of its own (New Task), outside `main`: that is none. */
const GROUND = 'main [data-mv-room], [data-mkt-own], main, body'
const CLEAR = /^(transparent|rgba\(\d+, \d+, \d+, 0\))$/

export function keepCorner(host: CornerHost): Corner {
  const over = new AbortController()
  const { signal } = over
  let place: Place = 'stand'
  let since = Date.now()
  let ducked = false
  /** When the mouse was on them last, and when somebody last typed. */
  let met = 0
  let wrote = 0
  let padded: HTMLElement | null = null
  /** What it had said of its own foot. */
  let was = ''
  const waits = new Map<string, ReturnType<typeof setTimeout>>()
  const after = (ms: number, key: string, fn: () => void) => {
    clearTimeout(waits.get(key))
    waits.set(key, setTimeout(() => { waits.delete(key); fn() }, ms))
  }
  const root = () => document.getElementById('bd')
  const theirs = (e: Element) => !!e.closest('#bd, .bd-tab, .bd-skin')

  /** Where the page they stand on ends, and where their stage does, both from the bottom of the window: 0 and 0 — or, in the
   * Marketing app, the top of its tabs, on which they stand: those are no part of the page, and never in their way. */
  function ground(): [low: number, up: number] {
    const tabs = document.querySelector('[data-mkt-tabs]')
    if (!tabs) return [0, 0]
    const h = window.innerHeight
    return [Math.max(0, h - tabs.getBoundingClientRect().top + 2), h - (root()?.getBoundingClientRect().bottom ?? h)]
  }

  /** What lies at a point under them, `x` from the right and `y` from the bottom of the window. */
  const under = (x: number, y: number): Element | undefined =>
    document.elementsFromPoint(window.innerWidth - x, window.innerHeight - y).find(e => {
      if (theirs(e)) return false
      // The clear sheet under a list that is open catches presses; what stands there is what is under it.
      const c = getComputedStyle(e)
      return !(c.position === 'fixed' && CLEAR.test(c.backgroundColor) && !e.childElementCount)
    })
  /** 0: the empty page. 1: a card, a button, words. 2: a window, or what dims the page behind one. */
  function solid(from: Element, seen: Map<Element, CSSStyleDeclaration>): 0 | 1 | 2 {
    for (let e: Element | null = from; e; e = e.parentElement) {
      if (e.matches('[aria-modal="true"]')) return 2
      if (e.matches(GROUND)) return 0
      let c = seen.get(e)
      if (!c) seen.set(e, (c = getComputedStyle(e)))
      if (!CLEAR.test(c.backgroundColor)) {
        const box = e.getBoundingClientRect()
        return c.position === 'fixed' && box.width > window.innerWidth * 0.7 && box.height > window.innerHeight * 0.9 ? 2 : 1
      }
      if (c.backgroundImage !== 'none' || e.matches(THINGS)) return 1
    }
    return 0
  }
  /** Is there something to press behind them, between these heights? */
  function hits(s: Standing, from: number, to: number): boolean {
    for (let x = 10; x <= s.wide; x += 22) for (let y = from; y <= to; y += 22) if (under(x, y)?.closest(PRESS)) return true
    return false
  }
  /** They may stand: nothing to press is behind the whole of them. */
  const free = (s: Standing) => {
    const [low, up] = ground()
    return !hits(s, low + 8, up + s.floor + s.tall)
  }

  function lay(next: Place) {
    const el = root()
    if (el && el.dataset.place !== next) {
      el.dataset.place = next
      el.toggleAttribute('inert', next === 'away')
    }
    if (place === next) return
    place = next
    since = Date.now()
    if (next === 'away') host.hush()
  }
  /** A box that scrolls by itself under them ends a little higher, so its last line is never behind them. The page's own
   * scroller has its room already (frame.module.css), and so has a box that ends in an empty foot of its own (`::after`). */
  function pad(from: Element | undefined) {
    let el = from as HTMLElement | null | undefined
    while (el && !el.matches(GROUND)) {
      const c = getComputedStyle(el)
      if (/auto|scroll/.test(c.overflowY) && el.scrollHeight - (el === padded ? HEADS : 0) > el.clientHeight + 4) break
      el = el.parentElement
    }
    if (!el || el.matches(GROUND) || el.hasAttribute('data-mv-scroll') || parseFloat(getComputedStyle(el, '::after').height) >= HEADS) el = null
    if (el === padded) return
    if (padded) padded.style.paddingBottom = was
    padded = el ?? null
    if (!el) return
    was = el.style.paddingBottom
    el.style.paddingBottom = `${parseFloat(getComputedStyle(el).paddingBottom) + HEADS}px`
  }
  function look() {
    if (document.hidden) return
    const s = host.standing()
    if (!s) return pad(undefined)
    if (s.busy) return lay('stand')
    if (ducked) return lay('away')
    if (window.innerWidth < 700 && !host.phone()) { pad(undefined); return lay('away') }
    const seen = new Map<Element, CSSStyleDeclaration>()
    let full = false
    const [low, up] = ground()
    const heights = [low + 10, ...[0.4, 0.75, 1].map(n => up + s.floor + s.tall * n)]
    for (const at of s.at) for (const x of [at - 0.6 * s.unit, at + 0.6 * s.unit]) for (const y of heights) {
      const e = under(x, y)
      const is = e ? solid(e, seen) : 0
      if (is === 2) return lay('away')
      if (is) full = true
    }
    pad(under(s.at[s.at.length - 1], low + 24))
    const may = free(s)
    if (!full && may) return lay('stand')
    if (hits(s, low + 6, low + HEADS + 4)) return lay('away')
    lay(may && Date.now() - met < 1600 ? 'stand' : 'peek')
  }

  const on = <K extends keyof WindowEventMap>(n: K, f: (e: WindowEventMap[K]) => void) => window.addEventListener(n, f, { passive: true, capture: true, signal })
  on('scroll', e => {
    // A list that scrolls is no page that scrolls.
    if (e.target instanceof Element && e.target.closest('[role="listbox"], [role="dialog"], .bd-skin')) return
    const s = host.standing()
    if (!s || s.busy || s.asks || Date.now() - met < 400) return
    ducked = true
    lay('away')
    after(800, 'duck', () => { ducked = false; look() })
  })
  on('pointerup', () => after(90, 'look', look))
  on('keydown', e => {
    if (e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) wrote = Date.now()
    after(90, 'look', look)
  })
  on('resize', () => after(90, 'look', look))
  on('pointermove', e => {
    if (e.pointerType !== 'mouse' || !(e.target instanceof Element) || !e.target.closest('#bd')) return
    const last = met
    met = Date.now()
    if (place !== 'peek' || met - last < 200) return
    const s = host.standing()
    if (s && free(s)) lay('stand')
  })
  const eye = setInterval(look, EVERY)

  return {
    mayTalk(e, more = 0) {
      if (place === 'away') return false
      if (HANDS.test(e)) return true
      if (Date.now() - wrote < 15_000 || document.querySelector(OPEN)) return false
      if (place === 'stand' && !more) return true
      const s = host.standing(more)
      const [low] = ground()
      if (!s || SMALL.test(e)) return false
      // One more of them must not send them all away again (`look`).
      if (more && hits(s, low + 6, low + HEADS + 4)) return false
      return (more > 0 && free(s)) || !hits(s, low + HEADS + 8, low + HEADS + 116)
    },
    hidden: () => place === 'away' && Date.now() - since > 600,
    look: () => after(260, 'look', look),
    stop() {
      over.abort()
      clearInterval(eye)
      waits.forEach(clearTimeout)
      waits.clear()
      pad(undefined)
    },
  }
}
