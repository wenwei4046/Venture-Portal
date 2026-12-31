'use client'

import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type SyntheticEvent,
} from 'react'
import Link from 'next/link'
import { useEscape } from '@/components/hrv/overlay'
import CoMark, { type MarkedCo } from './CoMark'
import EnterKey from './EnterKey'
import { Icon, type IconName } from './icons'
import { Layer, listOf, rove } from './Layer'
import { onSheets, useKeyboard } from './onSheet'
import s from './frame.module.css'

// The one list of the new look (note 01; the prototype's `choose`): every choice, every + and every right click opens this
// one. It opens at what was pressed and never covers it — under it, over it when there is more room there — inside the
// page, 12px from its edges; a right click's stands at the pointer. A pick, a press elsewhere, Esc or its opener scrolled
// away closes it; Esc and a pick made with the keys give the focus back. A list may search itself, or be a small window
// of its own (a month to pick a day from, a sub-task). On a phone it is a sheet from below, headed by what it is (note 18).

export interface DropItem {
  name: string
  /** What it chooses; the tick stands at the one the list has as `now`. */
  v?: string
  icon?: IconName
  /** Its own picture, in the sign's place. */
  pic?: string
  /** A person: the letter on their tint. */
  face?: { letter: string; hue: number }
  /** A series of products: the dot of its colour, by its look (`data-pv`, globals.css). */
  dot?: string
  note?: string
  /** What it means, under the pointer. */
  tip?: string
  off?: boolean
  /** Set apart from those before it. */
  gap?: boolean
  href?: string
  /** What else the search finds it by. */
  words?: string
  /** A company: its mark before the words — or, `of`, whose it is, after them. */
  co?: MarkedCo
  of?: MarkedCo
  /** The colour of its sign. */
  tone?: string
  /** How far in it stands, for what stands in something else. */
  deep?: number
  /** A line that leads to the next list, or back to the one before. */
  way?: 'next' | 'back'
  /** Stays at the foot of a list that is searched, whatever is typed: it makes a new one. */
  always?: boolean
  /** `next` opens another list in this one's place. */
  do?: (next: (list: DropList) => void) => void
}

export interface DropApi {
  close: (back?: boolean) => void
  next: (list: DropList) => void
  /** What is taken all the same when one goes on without pressing for it; null for nothing. Esc takes nothing. */
  onLeave: (take: (() => void) | null) => void
}

export interface DropList {
  label: string
  items?: readonly DropItem[]
  now?: string
  /** Ticks more than one; a line's own `do` may open the list again, so that it stays while one ticks. */
  has?: (v: string) => boolean
  pick?: (v: string) => void
  /** Lined up with its opener's right edge. */
  end?: boolean
  /** Stands at this in its opener's place, and as wide: the toggle that opener is one part of. */
  on?: HTMLElement | null
  /** Centred on its opener. */
  middle?: boolean
  /** A field on top that searches it — over all of these, where the list shows only some. */
  find?: boolean
  all?: readonly DropItem[]
  /** What it is, on top of it; beside it one more thing to do there. */
  title?: string
  more?: { label: string; do: (next: (list: DropList) => void) => void }
  /** As wide as what is in it, and taller: folders in folders, tasks beside whose they are. */
  fit?: boolean
  /** What that field asks for, where it is not a search alone. */
  hint?: string
  /** Takes what is typed and is not in the list, as it is typed: by its line, by Enter — which its field says —, and by going on. */
  add?: (typed: string, next: (list: DropList) => void) => void
  /** Which of its lines (`v`) a name typed is, where that is more than its very letters; '' — the name itself, whatever is found by it. */
  means?: (typed: string) => string | null
  /** What going on without Enter takes, where that is not what Enter takes. */
  late?: (typed: string) => void
  /** What is typed there is a name of its own before it is a search. */
  names?: boolean
  /** A window of its own in place of the list. */
  body?: (api: DropApi) => ReactNode
  /** That window's own size and look, where 268px is not it. */
  look?: string
  /** What Esc goes back to, for a window opened from another. */
  back?: () => DropList
  /** What stands in it is still to be read: the list this brings takes its place, as long as this one is open. */
  read?: () => Promise<DropList>
}

