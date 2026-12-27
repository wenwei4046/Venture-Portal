import type { Standing } from '@/lib/marketing/buddy/engine'

// Where the Working Buddies stand at the bottom right of a page (Marketing View v2, note 04 — the prototype's `spot`): never in
// the way. **Nothing that is there to be read, looked at or pressed is ever behind them** (27 Dec 2026, the user on his live test:
// "Working Buddy 盖住右下角的字"): where the page is empty they stand whole, over a card that is blank there only their heads show, and
// over a word, a picture, a button or a field, while the page scrolls and with a window open they are gone — for the keys too. Over
// words they come up only to say something, and go again with it; over something to press not even then. A mouse that comes to them
// finds them standing, where that covers nothing. What lies under them is asked of the page itself, so a page need not know of them.
// Outside React, as the engine is.

export type Place = 'stand' | 'peek' | 'away'
export interface Corner {
  /** Whether they may say something now: `e` what happened (`hi`, `done`, `care-water`, …), with `more` of them there too. */
  mayTalk: (e: string, more?: number) => boolean
  /** Nobody can see them. */
  hidden: () => boolean
  /** Looked at again in a moment: another page. */
  look: () => void
  /** One of them is about to say something: they come up now, where they may. */
  rise: () => void
  /** Where a card of this size covers nothing, for what cannot be said down here: down the right edge from under the page's bar, the
   * first such place; or in the menu, between its last row and its foot, the lowest. */
  nook: (at: 'edge' | 'menu', size: { w: number; h: number }) => Box | null
  /** Nothing to read or press came to lie under it, and no window opened. */
  empty: (box: Box) => boolean
  stop: () => void
}
export interface CornerHost {
  standing: (more?: number) => Standing | null
  /** What one was saying is over. */
  hush: () => void
  /** On a phone they come out on My Space alone. */
  phone: () => boolean
}

/** Over a card they stand this many px lower, and their heads show: about as many of them. */
export const HEADS = 58
const EVERY = 700
/** What a person did to them, not the page: always answered. */
const HANDS = /^(poke|pick|fly|land|eat|love|envy|wake|well)$/
/** Said only where there is room for it. */
const SMALL = /^(hi|idle|chat|envy)$/
const PRESS = 'button, a, input, textarea, select, [role="button"], [role="switch"], [contenteditable="true"]'
/** Drawn, to be looked at. */
const DRAWN = 'img, video, canvas, svg'
/** A line of a list, a small card: such a part of the page is gone through whole. Of a taller one only what is written in it itself. */
const PART = 120
/** A bar, a dot, a chip is no taller: its colour says something. */
const BAR = 24
export interface Box { left: number; top: number; right: number; bottom: number }
const THINGS = `${PRESS}, img, video, canvas, svg, h1, h2, h3, p, li, td, th`
/** A list, a small panel or a window is open. */
const OPEN = '[data-mv][role="listbox"], [data-mv][role="menu"], [data-mv][role="dialog"], [aria-modal="true"]'
/** The page itself: the ground they stand on. A window may have a room of its own (New Task), outside `main`: that is none. */
const GROUND = 'main [data-mv-room], [data-mkt-own], main, body'
/** A card stands this far from the window's edge and the menu's, and so far from what is above and under it. */
const EDGE = 12
const APART = 8
/** How finely a place for it is looked for. */
const BAND = 20
const CLEAR = /^(transparent|rgba\(\d+, \d+, \d+, 0\))$/

