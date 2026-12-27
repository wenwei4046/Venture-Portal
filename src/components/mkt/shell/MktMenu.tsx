'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import { mktTitle, type MktCountKey, type MktNavKey, type MktNavRow } from '@/lib/marketing/nav'
import { cancelWarmIntent, warmOnIntent } from '@/lib/nav-warm'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './shell.module.css'

// Marketing's menu (Marketing View v2, note 01): the view's name over it, a row a page in its own colour — a number where
// something waits — Performance with its pages under it, and at the foot Settings and the person's name. It folds to its
// icons; in a narrow window it is a drawer over the page.

export interface MktMenuProps {
  rows: readonly MktNavRow[]
  active: MktNavKey | null
  counts: Record<MktCountKey, number> | null
  folded: boolean
  onFold: () => void
  /** The drawer of a narrow window is open. */
  open: boolean
  onClose: () => void
  /** The view's name, and what changes it. */
  view: ReactNode
  /** A row just clicked lights at once, before its page answers. */
  onPick: (key: MktNavKey) => void
  onSettings: () => void
  /** The person: what they are called, and the punch that waits for them. */
  me: { name: string; punch: 'due' | 'late' | null; open: boolean }
  onMe: () => void
}

const most = (n: number) => (n > 99 ? '99+' : String(n))

export default function MktMenu(p: MktMenuProps) {
  const router = useRouter()
  const { choose } = useDrop()
  const { folded, active, counts } = p
  const inside = p.rows.find(r => r.subs?.some(x => x.key === active))?.key ?? null
  const [spread, setSpread] = useState<MktNavKey | null>(inside)
  // A page under a row opened from elsewhere: its row is open around it.
  useEffect(() => { if (inside) setSpread(inside) }, [inside])
  useEscape(p.open, p.onClose)

  const look = (r: MktNavRow, on: boolean, more = '') => `${s.item}${on ? ` ${s.on}` : ''}${r.gap ? ` ${s.apart}` : ''}${more}`
  const hue = (r: MktNavRow) => ({ '--c': `var(--mv-h-${r.hue})` }) as CSSProperties

  const page = (r: MktNavRow, sub = false) => {
    const on = active === r.key
    const n = r.count && counts ? counts[r.count.key] : 0
    return (
      <Link
        key={r.key}
        href={r.href ?? '/marketing'}
        prefetch={false}
        className={look(r, on, sub ? ` ${s.sub}` : '')}
        style={hue(r)}
        title={r.label}
        aria-current={on ? 'page' : undefined}
        onClick={e => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
          p.onPick(r.key)
        }}
        onMouseEnter={() => warmOnIntent(router, r.href ?? '/marketing')}
        onMouseLeave={cancelWarmIntent}
      >
        <Icon name={r.icon} />
        <span>{r.label}</span>
        {n > 0 && r.count ? <b className={s.count} aria-label={`${n} ${r.count.word}`}>{most(n)}</b> : null}
      </Link>
    )
  }

  const group = (r: MktNavRow, subs: readonly MktNavRow[]) => {
    const open = spread === r.key && !folded
    return (
      <div key={r.key}>
        <button
          type="button"
          className={look(r, inside === r.key && !open)}
          style={hue(r)}
          title={r.label}
          aria-expanded={folded ? undefined : open}
          aria-haspopup={folded ? 'menu' : undefined}
          onClick={e => {
            if (!folded) return setSpread(open ? null : r.key)
            choose(e, { label: r.label, now: active ?? '', items: subs.map(x => ({ v: x.key, name: mktTitle(x.href ?? '', null).title, icon: x.icon, href: x.href })) })
          }}
        >
          <Icon name={r.icon} />
          <span>{r.label}</span>
          <Icon name="down" className={s.chev} />
        </button>
        <div className={`${s.subs}${open ? ` ${s.subsOpen}` : ''}`} role="group" aria-label={r.label}>
          <div>{subs.map(x => page(x, true))}</div>
        </div>
      </div>
    )
  }

  return (
    <aside className={`${f.mv} ${s.menu}${p.open ? ` ${s.menuOpen}` : ''}`} data-mv="" aria-label="Menu">
      <div className={s.head}>
        <div className={s.view}>{p.view}</div>
        <button type="button" className={f.round} title={folded ? 'Show menu' : 'Fold menu'} aria-label={folded ? 'Show menu' : 'Fold menu'} aria-expanded={!folded} onClick={p.onFold}>
          <Icon name="side" />
        </button>
      </div>
      <nav aria-label="Marketing">{p.rows.map(r => (r.subs ? group(r, r.subs) : page(r)))}</nav>
      <div className={s.foot}>
        <button type="button" className={s.item} title="Settings" aria-haspopup="dialog" onClick={p.onSettings}>
          <Icon name="gear" />
          <span>Settings</span>
        </button>
        <button type="button" className={s.item} title={p.me.name} aria-haspopup="menu" aria-expanded={p.me.open} onClick={p.onMe}>
          <Icon name="user" />
          <span>{p.me.name}</span>
          {p.me.punch ? <i className={`${s.due}${p.me.punch === 'late' ? ` ${s.late}` : ''}`} role="img" aria-label={p.me.punch === 'late' ? 'Not clocked in, late' : 'Clock in or out'} /> : null}
        </button>
      </div>
    </aside>
  )
}