/** What a right click, or a finger held, was on. */
export interface Pressed {
  /** The pointer. */
  x: number
  y: number
  /** The words that were selected there before the press; '' for none. */
  words: string
  /** The field one writes in it was on, where the page has a list for those (`useMenu`'s `fields`): `words` are what is selected in it. */
  field?: HTMLInputElement | HTMLTextAreaElement
}

/** A field one may write in, whether or not one was in it: the browser's own list has its paste and its spelling. */
const NO_WORDS = '[type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=file], [type=range], [type=color]'
const writable = (el: EventTarget) =>
  el instanceof HTMLElement && (el.isContentEditable || (el.matches('input, textarea') && !el.matches(NO_WORDS) && !(el as HTMLInputElement).readOnly && !(el as HTMLInputElement).disabled))

interface Open {
  list: DropList
  by: HTMLElement
  /** Where in it the pointer was, for a right click. */
  at: { x: number; y: number } | null
}

interface Drop {
  /** Opens a list at what was pressed; pressed again, closes it. */
  choose: (e: SyntheticEvent<HTMLElement>, list: DropList) => void
  /** …at an element, asked by the page: files dropped on a company, where do they go? */
  open: (el: HTMLElement, list: DropList) => void
  /** Opens a list at the pointer, on what was right clicked (or held). */
  menu: (e: { clientX: number; clientY: number; preventDefault: () => void }, el: HTMLElement, list: DropList) => void
  /** The opener of the list that is open. */
  by: HTMLElement | null
  /** Whether a list is open, asked from a handler. */
  isOpen: () => boolean
  /** Whether the press now ending closed one: it opens nothing else. */
  shut: () => boolean
}

const DropContext = createContext<Drop>({ choose: () => undefined, open: () => undefined, menu: () => undefined, by: null, isOpen: () => false, shut: () => false })
export const useDrop = () => useContext(DropContext)

const FAR = 16
const HOLD = 560
/** How long after a press its own right click may still come. */
const PRESS = 1500

/** Takes the answer back, where there is one: the last line of a list that picks one. */
export const clearLine = (on: boolean, take: () => void): DropItem[] => (on ? [{ name: 'Clear', icon: 'x', gap: true, do: take }] : [])

