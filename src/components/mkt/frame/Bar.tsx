'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react'
import Link from 'next/link'
import { useDrop, type DropItem } from './Drop'
import { Icon } from './icons'
import s from './frame.module.css'

// The bar of a page (note 01): a floating glass capsule — the way back, the title, what belongs to the page, then its own
// tools, + and the bell. What the view gives every bar (the menu's button, what + makes, the bell) comes from the frame.

export interface Frame {
  /** Opens the menu where the window is too narrow for it; null in another view, which has a menu of its own. */
  menu: (() => void) | null
  /** What + makes; none for whoever may make nothing. */
  make: readonly DropItem[]
  /** Marketing's bell; null in another view. */
  bell: { fresh: number; open: boolean; press: () => void } | null
  /** The list a task was opened from: where its ‹ leads, and what its bar is called. `says`: opened from another task or
   * campaign, ‹ leads back to that one. */
  came: { href: string; label: string; says?: string }
  /** Photos from deliveries nobody pressed on yet: the menu's number beside Product, for the button that leads to them. */
  photos?: number
  /** The Marketing app's frame on a phone (components/mkt-app); none on a computer. */
  app?: AppFrame
}
export interface AppFrame {
  /** Where ‹ leads from a page with no way back of its own; null on a tab. */
  up: { href: string; label: string } | null
  /** A press on ‹: back along what was opened, as the phone's own Back. */
  leave: (e: MouseEvent<HTMLAnchorElement>, to: NonNullable<BarProps['back']>) => void
  /** Today's punch, on the tab that has it. */
  clock: { says: string; late: boolean; press: () => void } | null
}

export const WORK_LIST = { href: '/marketing/projects', label: 'Work List' }
const FrameContext = createContext<Frame>({ menu: null, make: [], bell: null, came: WORK_LIST })
export const FrameProvider = FrameContext.Provider
export const useFrame = () => useContext(FrameContext)

export interface BarProps {
  title: string
  /** What a narrow window calls it. */
  short?: string
  /** Where ‹ leads, for a page opened from another; `go` for one that steps back within itself. */
  back?: { href: string; label: string; says?: string; go?: (e: MouseEvent<HTMLAnchorElement>) => void }
  /** The places on the way here, between ‹ and the title. */
  way?: ReactNode
  /** What the title shows in the place of its words. */
  head?: ReactNode
  /** The page's tabs, each a page of its own. */
  tabs?: readonly { name: string; href: string; on: boolean }[]
  /** Beside the title: what the page shows, picked on it. */
  beside?: ReactNode
  /** On a phone it stands for the title. */
  besideOnly?: boolean
  /** Beside + : the page's search, its view toggle. */
  tools?: ReactNode
  /** In the place of + : what a page that makes its own kind offers; null: nothing. */
  plus?: ReactNode
  look?: string
}

/** A narrow bar has no room for the days beside its whole title: their sign goes first, then the title — never half of it. */
function useRoom(bar: RefObject<HTMLElement | null>) {
  const fit = useCallback(() => {
    const el = bar.current
    const title = el?.querySelector('h1')
    if (!el || !title || !el.querySelector('[data-days]')) return
    const cut = () => title.scrollWidth > title.clientWidth + 1
    delete el.dataset.tight
    if (!cut()) return
    el.dataset.tight = '1'
    if (cut()) el.dataset.tight = '2'
  }, [bar])
  useLayoutEffect(fit)
  useEffect(() => {
    if (!bar.current || typeof ResizeObserver === 'undefined') return
    const eye = new ResizeObserver(fit)
    eye.observe(bar.current)
    void document.fonts?.ready.then(fit)
    return () => eye.disconnect()
  }, [bar, fit])
}

export default function Bar({ title, short, back, way, head, tabs, beside, besideOnly, tools, plus, look }: BarProps) {
  const { menu, make, bell, app } = useFrame()
  const { choose } = useDrop()
  const to = back ?? app?.up
  const bar = useRef<HTMLElement>(null)
  useRoom(bar)
  return (
    <header ref={bar} className={`${s.bar} ${s.glass}${look ? ` ${look}` : ''}`}>
      {to ? (
        <Link href={to.href} prefetch={false} className={s.round} title={back?.says ?? `Back to ${to.label}`} aria-label={back?.says ?? `Back to ${to.label}`} onClick={app ? e => app.leave(e, to) : back?.go}>
          <Icon name="left" />
        </Link>
      ) : menu ? (
        <button type="button" className={`${s.round} ${s.narrow}`} title="Menu" aria-label="Menu" onClick={menu}>
          <Icon name="menu" />
        </button>
      ) : null}
      {way}
      <h1 className={`${s.title}${tabs ? ` ${s.titleTabs}` : beside ? ` ${s.titleBeside}${besideOnly ? ` ${s.titleAway}` : ''}` : ''}`}>
        {head ?? (short ? (
          <>
            <span className={s.long}>{title}</span>
            <span className={s.short} aria-hidden="true">{short}</span>
          </>
        ) : title)}
      </h1>
      {tabs ? (
        <nav className={`${s.seg} ${s.words}`} aria-label={title}>
          {tabs.map(t => (
            <Link key={t.href} href={t.href} prefetch={false} aria-current={t.on ? 'page' : undefined}>{t.name}</Link>
          ))}
        </nav>
      ) : null}
      {beside}
      <i className={s.gap} aria-hidden="true" />
      {tools}
      {plus !== undefined ? plus : make.length ? (
        <button type="button" className={`${s.btn} ${s.make} ${s.plus}`} data-new="" title="New" aria-label="New" aria-haspopup="menu" onClick={e => choose(e, { label: 'New', items: make, end: true })}>
          <Icon name="plus" />
        </button>
      ) : null}
      {app?.clock ? (
        <button type="button" className={`${s.choice} ${s.clock}`} data-late={app.clock.late || undefined} onClick={app.clock.press}>
          <Icon name="clock" /><span>{app.clock.says}</span>
        </button>
      ) : null}
      {bell ? (
        <button
          type="button"
          className={s.round}
          title="Notifications"
          aria-label={bell.fresh ? `Notifications, ${bell.fresh} new` : 'Notifications'}
          aria-haspopup="dialog"
          aria-expanded={bell.open}
          onClick={bell.press}
        >
          <Icon name="bell" />
          {bell.fresh ? <i className={s.dot} aria-hidden="true" /> : null}
        </button>
      ) : null}
    </header>
  )
}