export function keepCorner(host: CornerHost): Corner {
  const over = new AbortController()
  const { signal } = over
  let place: Place = 'stand'
  let since = Date.now()
  let ducked = false
  /** Gone for nothing but what is written there: to say something they may come up. */
  let words = false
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
  /** Something written or drawn, in the part of the page this stands in, that shows between these edges? */
  function tells(e: Element, zone: Box, gone: Set<Element>): boolean {
    if (e.matches(GROUND)) return false
    let part = e
    for (let up = e.parentElement; up && !up.matches(GROUND) && up.getBoundingClientRect().height <= PART; up = up.parentElement) part = up
    if (gone.has(part)) return false
    gone.add(part)
    const whole = part.getBoundingClientRect().height <= PART
    const text = document.createRange()
    /** As much of it as is not cut off by what it stands in. */
    const shows = (b: Box, of: Element) => {
      let { left, top, right, bottom } = b
      for (let up: Element | null = of; up; up = up === part ? null : up.parentElement) {
        if (!/auto|scroll|hidden|clip/.test(getComputedStyle(up).overflow)) continue
        const c = up.getBoundingClientRect()
        ;[left, top, right, bottom] = [Math.max(left, c.left), Math.max(top, c.top), Math.min(right, c.right), Math.min(bottom, c.bottom)]
      }
      return right - left > 2 && bottom - top > 2 && right > zone.left && left < zone.right && bottom > zone.top && top < zone.bottom
    }
    const seen = (el: Element) => el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false
    const said = (n: Node): boolean => {
      if (n instanceof Element) {
        const box = n.getBoundingClientRect()
        if (!n.matches(DRAWN)) {
          const c = getComputedStyle(n)
          if (!c.backgroundImage.includes('url(') && (n === part || box.height > BAR || CLEAR.test(c.backgroundColor))) return false
        }
        return shows(box, n) && seen(n)
      }
      const of = n.parentElement
      if (n.nodeType !== Node.TEXT_NODE || !of || !n.nodeValue?.trim()) return false
      text.selectNodeContents(n)
      return [...text.getClientRects()].some(b => shows(b, of)) && seen(of)
    }
    if (!whole) return said(part) || [...part.childNodes].some(n => n.nodeType === Node.TEXT_NODE && said(n))
    const all = document.createTreeWalker(part, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    for (let n: Node | null = part; n; n = all.nextNode()) if (said(n)) return true
    return false
  }
  /** What is in this part of the window: something to press; else something to read or look at; else nothing. `whole`: closer, for what is
   * narrow in a tall part, its left edge too, wherever the last step ends, and whatever a mouse shows its hand over. */
  function inZone(zone: Box, whole = false): 'press' | 'words' | null {
    const [w, h] = [window.innerWidth, window.innerHeight]
    const [right, wide, from, to] = [w - zone.right, zone.right - zone.left, h - zone.bottom, h - zone.top]
    const gone = new Set<Element>()
    const across: number[] = []
    for (let x = 10; x <= wide; x += whole ? 10 : 22) across.push(x)
    if (whole) across.push(wide - 1)
    let words = false
    // Its upper edge too.
    for (let y = from; y < to + 14; y += 14) for (const x of across) {
      const e = under(right + x, Math.min(y, to))
      if (e?.closest(PRESS) || (whole && e && getComputedStyle(e).cursor === 'pointer')) return 'press'
      if (e && !words) words = tells(e, zone, gone)
    }
    return words ? 'words' : null
  }
  /** What is at the corner, so wide and between these heights. */
  const behind = ({ wide }: Pick<Standing, 'wide'>, from: number, to: number) => {
    const [w, h] = [window.innerWidth, window.innerHeight]
    return inZone({ left: w - wide, top: h - to, right: w, bottom: h - from })
  }
  function empty(box: Box) {
    if (document.querySelector(OPEN)) return false
    const e = under(window.innerWidth - (box.left + box.right) / 2, window.innerHeight - (box.top + box.bottom) / 2)
    return !(e && solid(e, new Map()) === 2) && !inZone(box, true)
  }
  function nook(at: 'edge' | 'menu', { w, h }: { w: number; h: number }): Box | null {
    if (ducked || window.innerWidth < 700 || Date.now() - wrote < 15_000 || document.querySelector(OPEN)) return null
    const high = h + 2 * APART
    /** From `first` on, up or down, the first run of empty bands high enough. */
    const run = (left: number, first: number, last: number, way: 1 | -1): Box | null => {
      let start = first
      for (let y = first; (last - y) * way >= BAND; y += BAND * way) {
        const end = y + BAND * way
        if (inZone({ left, right: left + w, top: Math.min(y, end), bottom: Math.max(y, end) }, true)) start = end
        else if ((end - start) * way >= high) {
          const top = way > 0 ? start + APART : start - APART - h
          const box = { left, top, right: left + w, bottom: top + h }
          return empty(box) ? box : null
        }
      }
      return null
    }
    if (at === 'edge') {
      const bar = document.querySelector('[data-mv-stage] header')?.getBoundingClientRect().bottom ?? 0
      const s = host.standing()
      const [, up] = ground()
      return run(window.innerWidth - EDGE - w, Math.max(0, bar), window.innerHeight - (s ? up + s.floor + s.tall : 0), 1)
    }
    const menu = document.querySelector('[data-mkt-menu]')?.getBoundingClientRect()
    // Folded to its icons, or a drawer that is shut, it has no room.
    if (!menu || menu.left < 0 || menu.width < w + 2 * EDGE) return null
    return run(menu.left + EDGE, menu.bottom, menu.top, -1)
  }
  /** What is behind their heads, `HEADS` lower than they stand. */
  const heads = (s: Standing) => {
    const [low, up] = ground()
    return behind(s, low + 6, Math.max(low + HEADS + 4, up + s.floor + s.tall - HEADS + 2))
  }
  /** They may stand: nothing at all is behind the whole of them. */
  const free = (s: Standing) => {
    const [low, up] = ground()
    return !behind(s, low + 8, up + s.floor + s.tall)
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
  /** All of them sent home, their paw waits at the edge: over something it is a sliver, until one comes to it. */
  function tuck() {
    const paw = document.querySelector<HTMLElement>('.bd-tab.show')
    const foot = paw ? parseFloat(getComputedStyle(paw).bottom) || 0 : 0
    paw?.classList.toggle('slim', !!behind({ wide: paw.offsetWidth }, foot, foot + paw.offsetHeight))
  }
  function look() {
    if (document.hidden) return
    words = false
    tuck()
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
    const there = heads(s)
    if (there === 'press') return lay('away')
    words = !!there
    if (words) return lay(s.says ? 'peek' : 'away')
    lay((full && Date.now() - met >= 1600) || !free(s) ? 'peek' : 'stand')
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
      if (place === 'away' && (ducked || !words)) return false
      if (HANDS.test(e)) return place !== 'away'
      if (Date.now() - wrote < 15_000 || document.querySelector(OPEN)) return false
      if (place === 'stand' && !more) return true
      const s = host.standing(more)
      const [low] = ground()
      if (!s || SMALL.test(e)) return false
      // One more of them must not send them all away again (`look`).
      if (more && heads(s) === 'press') return false
      return (more > 0 && free(s)) || behind(s, low + HEADS + 8, low + HEADS + 116) !== 'press'
    },
    hidden: () => place === 'away' && Date.now() - since > 600,
    look: () => after(260, 'look', look),
    rise: look,
    nook,
    empty,
    stop() {
      over.abort()
      clearInterval(eye)
      waits.forEach(clearTimeout)
      waits.clear()
      pad(undefined)
    },
  }
}