/** Holds the list that is open. `at`: the page it is on — another page, and it goes. */
export function DropHost({ at, children }: { at?: string; children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null)
  const [page, setPage] = useState(at)
  if (page !== at) {
    setPage(at)
    setOpen(null)
  }
  const now = useRef<Open | null>(null)
  now.current = open
  const shut = useRef(false)
  /** The key that is down opened a list, or picked in one. */
  const spent = useRef(false)
  useLayoutEffect(() => { spent.current = true }, [open])
  useEffect(() => {
    // Heard before the list's own ear closes it. A key pressed since is no part of that press.
    const press = () => { shut.current = !!now.current }
    const key = (e: globalThis.KeyboardEvent) => {
      shut.current = false
      if (!e.repeat) spent.current = false
      // Held down it says itself again and again: that is still one press. It picks nothing in the list it opened, and opens none where it picked.
      else if (spent.current && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation() }
    }
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [])
  const close = useCallback((back = false) => {
    const by = now.current?.by
    setOpen(null)
    if (back && by?.isConnected) by.focus({ preventScroll: true })
  }, [])
  const next = useCallback((list: DropList) => {
    const was = now.current
    if (was?.by.isConnected) setOpen({ ...was, list })
  }, [])
  useEffect(() => {
    const read = open?.list.read
    if (!read) return
    let on = true
    void read().then(list => { if (on) next(list) })
    return () => { on = false }
  }, [open, next])
  const by = open?.by ?? null
  const drop = useMemo<Drop>(
    () => ({
      by,
      isOpen: () => !!now.current,
      shut: () => shut.current,
      choose: (e, list) => {
        e.preventDefault()
        const el = e.currentTarget
        setOpen(was => (was?.by === el && !was.at ? null : { list, by: el, at: null }))
      },
      open: (el, list) => setOpen(was => (was?.by === el && !was.at ? null : { list, by: el, at: null })),
      menu: (e, el, list) => {
        e.preventDefault()
        const box = el.getBoundingClientRect()
        setOpen({ list, by: el, at: { x: e.clientX - box.left, y: e.clientY - box.top } })
      },
    }),
    [by],
  )
  return (
    <DropContext.Provider value={drop}>
      {children}
      {open ? <List key={open.list.label} {...open} close={close} next={next} /> : null}
    </DropContext.Provider>
  )
}

/** Where it opens: the opener, or the point in it that was right clicked. */
function anchor(by: HTMLElement, at: Open['at']): Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> {
  const box = by.getBoundingClientRect()
  if (!at) return box
  const x = box.left + at.x
  const y = box.top + at.y
  return { left: x, right: x, top: y, bottom: y }
}

function List({ list, by, at, close, next }: Open & Pick<DropApi, 'close' | 'next'>) {
  const box = useRef<HTMLDivElement>(null)
  // The page's text size reaches a list opened in the page, never one the menu opens.
  const [zoom] = useState(() => getComputedStyle(by).getPropertyValue('--mv-zoom').trim() || '1')
  // Opened on a photo that stands over the page, large: over that.
  const [over] = useState(() => !!by.closest('[data-see]'))
  const [q, setQ] = useState('')
  /** Something was picked since it was typed: that was its answer. */
  const [said, setSaid] = useState(false)
  const left = useRef<(() => void) | null>(null)
  const drawn = useRef(false)
  const [sheet] = useState(onSheets)
  const pressed = useRef(false)
  useEscape(true, () => {
    left.current = null
    if (list.back) next(list.back())
    else close(true)
  })
  // Gone on without Enter — a press elsewhere, Tab, its opener again —, what was typed is taken all the same.
  useEffect(() => () => { if (by.isConnected) left.current?.() }, [by])
  useKeyboard(box, sheet)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    listOf.set(el, by)
    if (sheet) {
      // Under a finger the phone's keys wait until a field is pressed.
      if (!el.contains(document.activeElement)) el.focus({ preventScroll: true })
      el.querySelector<HTMLElement>('[aria-selected="true"], [aria-current]')?.scrollIntoView?.({ block: 'nearest' })
      return
    }
    const stand = list.on ?? by
    let from = anchor(stand, at)
    const place = () => {
      // Measured as it lies at the corner, whole: whatever placed it before does not count.
      Object.assign(el.style, { left: '0px', top: '0px', width: list.on ? `${list.on.offsetWidth}px` : '', maxWidth: list.on ? 'none' : '', maxHeight: '' })
      // As wide as it is now, whatever is looked for in it.
      if (list.fit && list.find) el.style.width = `${el.offsetWidth + 1}px`
      const root = (by.closest('[data-mv-room]') ?? document.documentElement).getBoundingClientRect()
      from = anchor(stand, at)
      const own = el.getBoundingClientRect()
      const k = own.width / el.offsetWidth || 1
      const edge = 12 * k
      const gap = 6 * k
      const most = list.fit ? 432 * k : Infinity
      const under = root.bottom - edge - from.bottom - gap
      const over = from.top - gap - root.top - edge
      const below = Math.min(own.height, most) <= under || under >= over
      const room = Math.min(below ? under : over, most)
      const height = Math.min(own.height, room)
      const line = at ? from.left : list.end ? from.right - own.width : list.middle ? (from.left + from.right - own.width) / 2 : from.left
      const x = Math.max(root.left + edge, Math.min(line, root.right - edge - own.width))
      const y = below ? from.bottom + gap : from.top - gap - height
      el.style.left = `${(x - own.left) / k}px`
      el.style.top = `${(y - own.top) / k}px`
      // A window of its own may still grow, by what it has yet to read.
      el.style.maxHeight = room > 0 ? `${(list.body ? room : height) / k}px` : ''
      el.style.transformOrigin = `${((from.left + from.right) / 2 - x) / k}px ${below ? 0 : height / k}px`
    }
    place()
    let tall = el.offsetHeight
    const eye = !list.body || typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (el.offsetHeight === tall) return
      place()
      tall = el.offsetHeight
    })
    eye?.observe(el)
    // Drawn again with another tick in it, it keeps the focus where it is. A field that is not what it is opened for says so
    // (`data-later`): the focus stays on the window, and a phone's keys stay down.
    const again = drawn.current && el.contains(document.activeElement)
    drawn.current = true
    if (!again) {
      const on = el.querySelector<HTMLElement>('input:not([data-later]), [aria-selected="true"]:not(:disabled), [aria-current]') ?? el.querySelector<HTMLElement>('[data-opt]:not(:disabled), [data-day][tabindex="0"]') ?? el
      on.focus({ preventScroll: true })
      el.querySelector<HTMLElement>('[aria-selected="true"], [aria-current]')?.scrollIntoView?.({ block: 'nearest' })
    }
    const grow = again || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? null
      : el.animate?.([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    const away = (e: Event) => {
      const t = e.target as Node
      if (!el.contains(t) && (at || !by.contains(t))) close()
    }
    // It goes when what opened it is scrolled away; its own list may scroll.
    const moved = () => { if (Math.abs(anchor(stand, at).top - from.top) > FAR) close() }
    const resized = () => close()
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('scroll', moved, { capture: true, passive: true })
    window.addEventListener('resize', resized)
    return () => {
      eye?.disconnect()
      grow?.cancel()
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('scroll', moved, { capture: true })
      window.removeEventListener('resize', resized)
    }
  }, [by, at, list, close, sheet])

  const choice = !!list.pick
  const ticks = choice || list.now !== undefined || !!list.has
  const isOn = (o: DropItem) => o.v !== undefined && (list.has ? list.has(o.v) : o.v === list.now)
  const words = q.trim()
  const typed = words.toLowerCase()
  const { add } = list
  const items = ((typed && list.all) || list.items || []).filter(o => !typed || o.always || typed.split(/\s+/).every(w => `${o.name} ${o.words ?? ''}`.toLowerCase().includes(w)))
  // Of a list that takes what is typed: the one that goes by that name, else the name itself — no search, where nothing is found
  // by it or there is little to look for.
  const means = typed ? list.means?.(words) ?? null : null
  const same = typed && (add || list.means) ? (list.items ?? []).find(o => (means === null ? o.name.toLowerCase() === typed : o.v === means)) : undefined
  const first = list.names || means === ''
  const own: DropItem | null = add && typed && !same ? { name: `Add “${words}”`, icon: 'plus', do: to => { setQ(''); add(words, to) } } : null
  const meant = said ? null : same ? (same.off || isOn(same) ? null : same) : own && (first || !items.some(o => !o.off && !o.always)) ? own : null
  if (own) items.splice(first ? 0 : items.length, 0, own)
  // Written otherwise than any search finds it: there all the same.
  else if (same && !items.includes(same)) items.unshift(same)
  // One ticks in it, and types names of one's own: Enter only ever puts on. Off goes what its line, or its own ×, is pressed for.
  const putsOn = !!list.has && !!(add || list.means)
  useEffect(() => {
    if (!list.body) left.current = meant && (() => (list.late ? list.late(words) : meant.do ? meant.do(() => undefined) : list.pick?.(meant.v ?? '')))
  })

  const press = (o: DropItem, byKey: boolean) => {
    left.current = null
    setSaid(true)
    if (o.do) {
      // Its own list may take this one's place: it opens before this one goes.
      let went = false
      o.do(l => { went = true; next(l) })
      if (!went) close(byKey)
      return
    }
    // A key's press counts no clicks: the focus goes back to what opened the list.
    close(byKey)
    if (o.v !== undefined) list.pick?.(o.v)
  }

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      if (!list.body) return close(true)
      // A window of its own: Tab goes round inside it.
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>('input, textarea, button:not(:disabled), a[href]')].filter(x => x.tabIndex >= 0)
      const i = all.indexOf(document.activeElement as HTMLElement)
      all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
      return
    }
    if (e.key === 'Enter' && list.find && e.target instanceof HTMLInputElement) {
      // The Enter that ends a word of Chinese is the keyboard's own.
      if (e.nativeEvent.isComposing || e.keyCode === 229) return
      e.preventDefault()
      if (meant) press(meant, true)
      // The name of one that is on already: it stays on.
      else if (same && isOn(same)) list.has ? setQ('') : close(true)
      else if (putsOn) {
        // The first it finds that is not on — once: pressed again, those words had their answer. Is all it finds on already, nothing:
        // half a name is no name of its own, but where its line is pressed.
        const to = typed && !said ? items.find(o => o !== own && !o.off && !isOn(o)) : undefined
        if (to) press(to, true)
        else if (add) setQ('')
      }
      else e.currentTarget.querySelector<HTMLElement>('[data-opt]:not(:disabled)')?.click()
      return
    }
    if (e.key === 'Enter' && putsOn && e.target instanceof HTMLElement && e.target.getAttribute('aria-checked') === 'true') return e.preventDefault()
    // A letter goes to the next line that begins with it, as in any list of the computer's own.
    if (!list.body && !list.find && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-opt]:not(:disabled)')]
      const from = all.indexOf(document.activeElement as HTMLElement) + 1
      const to = [...all.slice(from), ...all.slice(0, from)].find(x => x.querySelector('span')?.textContent?.toLowerCase().startsWith(e.key.toLowerCase()))
      if (to) {
        e.preventDefault()
        to.focus()
      }
      return
    }
    if (!list.body) rove(e)
  }

  const rows = (
    <div className={s.opts}>
      {items.map(o => {
        const on = isOn(o)
        const look = `${s.opt}${on ? ` ${s.optOn}` : ''}${o.gap ? ` ${s.optGap}` : ''}${o.way === 'back' ? ` ${s.optBack}` : ''}`
        const inner = <OptionLook {...o} of={typed ? o.of : undefined} deep={typed ? 0 : o.deep} tick={ticks && !o.way} />
        if (o.href && !o.off) {
          return (
            <Link key={o.v ?? o.name} href={o.href} prefetch={false} data-opt="" className={look} role="menuitem" aria-current={on ? 'page' : undefined} onClick={() => close()}>
              {inner}
            </Link>
          )
        }
        return (
          <button
            key={o.v ?? o.name}
            type="button"
            data-opt=""
            className={look}
            title={o.tip}
            role={choice ? 'option' : list.has && o.v !== undefined ? 'menuitemcheckbox' : 'menuitem'}
            aria-selected={choice ? on : undefined}
            aria-checked={!choice && list.has && o.v !== undefined ? on : undefined}
            disabled={o.off}
            onClick={e => press(o, e.detail === 0)}
          >
            {inner}
          </button>
        )
      })}
    </div>
  )
  return (
    <Layer>
      {/* The finger that was held to open it is let go over this: only a press that begins here closes it. */}
      {sheet ? <div className={`${s.sheetDim} ${over ? s.dropOver : s.dropDim}`} onPointerDown={() => { pressed.current = true }} onClick={() => { if (pressed.current) close() }} aria-hidden="true" /> : null}
      <div
        ref={box}
        className={`${s.mv} ${s.drop}${over ? ` ${s.dropOver}` : ''}${list.body ? ` ${list.look ?? s.dropOwn}` : list.fit ? ` ${s.dropFit}` : list.find ? ` ${s.dropFinder}` : ''}${sheet ? ` ${s.asSheet}` : list.on ? ` ${s.dropOn}` : ''}`}
        style={{ '--mv-zoom': zoom } as CSSProperties}
        data-mv=""
        data-drop=""
        role={list.body ? 'dialog' : choice ? 'listbox' : 'menu'}
        aria-label={list.label}
        tabIndex={-1}
        onKeyDown={keys}
      >
        {list.title || (sheet && !list.body) ? (
          <div className={s.dropTitle}>
            {list.back ? <button type="button" className={s.round} title="Back" aria-label="Back" onClick={() => next(list.back!())}><Icon name="left" /></button> : null}
            <span>{list.title ?? list.label}</span>
            {list.more ? <button type="button" className={s.round} title={list.more.label} aria-label={list.more.label} onClick={() => list.more!.do(next)}><Icon name="more" /></button> : null}
          </div>
        ) : null}
        {list.find ? (
          <div className={s.dropFind}>
            <label>
              <Icon name="find" />
              <input type="text" placeholder={list.hint ?? 'Search'} aria-label={list.hint ?? 'Search'} enterKeyHint={add ? 'done' : undefined} value={q} onChange={e => { setQ(e.target.value); setSaid(false) }} />
            </label>
            {meant ? <EnterKey press={() => press(meant, true)} /> : null}
          </div>
        ) : null}
        {list.body ? list.body({ close, next, onLeave: take => { left.current = take } }) : rows}
      </div>
    </Layer>
  )
}

