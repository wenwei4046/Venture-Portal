'use client'

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react'
import Link from 'next/link'
import { useEscape } from '@/components/hrv/overlay'
import { Icon, type IconName } from './icons'
import { Layer, rove } from './Layer'
import s from './frame.module.css'

// The one list of the new look (note 01; the prototype's `choose`): every choice, every + and every right click opens this
// one. It opens at what was pressed and never covers it — under it, over it when there is more room there — inside the
// page, 12px from its edges. A pick, a press elsewhere, Esc or its opener scrolled away closes it; Esc and a pick made
// with the keys give the focus back.

export interface DropItem {
  name: string
  /** What it chooses; the tick stands at the one the list has as `now`. */
  v?: string
  icon?: IconName
  /** A person: the letter on their tint. */
  face?: { letter: string; hue: number }
  note?: string
  off?: boolean
  /** Set apart from those before it. */
  gap?: boolean
  href?: string
  do?: () => void
}

export interface DropList {
  label: string
  items: readonly DropItem[]
  now?: string
  pick?: (v: string) => void
  /** Lined up with its opener's right edge. */
  end?: boolean
}

interface Drop {
  /** Opens a list at what was pressed; pressed again, closes it. */
  choose: (e: SyntheticEvent<HTMLElement>, list: DropList) => void
  /** The opener of the list that is open. */
  by: HTMLElement | null
}

const DropContext = createContext<Drop>({ choose: () => undefined, by: null })
export const useDrop = () => useContext(DropContext)

const FAR = 16

/** Holds the list that is open. */
export function DropHost({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ list: DropList; by: HTMLElement } | null>(null)
  const by = open?.by ?? null
  const close = useCallback((back = false) => {
    setOpen(null)
    if (back && by?.isConnected) by.focus({ preventScroll: true })
  }, [by])
  const drop = useMemo<Drop>(
    () => ({
      by,
      choose: (e, list) => {
        e.preventDefault()
        const el = e.currentTarget
        setOpen(was => (was?.by === el ? null : { list, by: el }))
      },
    }),
    [by],
  )
  return (
    <DropContext.Provider value={drop}>
      {children}
      {open ? <List key={open.list.label} {...open} onClose={close} /> : null}
    </DropContext.Provider>
  )
}

function List({ list, by, onClose }: { list: DropList; by: HTMLElement; onClose: (back?: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null)
  // The page's text size reaches a list opened in the page, never one the menu opens.
  const [zoom] = useState(() => getComputedStyle(by).getPropertyValue('--mv-zoom').trim() || '1')
  useEscape(true, () => onClose(true))

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    // Measured as it lies at the corner, whole: whatever placed it before does not count.
    Object.assign(el.style, { left: '0px', top: '0px', maxHeight: '' })
    const root = (by.closest('[data-mv-room]') ?? document.documentElement).getBoundingClientRect()
    const at = by.getBoundingClientRect()
    const own = el.getBoundingClientRect()
    const k = own.width / el.offsetWidth || 1
    const edge = 12 * k
    const gap = 6 * k
    const under = root.bottom - edge - at.bottom - gap
    const over = at.top - gap - root.top - edge
    const below = own.height <= under || under >= over
    const height = Math.min(own.height, below ? under : over)
    const x = Math.max(root.left + edge, Math.min(list.end ? at.right - own.width : at.left, root.right - edge - own.width))
    const y = below ? at.bottom + gap : at.top - gap - height
    el.style.left = `${(x - own.left) / k}px`
    el.style.top = `${(y - own.top) / k}px`
    el.style.maxHeight = height > 0 ? `${height / k}px` : ''
    el.style.transformOrigin = `${((at.left + at.right) / 2 - x) / k}px ${below ? 0 : height / k}px`
    const on = el.querySelector<HTMLElement>('[aria-selected="true"], [aria-current]') ?? el.querySelector<HTMLElement>('[data-opt]:not(:disabled)') ?? el
    on.focus({ preventScroll: true })
    on.scrollIntoView?.({ block: 'nearest' })
    const grow = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? null
      : el.animate?.([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    const away = (e: Event) => {
      const t = e.target as Node
      if (!el.contains(t) && !by.contains(t)) onClose()
    }
    // It goes when what opened it is scrolled away; its own list may scroll.
    const moved = () => { if (Math.abs(by.getBoundingClientRect().top - at.top) > FAR) onClose() }
    const resized = () => onClose()
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('scroll', moved, { capture: true, passive: true })
    window.addEventListener('resize', resized)
    return () => {
      grow?.cancel()
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('scroll', moved, { capture: true })
      window.removeEventListener('resize', resized)
    }
  }, [by, list, onClose])

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return rove(e)
    e.preventDefault()
    onClose(true)
  }

  const choice = !!list.pick
  const ticks = choice || list.now !== undefined
  return (
    <Layer>
      <div
        ref={box}
        className={`${s.mv} ${s.drop}`}
        style={{ '--mv-zoom': zoom } as CSSProperties}
        data-mv=""
        role={choice ? 'listbox' : 'menu'}
        aria-label={list.label}
        tabIndex={-1}
        onKeyDown={keys}
      >
        <div className={s.opts}>
          {list.items.map(o => {
            const on = o.v !== undefined && o.v === list.now
            const look = `${s.opt}${on ? ` ${s.optOn}` : ''}${o.gap ? ` ${s.optGap}` : ''}`
            const inner = (
              <>
                {o.face ? <Face {...o.face} /> : null}
                {o.icon ? <Icon name={o.icon} /> : null}
                <span>{o.name}</span>
                {o.note ? <small>{o.note}</small> : null}
                {ticks ? <Icon name="check" className={s.tick} /> : null}
              </>
            )
            if (o.href && !o.off) {
              return (
                <Link key={o.name} href={o.href} data-opt="" className={look} role="menuitem" aria-current={on ? 'page' : undefined} onClick={() => onClose()}>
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
                role={choice ? 'option' : 'menuitem'}
                aria-selected={choice ? on : undefined}
                disabled={o.off}
                onClick={e => {
                  // A key's press counts no clicks: the focus goes back to what opened the list.
                  onClose(e.detail === 0)
                  if (o.do) o.do()
                  else if (o.v !== undefined) list.pick?.(o.v)
                }}
              >
                {inner}
              </button>
            )
          })}
        </div>
      </div>
    </Layer>
  )
}

/** Somebody's first letter, on their own tint. */
export function Face({ letter, hue }: { letter: string; hue: number }) {
  return <b className={s.face} style={{ '--hue': hue } as CSSProperties} aria-hidden="true">{letter}</b>
}
