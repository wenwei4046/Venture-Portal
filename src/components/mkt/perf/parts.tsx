'use client'

import { Suspense, use, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { AdsFeed } from '@/lib/marketing/ads-feed'
import { addDays, addMonths } from '@/lib/marketing/board'
import { gapDays, gapsIn, listed, missing } from '@/lib/marketing/gaps'
import { count, pathOf, unsaidIn, unspentIn, type Change, type Outlet } from '@/lib/marketing/outlets'
import { daysLong, sayDay, sayDays, type Bars, type Days } from '@/lib/marketing/range'
import { whose, type Social } from '@/lib/marketing/social'
import { officeTime } from '@/lib/office-time'
import CoMark from '../frame/CoMark'
import { useDrop, type DropItem } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import RangePick from '../frame/RangePick'
import type { ReadMark } from './useDays'
import s from './perf.module.css'

// What the four pages of Performance have alike (Marketing View v2, note 13).

/** The bar's own: the days, and when the numbers were read — pressed, they are read again. */
export function DaysTools({ days, today, first, read, busy, failed, onPick, onAgain, barOnly }: {
  days: Days
  today: string
  first: string
  read: Promise<ReadMark>
  busy: boolean
  /** They could not be read again: what stands is of the hour it says. */
  failed: boolean
  onPick: (d: Days) => void
  /** Whether Meta left something out: what is over is then asked for too. */
  onAgain: (missing: boolean) => void
  /** On a phone the days stand on a line of their own. */
  barOnly?: boolean
}) {
  return (
    <>
      <span className={barOnly ? s.barOnly : undefined}><RangePick days={days} today={today} first={first} onPick={onPick} /></span>
      {failed ? <span className={s.pfNot} role="status">Could not be read again</span> : null}
      <Suspense fallback={<button type="button" className={s.pfFresh} aria-label="Reading" disabled><Icon name="again" /><span>…</span></button>}><Fresh read={read} today={today} busy={busy} onAgain={onAgain} /></Suspense>
    </>
  )
}
/** "7:10 pm"; of another day, that day. */
export const readAt = (at: number, today: string): string => (officeTime(at).format('YYYY-MM-DD') === today ? officeTime(at).format('h:mm a') : sayDay(officeTime(at).format('YYYY-MM-DD'), today))
function Fresh({ read, today, busy, onAgain }: { read: Promise<ReadMark>; today: string; busy: boolean; onAgain: (missing: boolean) => void }) {
  const { at, missing } = use(read)
  const word = readAt(at, today)
  return (
    <button type="button" className={s.pfFresh} title="Read the numbers again" aria-label={`Read ${/^\d+:/.test(word) ? 'at' : 'on'} ${word}. Read the numbers again`} disabled={busy} onClick={() => onAgain(missing)}>
      <Icon name="again" className={busy ? s.pfTurn : undefined} />
      <span>{word}</span>
    </button>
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

/** The days the address asked for are no longer read: the page opened on others. */
export const Gone = ({ days, first, today }: { days: string | null; first: string; today: string }) => (days ? <Ask more={`This page goes back to ${sayDay(first, today)}`}>{days} is no longer read</Ask> : null)

/** What to mind about some outlets' days: today's ad figures are not in yet, orders are without their amount, or something was
 * not read — nobody's inquiries, or 2990's own orders. */
export function Cautions({ outlets, days, today, noOrders }: { outlets: readonly Outlet[]; days: Days; today: string; noOrders: string | null }) {
  const { blank } = pathOf(outlets, days)
  // Meta did not say the last days just now: they stand as it said them before, and the day after that is not there yet.
  const late = days.to > addDays(today, -3) ? outlets.filter(o => o.late !== null) : []
  const dark = outlets.filter(o => !late.includes(o) && unspentIn(o, days).length)
  const quiet = !late.length && !dark.length && days.to === today && daysLong(days) <= 7 && !pathOf(outlets, { from: today, to: today }).spend
  const where = outlets.flatMap(o => { const n = pathOf([o], days).blank; return n ? [`${o.name} ${n}`] : [] }).join(', ')
  const unsaid = outlets.flatMap(o => { const l = unsaidIn(o, days).map(d => sayDays(d, today)); return l.length ? [{ at: o.name, l }] : [] })
  const all = [...new Set(unsaid.flatMap(u => u.l))]
  const own = outlets.filter(o => o.brand.code === '2990').map(o => o.name)
  return (
    <>
      {unsaid.length ? <Ask more={`${unsaid.map(u => `${u.at} ${u.l.join(', ')}`).join('; ')}: Meta gave no figures. The spend and the visits of these days are in no rate over inquiries`}>{all.length === 1 ? `Inquiries of ${all[0]} are missing` : 'Some inquiries are missing'}</Ask> : null}
      {noOrders && own.length ? <Ask more={`${noOrders} ${own.join(', ')}: the sales are the visit log’s`}>2990’s orders are missing</Ask> : null}
      {late.length ? <Ask more={`${late.map(o => `${o.name}: ${readAt(o.late!, today)}`).join('\n')}\nMeta did not answer just now`}>Ad figures as of {readAt(Math.min(...late.map(o => o.late!)), today)}</Ask> : null}
      {dark.length ? <Ask more={`${dark.map(o => `${o.name}: ${unspentIn(o, days).map(d => sayDays(d, today)).join(', ')}`).join('\n')}\nMeta did not answer`}>No ad figures for {gapDays(dark.flatMap(o => unspentIn(o, days)), today)}</Ask> : null}
      {quiet ? <Ask>No ad figures for {sayDay(today)} yet</Ask> : null}
      {blank ? <Ask more={`${where}: sales, and what is worked out from them, read too low until the amounts are in`}>{count(blank)} {blank === 1 ? 'order' : 'orders'} without an amount</Ask> : null}
    </>
  )
}
/** What Meta did not give: `word`, whose part is missing or of an earlier hour; pressed, why, in its own words. */
export const NotAll = ({ refused, word }: { refused: readonly string[]; word?: string | null }) =>
  (word || refused.length ? <Ask more={[...new Set(refused)].join('\n') || undefined}>{word || 'Not everything came from Meta'}</Ask> : null)
const oldest = (l: readonly { at: number | null }[], today: string) => readAt(Math.min(...l.flatMap(x => x.at ?? [])), today)
/** Beside the posts of some days: whose did not come, else whose are as Meta said them before. */
export function postsWord(got: Social, days: Days, brand: string, today: string): string | null {
  const late = days.to >= addMonths(today, 0) ? got.asked.filter(a => a.late && (!brand || a.brand.code === brand)) : []
  // One that did not answer today has none of today: that is said with its hour.
  const gone = (l: Social['gaps']) => l.filter(g => (!brand || !g.brand || g.brand.code === brand) && !late.some(a => a.net === g.net && a.brand.code === g.brand?.code))
  const here = gone(gapsIn(got.gaps, days))
  const all = here.length ? here : gone(got.gaps.filter(g => !g.what.length))
  if (all.length) return missing(whose(all, got.crowds, brand), all, days, today)
  return late.length ? `${whose(late, got.crowds, brand)} as of ${oldest(late, today)}` : null
}
/** Beside the ads of some outlets and days: the same. */
export function adsWord(feed: AdsFeed, days: Days, outlets: readonly string[], today: string): string | null {
  const late = days.to > addDays(today, -3) ? feed.late.filter(l => outlets.includes(l.outlet)) : []
  const of = (l: readonly { outlet: string }[]) => (outlets.every(id => l.some(x => x.outlet === id)) ? 'Ads' : `Ads of ${listed(l.map(x => feed.outlets[x.outlet]?.name ?? ''))}`)
  const gone = gapsIn(feed.gaps, days).filter(g => outlets.includes(g.outlet) && !late.some(l => l.outlet === g.outlet))
  if (gone.length) return missing(of(gone), gone, days, today, true)
  return late.length ? `${of(late)} as of ${oldest(late, today)}` : null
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