/** What a line of a list shows: its sign, its person or its company, its words, a note, its tick. */
export function OptionLook({ face, dot, icon, pic, name, note, co, of, tone, deep, way, tick }: Omit<DropItem, 'v' | 'href' | 'do'> & { tick: boolean }) {
  return (
    <>
      {deep ? <i style={{ width: deep * 24 - 10 }} aria-hidden="true" /> : null}
      {way === 'back' ? <Icon name="left" className={s.wayOn} /> : null}
      {face ? <Face {...face} /> : null}
      {co ? <i className={s.optCo} aria-hidden="true"><CoMark co={co} /></i> : null}
      {dot ? <i className={s.optDot} data-pv={dot} aria-hidden="true" /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture of the thing itself, at the address it is kept */}
      {pic ? <img className={s.optPic} src={pic} alt="" loading="lazy" /> : icon ? <Icon name={icon} tone={tone} /> : null}
      <span>{name}</span>
      {of ? <i className={s.optCo}><CoMark co={of} /></i> : null}
      {way === 'next' ? <Icon name="right" className={s.wayOn} /> : null}
      {note ? <small>{note}</small> : null}
      {tick ? <Icon name="check" className={s.tick} /> : null}
    </>
  )
}

/** Somebody's first letter, on their own tint. */
export function Face({ letter, hue }: { letter: string; hue: number }) {
  return <b className={s.face} style={{ '--hue': hue } as CSSProperties} aria-hidden="true">{letter}</b>
}

