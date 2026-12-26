'use client'

import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { count, pathOf, type Change, type Outlet } from '@/lib/marketing/outlets'
import { daysLong, sayDay, type Bars, type Days } from '@/lib/marketing/range'
import CoMark from '../frame/CoMark'
import { useDrop, type DropItem } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import RangePick from '../frame/RangePick'
import s from './perf.module.css'

// What the four pages of Performance have alike (Marketing View v2, note 13).

/** The bar's own: the days, and when they were read — pressed, they are read again. */
export function DaysTools({ days, today, first, read, busy, onPick, onAgain, barOnly }: {
  days: Days
  today: string
  first: string
  read: string
  busy: boolean
  onPick: (d: Days) => void
  onAgain: () => void
  /** On a phone the days stand on a line of their own. */
  barOnly?: boolean
}) {
  return (
    <>
      <span className={barOnly ? s.barOnly : undefined}><RangePick days={days} today={today} first={first} onPick={onPick} /></span>
      <button type="button" className={s.pfFresh} title="Read the numbers again" aria-label={`Read at ${read}. Read the numbers again`} disabled={busy} onClick={onAgain}>
        <Icon name="again" className={busy ? s.pfTurn : undefined} />
        <span>{read}</span>
      </button>
    </>
  )
}

/** A brand, or all of them: the chip the page's figures begin with. */
export function BrandChip({ brands, now, onPick }: { brands: readonly { code: string; name: string }[]; now: string; onPick: (code: string) => void }) {
  const { choose } = useDrop()
  const on = brands.find(b => b.code === now)
  const items: DropItem[] = [{ v: '', name: 'All brands' }, ...brands.map(b => ({ v: b.code, name: b.name }))]
  return (
    <button type="button" className={s.pfChip} title="Brand" aria-haspopup="listbox" onClick={(e: MouseEvent<HTMLElement>) => choose(e, { label: 'Brand', items, now, pick: v => onPick(String(v)) })}>
      {on ? <CoMark co={on} /> : <><Icon name="all" /><b>All brands</b></>}
      <Icon name="pick" />
    </button>
  )
}

/** What to mind beside the page's chips; pressed, it says the rest under them. */
export function Ask({ children, more }: { children: ReactNode; more?: string }) {
  const [open, setOpen] = useState(false)
  const look = `${s.pfChip} ${s.pfChipAsk}`
  if (!more) return <span className={look}><Icon name="late" />{children}</span>
  return (
    <>
      <button type="button" className={look} title={more} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="late" />{children}</button>
      {open ? <p className={s.pfAskMore} role="status">{more}</p> : null}
    </>
  )
}

/** What to mind about some outlets' days: today's ad figures are not in yet, or orders are without their amount. */
export function Cautions({ outlets, days, today }: { outlets: readonly Outlet[]; days: Days; today: string }) {
  const { blank } = pathOf(outlets, days)
  const quiet = days.to === today && daysLong(days) <= 7 && !pathOf(outlets, { from: today, to: today }).spend
  const where = outlets.flatMap(o => { const n = pathOf([o], days).blank; return n ? [`${o.name} ${n}`] : [] }).join(', ')
  return (
    <>
      {quiet ? <Ask>No ad figures for {sayDay(today)} yet</Ask> : null}
      {blank ? <Ask more={`${where}: sales, and what is worked out from them, read too low until the amounts are in`}>{count(blank)} {blank === 1 ? 'order' : 'orders'} without an amount</Ask> : null}
    </>
  )
}

/** What moved since the days before. */
export function Moved({ by, title }: { by: Change | null; title?: string }) {
  if (!by) return null
  return (
    <span className={by.good === null ? s.ovSame : by.good ? s.pfUp : s.pfLess} title={title}>
      <Icon name={by.down ? 'mdown' : 'mup'} />
      <span className="sr-only">{by.down ? 'down ' : 'up '}</span>
      {by.word}
    </span>
  )
}

/** A picture from where it stands, or its sign where there is none or it does not come. */
export function Shot({ src, icon, film, deck, over, className, children }: { src: string | null; icon: IconName; film?: boolean; deck?: boolean; /** What stands over it. */ over?: ReactNode; className: string; children?: ReactNode }) {
  const [gone, setGone] = useState<string | null>(null)
  return (
    <span className={className}>
      {src && gone !== src ? (
        // eslint-disable-next-line @next/next/no-img-element -- Meta's and the POS's own addresses: nothing of theirs is kept here
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setGone(src)} />
      ) : children ?? <Icon name={icon} />}
      {film ? <i className={s.soPlay} aria-hidden="true" /> : null}
      {deck ? <i className={s.soDeck} aria-hidden="true"><Icon name="deck" /></i> : null}
      {over}
    </span>
  )
}

export interface Column {
  key: string
  word: string
  /** What stands over the bar. */
  value: string
  /** Of the tallest: 0 – 1. */
  tall: number
  tip: string
  lit: boolean
  open: boolean
}
/** A figure over time: the days chosen in full colour, those before them standing back, the one still running hatched. */
export function TimeBars({ name, bars, cols, says }: { name: string; bars: Bars; cols: readonly Column[]; says: string }) {
  return (
    <div className={`${s.ovWeeks}${bars.thin ? ` ${s.ovThin}` : cols.length > 8 ? ` ${s.ovMany}` : ''}`} style={{ '--n': cols.length } as CSSProperties} role="img" aria-label={`${name}: ${says}`}>
      {cols.map(c => (
        <span key={c.key} className={`${s.ovWk}${c.lit ? '' : ` ${s.ovPast}`}${c.open ? ` ${s.ovOpen}` : ''}`} title={c.tip}>
          <i style={{ height: c.tall > 0 ? `calc(var(--plot) * ${Math.min(1, c.tall).toFixed(3)})` : '2px' }}><b>{c.value}</b></i>
          <small>{c.word}</small>
        </span>
      ))}
    </div>
  )
}

/** Five little bars, the tallest solid. */
export function Mini({ values }: { values: readonly number[] }) {
  const max = Math.max(1, ...values)
  return (
    <span className={s.pfMini} aria-hidden="true">
      {values.map((v, i) => <i key={i} className={v === max ? s.pfFirst : undefined} style={{ height: `${((v / max) * 100).toFixed(1)}%` }} />)}
    </span>
  )
}

/** A part of a page on its way: its place kept, so nothing under it moves when it is in. */
export function Wait({ tall, className = '' }: { tall: number; className?: string }) {
  return <div className={`${s.wait} ${className}`} style={{ minHeight: tall }} role="status" aria-busy="true"><span className="sr-only">Reading…</span></div>
}
