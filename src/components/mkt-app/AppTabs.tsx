'use client'

import { useRef, type CSSProperties, type MouseEvent } from 'react'
import Link from 'next/link'
import { useTuckOnScroll } from '@/components/pwa/tuck'
import type { AppTab, AppTabRow } from '@/lib/mkt-app/tabs'
import { useDrop, type DropItem } from '../mkt/frame/Drop'
import { Icon } from '../mkt/frame/icons'
import f from '../mkt/frame/frame.module.css'
import s from './app.module.css'

// The five tabs at the thumb: glass over the page, as its bar is. They step aside while one reads on (components/pwa/tuck.ts) and
// under a page that is opened over them.

const most = (n: number) => (n > 99 ? '99+' : String(n))

export default function AppTabs({ tabs, at, going, make, badges, resetKey, onTab }: {
  tabs: readonly AppTabRow[]
  /** The tab on the screen; null: a page stands over them. */
  at: AppTab | null
  /** The one just pressed: lit at once, its page answers after. */
  going: AppTab | null
  /** What + makes; none for whoever may make nothing. */
  make: readonly DropItem[]
  /** What waits there, and what it is. */
  badges: Partial<Record<AppTab, { n: number; word: string }>>
  resetKey: string
  onTab: (e: MouseEvent<HTMLAnchorElement>, tab: AppTabRow) => void
}) {
  const bar = useRef<HTMLElement>(null)
  const { choose, by } = useDrop()
  const tucked = useTuckOnScroll(bar, !!at && !by, resetKey)
  const away = !at || tucked
  const link = (t: AppTabRow) => {
    const b = badges[t.key]
    return (
      <Link key={t.key} href={t.href} prefetch={false} className={s.tab} style={{ '--c': `var(--mv-h-${t.hue})` } as CSSProperties} aria-current={at === t.key ? 'page' : undefined} data-on={(going ?? at) === t.key || undefined} onClick={e => onTab(e, t)}>
        <Icon name={t.icon} />
        <span>{t.label}</span>
        {b?.n ? <b aria-label={`${b.n} ${b.word}`}>{most(b.n)}</b> : null}
      </Link>
    )
  }
  const half = Math.ceil(tabs.length / 2)
  return (
    <nav ref={bar} className={`${f.mv} ${f.glass} ${s.tabs} print:hidden`} data-mv="" data-mkt-tabs={at ? 'on' : 'off'} data-away={away || undefined} inert={away || undefined} aria-label="Marketing">
      {tabs.slice(0, half).map(link)}
      {make.length ? (
        <button type="button" className={s.plus} data-new="" title="New" aria-label="New" aria-haspopup="menu" onClick={e => choose(e, { label: 'New', items: make })}>
          <Icon name="plus" />
        </button>
      ) : null}
      {tabs.slice(half).map(link)}
    </nav>
  )
}
