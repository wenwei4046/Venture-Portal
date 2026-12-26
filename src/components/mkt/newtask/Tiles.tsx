'use client'

import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'
import type { IconName } from '../frame/icons'
import { asksOf, titled, whoOf, yesText, type FlowDoc } from '@/lib/marketing/flow-doc'
import { NOBODY } from '@/lib/marketing/task-doc'
import fl from '../flow/flow.module.css'
import { Icon } from '../frame/icons'
import s from './newtask.module.css'

// What a new task's stages are taken from (note 08): written here, or a saved workflow — each a tile. Pointed at, a workflow
// shows its stages beside it.

export interface TileOf {
  v: string
  name: string
  icon: IconName
  note: string
  /** The stages it shows when it is pointed at. */
  doc: FlowDoc | null
}
export interface PeekAt { by: HTMLElement; doc: FlowDoc }

const WAIT = 160

/** One of a few, by the keys: the arrows go to the one beside it and pick it, a letter to the next that begins with it. */
export function roam(e: KeyboardEvent<HTMLElement>) {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')]
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key] ?? 0
  const letter = !by && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey ? e.key.toLowerCase() : ''
  const to = by ? all[(at + by + all.length) % all.length]
    : e.key === 'Home' ? all[0] : e.key === 'End' ? all.at(-1)
    : letter ? [...all.slice(at + 1), ...all.slice(0, at + 1)].find(x => (x.dataset.called ?? '').toLowerCase().startsWith(letter)) : undefined
  if (!to) return
  e.preventDefault()
  to.focus()
  return to
}

export default function Tiles({ tiles, on, onPick, onPeek, box }: {
  tiles: readonly TileOf[]
  on: string
  /** `pressed`: with the pointer, Enter or Space — not passed over by the arrows. */
  onPick: (v: string, pressed: boolean) => void
  onPeek: (at: PeekAt | null) => void
  box: RefObject<HTMLDivElement | null>
}) {
  const timer = useRef(0)
  const seen = useRef(false)
  const peek = (by: HTMLElement, doc: FlowDoc | null) => {
    window.clearTimeout(timer.current)
    if (!doc) return
    timer.current = window.setTimeout(() => { seen.current = true; onPeek({ by, doc }) }, seen.current ? 0 : WAIT)
  }
  const unpeek = () => {
    window.clearTimeout(timer.current)
    if (seen.current) onPeek(null)
    seen.current = false
  }
  useLayoutEffect(() => () => window.clearTimeout(timer.current), [])
  const stop = tiles.some(t => t.v === on) ? on : tiles[0]?.v
  return (
    <div className={s.tiles} role="radiogroup" aria-label="Workflow" ref={box} onScroll={unpeek} onKeyDown={e => { const to = roam(e); if (to) onPick(to.dataset.v ?? '', false) }}>
      {tiles.map(t => (
        <button
          key={t.v} type="button" role="radio" className={s.tile} aria-checked={t.v === on} data-v={t.v} data-called={t.name} tabIndex={t.v === stop ? 0 : -1}
          onClick={() => { unpeek(); onPick(t.v, true) }}
          onMouseEnter={e => { if (window.matchMedia?.('(hover: hover)').matches) peek(e.currentTarget, t.doc) }} onMouseLeave={unpeek}
          onFocus={(e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) peek(e.currentTarget, t.doc) }} onBlur={unpeek}
        >
          <Icon name={t.icon} /><b title={t.name}>{t.name}</b><small>{t.note}</small>
        </button>
      ))}
    </div>
  )
}

/** A workflow's stages beside its tile: the upper tiles open them upwards, the lower ones downwards, so the others stay in view. */
export function Peek({ at, room, tiles, nameOf }: { at: PeekAt; room: RefObject<HTMLElement | null>; tiles: RefObject<HTMLElement | null>; nameOf: (id: string) => string }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = el.current
    if (!box || !room.current || !at.by.isConnected) return
    Object.assign(box.style, { left: '0px', top: '0px' })
    const page = room.current.getBoundingClientRect()
    const by = at.by.getBoundingClientRect()
    const own = box.getBoundingClientRect()
    const all = tiles.current?.getBoundingClientRect() ?? by
    const k = own.width / box.offsetWidth || 1
    const over = by.top - page.top - 20 * k
    const under = page.bottom - by.bottom - 20 * k
    const up = by.top + by.bottom < all.top + all.bottom ? over >= own.height || over > under : under < own.height && over > under
    const x = Math.max(page.left + 12 * k, Math.min(by.left, page.right - 12 * k - own.width))
    const y = Math.max(page.top + 12 * k, up ? by.top - 8 * k - own.height : by.bottom + 8 * k)
    box.style.left = `${(x - own.left) / k}px`
    box.style.top = `${(y - own.top) / k}px`
  }, [at, room, tiles])
  const { doc } = at
  return (
    <div className={s.peek} role="tooltip" ref={el}>
      <ol>
        {doc.stages.map((g, i) => {
          const yes = g.appr.map(l => yesText(l, nameOf)).join(', ')
          return (
            <li key={g.sid}>
              <b className={fl.no}>{i + 1}</b>
              <span className={s.peekName}><b>{titled(g, i)}</b><small>{[`${g.sla}d`, ...asksOf(doc, i).filter(a => a.field.type !== 'Note').map(a => a.field.label)].join(' · ')}</small></span>
              <span>{nameOf(whoOf(g) ?? '') || NOBODY}</span>
              {yes ? <span className={s.peekYes} title={yes}><Icon name="stamp" />{yes}</span> : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
