'use client'

import type { CSSProperties, MouseEvent } from 'react'
import { IS, NO_SERIES, seriesPrice, shortSeries, tileOf, type Is, type Series, type Shot } from '@/lib/marketing/stories'
import type { DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { srcOf } from './photo'
import s from './shop.module.css'

// The small parts the list of products, its window and a product's own page draw the same (note 15).

/** How far it is: a dashed ring, a ring half full, a tick — with its word, how many there are of it, or its word for whoever
 * cannot see the sign. */
export function Mark({ is, words, n }: { is: Is; words?: string; n?: number }) {
  const sign = is === 'live' ? <i className={f.disc} aria-hidden="true"><Icon name="check" /></i>
    : is === 'draft' ? <i className={`${f.ring} ${s.half}`} style={{ '--p': '50%' } as CSSProperties} aria-hidden="true" />
      : <i className={s.ring0} aria-hidden="true" />
  return words === undefined
    ? <span className={s.mark} data-is={is} role="img" aria-label={IS[is].name} title={IS[is].name}>{sign}</span>
    : <span className={s.mark} data-is={is}>{sign}{n === undefined ? null : <span>{n}</span>}<span>{words}</span></span>
}

/** Its picture, else the sign of one that is still to come. */
export function Pic({ shot, none = 'camera', className = '' }: { shot: Shot | null; none?: IconName; className?: string }) {
  const src = srcOf(shot, true)
  return (
    <span className={`${s.pic} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo, in the bucket or at the POS's address */}
      {src ? <img src={src} alt="" loading="lazy" draggable={false} /> : <Icon name={none} />}
    </span>
  )
}

/** …to be pressed, for another one: its sign says so, and turns while that is on its way. */
export function PicButton({ shot, label, busy, menu = true, onPress, className = '' }: { shot: Shot | null; label: string; busy: boolean; menu?: boolean; onPress: (e: MouseEvent<HTMLButtonElement>) => void; className?: string }) {
  const src = srcOf(shot, true)
  const sign = <Icon name={busy ? 'repeat' : 'camera'} />
  return (
    <button type="button" className={`${s.pic} ${s.picBtn} ${className}`} title={busy ? 'On its way' : label} aria-label={label} aria-haspopup={menu ? 'menu' : undefined} data-busy={busy || undefined} onClick={onPress}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo, in the bucket or at the POS's address */}
      {src ? <><img src={src} alt="" loading="lazy" draggable={false} /><i className={s.picSign} aria-hidden="true">{sign}</i></> : sign}
    </button>
  )
}

export const Dot = ({ series, className = '' }: { series: Series; className?: string }) => <i className={`${s.seriesDot} ${className}`} data-pv={tileOf(series)} aria-hidden="true" />

/** The series one may be put in, with what each costs; `add` makes a new one. */
export const seriesList = (all: readonly Series[], now: string | null, pick: (id: string | null) => void, add?: () => void): DropList => ({
  label: 'Series', now: now ?? '', pick: v => pick(v || null),
  items: [
    ...all.map(x => ({ v: x.id, name: shortSeries(x.name), dot: tileOf(x), note: seriesPrice(x) })),
    { v: '', name: NO_SERIES, dot: tileOf(null) },
    ...(add ? [{ name: 'New series', icon: 'plus' as const, gap: true, do: add }] : []),
  ],
})
/** Which series it is in: pressed, the list of them. Whoever may not change it reads it. */
export function SeriesPick({ series, onPick, className = '', big }: { series: Series | null; onPick: ((e: MouseEvent<HTMLButtonElement>) => void) | null; className?: string; big?: boolean }) {
  const look = `${f.choice} ${s.serPick} ${className}`
  const inner = <>{series ? <Dot series={series} /> : null}<span>{series ? shortSeries(series.name) : NO_SERIES}</span></>
  if (!onPick) return <span className={look} data-none={series ? undefined : ''}>{inner}</span>
  return (
    <button type="button" className={look} data-none={series ? undefined : ''} data-big={big || undefined} title="Series" aria-haspopup="listbox" onClick={e => { e.stopPropagation(); onPick(e) }}>
      {inner}<Icon name="pick" />
    </button>
  )
}

/** A field that searches the page. */
export function Search({ q, onQ, className = '' }: { q: string; onQ: (q: string) => void; className?: string }) {
  return (
    <label className={`${f.search} ${className}`}>
      <Icon name="find" />
      <input type="search" placeholder="Search" aria-label="Search products" value={q} onChange={e => onQ(e.target.value)} />
    </label>
  )
}