/**
 * A right click, or a finger held for half a second, opens a list where it is. `list` answers with what can be done to what
 * was pressed — null leaves the browser its own menu. Words that are selected keep the browser's own list, unless this page's
 * says what to do with them (`words`); a field one may write in always does — but, with a mouse, one of `fields` (31 Dec 2026: "can be right
 * click as well, then option for comment"): the page's list is told which it is, and has its cut, copy and paste. A finger keeps the phone's own.
 */
export function useMenu(list: (el: HTMLElement, at: Pressed) => { el: HTMLElement; list: DropList } | null, { words: ours = false, fields }: { words?: boolean; /** A selector. */ fields?: string } = {}) {
  const { menu } = useDrop()
  const held = useRef<{ timer: number; x: number; y: number } | null>(null)
  const opened = useRef(false)
  /** As it was before the press: the press itself takes the focus, and on a Mac or under a finger selects the word it is on. */
  const was = useRef<{ words: string; touch: boolean; at: number } | null>(null)
  const selected = () => String(getSelection() ?? '').trim()
  /** What stands over the page (a photo opened large) is told here too, and is no part of what lies under it. */
  const over = (e: { currentTarget: Element; target: EventTarget }) => !(e.target instanceof Node && e.currentTarget.contains(e.target))
  const open = (e: { clientX: number; clientY: number; preventDefault: () => void }, target: EventTarget) => {
    const before = was.current ?? { words: selected(), touch: false }
    was.current = null
    const field = fields && !before.touch && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) && target.closest(fields) ? target : undefined
    if (writable(target) && !field) return false
    const words = field ? field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0) : before.words && selected()
    const found = target instanceof Element ? list(target as HTMLElement, { x: e.clientX, y: e.clientY, words, ...(field ? { field } : {}) }) : null
    if (found) menu(e, found.el, found.list)
    // The word a phone selects under a finger that is held is nobody's quote.
    if (found && before.touch && !before.words) getSelection()?.removeAllRanges()
    return !!found
  }
  const drop = () => {
    if (held.current) window.clearTimeout(held.current.timer)
    held.current = null
  }
  return {
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      drop()
      if (over(e)) return
      if (opened.current) return e.preventDefault()
      // Asked for with the keys: as it is now.
      if (e.button !== 2 && !e.ctrlKey && Date.now() - (was.current?.at ?? 0) > PRESS) was.current = null
      if (!ours && selected() && e.target instanceof Element && !e.target.closest('button, a')) return
      open(e, e.target)
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      opened.current = false
      if (over(e)) return
      was.current = { words: selected(), touch: e.pointerType === 'touch', at: Date.now() }
      if (e.pointerType !== 'touch' || writable(e.target)) return
      const { clientX, clientY, target } = e
      held.current = {
        x: clientX, y: clientY,
        timer: window.setTimeout(() => { opened.current = open({ clientX, clientY, preventDefault: () => undefined }, target) }, HOLD),
      }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const h = held.current
      if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) drop()
    },
    onPointerUp: drop,
    onPointerCancel: drop,
    /** The finger let go after the list opened presses nothing. */
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!opened.current) return
      opened.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
