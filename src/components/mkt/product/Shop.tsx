'use client'

import { useMemo, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import {
  findsProduct, IS, isOf, kindName, kindsOf, NO_SERIES, seriesPrice, shortSeries, tileOf, waits,
  type Brand, type Is, type ProductRow, type Series, type Shop as ShopData,
} from '@/lib/marketing/stories'
import { useDrop, useMenu, type DropItem } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { pressIfStill } from '../frame/press'
import { Mark, Pic, PicButton, Search, seriesList, SeriesPick } from './parts'
import { srcOf } from './photo'
import s from './shop.module.css'

// A brand's products (note 15): its series on top, each in its own colours — press one and only its products are left, drop a
// product on it and it is in it —; the kinds and how far each product is, to narrow them; then the products, the ones with the
// most to show first, those turned off in the POS apart. Cards, or a list whose heads sort. Their pictures are the ones the POS shows: one
// it has none of is pressed for its photo.

export type Sort = 'name' | 'kind' | 'series' | 'skus' | 'is'
/** How the list stands: kept while a product opened from it is on screen. */
export interface ShopLook { view: 'card' | 'list'; q: string; kind: string; is: Is | ''; series: string | null; sort: Sort | ''; down: boolean }
/** `series`: null every product, '' those in none, else one series by its id. */
export const SHOP_LOOK: ShopLook = { view: 'card', q: '', kind: '', is: '', series: null, sort: '', down: false }

const HEADS: readonly { v: Sort; name: string }[] = [{ v: 'name', name: 'Product' }, { v: 'kind', name: 'Category' }, { v: 'series', name: 'Series' }, { v: 'skus', name: 'SKUs' }, { v: 'is', name: 'Status' }]
const STANDS: readonly Is[] = ['none', 'draft', 'live']
const byName = (a: ProductRow, b: ProductRow) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })

export default function Shop({ brand, shop, look, onLook, can, band, deliveries, onOpen, onPoint, onSeries, onPut, onNewSeries, onAddTo, onNew, onWarranty, onFabrics, onBulk, photo, menu }: {
  brand: Brand
  /** With the series just begun in this window among its own. */
  shop: ShopData
  look: ShopLook
  onLook: (change: Partial<ShopLook>) => void
  can: boolean
  /** The series opened, over the list. */
  band: ReactNode
  /** The way to the photos drivers took of them: here where the bar has no room for it. */
  deliveries: ReactNode
  onOpen: (r: ProductRow) => void
  /** Pointed at: it is read already. */
  onPoint: (r: ProductRow) => void
  onSeries: (id: string | null) => void
  onPut: (keys: string[], series: string | null) => void
  /** A series begun here; `keys`: with these in it. */
  onNewSeries: (keys?: string[]) => void
  /** Many products into the series that is open. */
  onAddTo: () => void
  /** A product typed here; none where the list comes by itself. */
  onNew: (() => void) | null
  /** What each kind is covered for. */
  onWarranty: () => void
  onFabrics: () => void
  /** Many of them filled in at once; null: whoever may only read. */
  onBulk: (() => void) | null
  /** What can be done with a product's photo in its POS, and whether one is on its way; null: nothing. */
  photo: { busy: (key: string) => boolean; lines: (r: ProductRow) => DropItem[] } | null
  /** What can be done to a product, on a right click. */
  menu: (r: ProductRow) => DropItem[]
}) {
  const { rows, series, feed } = shop
  const { choose } = useDrop()
  const [dragged, setDragged] = useState('')
  const [over, setOver] = useState<string | null>(null)
  const word = look.q.trim().toLowerCase()
  const kinds = useMemo(() => kindsOf(brand, rows), [brand, rows])
  const inSeries = useMemo(() => rows.filter(r => (!word || findsProduct(r).includes(word)) && (look.series === null || (r.series ?? '') === look.series)), [rows, word, look.series])
  const inKind = inSeries.filter(r => !look.kind || r.kind === look.kind)
  const shown = useMemo(() => {
    const place = new Map(series.map((x, i) => [x.id, i]))
    const full = (r: ProductRow) => (r.told ? 2 : 0) + (r.face ? 1 : 0)
    const kind = (r: ProductRow) => kinds.indexOf(r.kind)
    const value: Record<Sort, (r: ProductRow) => number> = { name: () => 0, kind, series: r => (r.series ? place.get(r.series) ?? 98 : 99), skus: r => r.skus, is: r => IS[isOf(r)].rank }
    const turn = look.down ? -1 : 1
    return inKind.filter(r => !look.is || isOf(r) === look.is).sort((a, b) => {
      // What has the most to show comes first, until a head sorts.
      if (!look.sort) return full(b) - full(a) || kind(a) - kind(b) || byName(a, b)
      if (look.sort === 'name') return turn * byName(a, b)
      return turn * (value[look.sort](a) - value[look.sort](b)) || byName(a, b)
    })
  }, [inKind, series, kinds, look.is, look.sort, look.down])
  const many = series.length > 0
  const covers = can || Object.values(shop.warranty.of).some(v => v.trim())
  const own = series.some(x => x.no === null)
  const bandOn = !!look.series
  const empty = bandOn && !inSeries.length && !word
  const groups = [
    { label: feed ? 'On in the POS' : 'On sale', title: '', rows: shown.filter(r => r.on) },
    { label: feed ? 'Off in the POS' : 'Off sale', title: feed ? 'Off in POS' : 'Off sale', rows: shown.filter(r => !r.on) },
  ].filter(g => g.rows.length)
  const seriesOf = (r: ProductRow) => series.find(x => x.id === r.series) ?? null
  /** Another series, or a first story, that the tablets do not show yet. */
  const flag = (r: ProductRow) => (waits(r, series) ? 'Waits for Publish' : '')

  const clicks = useMenu(el => {
    const box = el.closest<HTMLElement>('[data-key]')
    const r = box && rows.find(x => x.key === box.dataset.key)
    return r ? { el: box, list: { label: r.name, items: menu(r) } } : null
  })
  const pick = (r: ProductRow) => (can ? (e: MouseEvent<HTMLElement>) => choose(e, seriesList(series, r.series, id => onPut([r.key], id), () => onNewSeries([r.key]))) : null)

  const drop = (id: string | null) => (can ? {
    onDragOver: (e: DragEvent) => { if (!dragged) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== (id ?? '')) setOver(id ?? '') },
    onDragLeave: () => setOver(was => (was === (id ?? '') ? null : was)),
    onDrop: (e: DragEvent) => { if (!dragged) return; e.preventDefault(); const key = dragged; setDragged(''); setOver(null); onPut([key], id) },
  } : {})
  const tile = (x: Series | null) => {
    const its = rows.filter(r => (r.series ?? null) === (x?.id ?? null))
    const pics = x ? its.map(r => srcOf(r.face, true)).filter((p): p is string => !!p).slice(0, 4) : []
    const id = x?.id ?? ''
    return (
      <button key={id} type="button" className={s.tile} data-pv={tileOf(x)} data-in={over === id || undefined} aria-pressed={look.series === id} onClick={() => onSeries(look.series === id ? null : id)} {...drop(x?.id ?? null)}>
        <span className={s.tileName}>{x ? shortSeries(x.name) : NO_SERIES}</span>
        <span className={s.tileN}>{its.length}</span>
        <span className={s.tileFoot}>
          <span>{seriesPrice(x)}</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- the products' own photos */}
          <span className={s.tilePics} aria-hidden="true">{pics.map((p, i) => <img key={i} src={p} alt="" draggable={false} />)}</span>
        </span>
      </button>
    )
  }
  const carry = (r: ProductRow) => (can && many ? {
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => { setDragged(r.key); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.name); pressIfStill(e) },
    onDragEnd: () => { setDragged(''); setOver(null) },
  } : {})
  /** Anywhere on it opens it, but what is pressed for itself. */
  const opens = (r: ProductRow) => ({
    'data-key': r.key, 'data-off': r.on ? undefined : '', onPointerEnter: () => onPoint(r),
    onClick: (e: MouseEvent<HTMLElement>) => { if (!(e.target instanceof Element && e.target.closest('button:not([data-open])'))) onOpen(r) },
  })
  const nameOf = (r: ProductRow) => <button type="button" className={s.name} data-open="" title={r.name} onFocus={() => onPoint(r)}>{r.name}</button>
  const picOf = (r: ProductRow) => (photo && (!r.face || photo.busy(r.key))
    ? <PicButton shot={r.face} label={`Add a photo of ${r.name}`} busy={photo.busy(r.key)} onPress={e => choose(e, { label: `Photo of ${r.name}`, items: photo.lines(r) })} /> : <Pic shot={r.face} />)

  return (
    <div className={brand.id === 'carres' ? s.carres : undefined} {...clicks}>
      <Search className={s.searchPhone} q={look.q} onQ={q => onLook({ q })} />
      {deliveries ? <div className={s.photosPhone}>{deliveries}</div> : null}
      {many ? (
        <section className={`${s.series}${own ? ` ${s.serOwn}` : ''}`} aria-label="Series">
          {series.map(tile)}
          {tile(null)}
          {can && own ? <button type="button" className={s.serNew} title="New series" aria-label="New series" onClick={() => onNewSeries()}><Icon name="plus" /></button> : null}
        </section>
      ) : can ? <button type="button" className={`${s.serNew} ${s.serFirst}`} onClick={() => onNewSeries()}><Icon name="plus" />Series</button> : null}
      {band}
      <div className={s.filter}>
        <div className={`${f.seg} ${f.words} ${s.kinds}`} role="group" aria-label="Category">
          {['', ...kinds].map(k => {
            const n = k ? inSeries.filter(r => r.kind === k).length : inSeries.length
            return n || look.kind === k || look.series === null ? <button key={k} type="button" aria-pressed={look.kind === k} onClick={() => onLook({ kind: k })}>{k ? kindName(k) : 'All'}<small>{n}</small></button> : null
          })}
        </div>
        <div className={s.aside}>
          {onBulk ? <button type="button" className={`${f.btn} ${s.toCover}`} title="Fill in many products at once" aria-haspopup="dialog" onClick={onBulk}><Icon name="table" />Bulk edit</button> : null}
          {shop.fabrics.series.length ? <button type="button" className={`${f.btn} ${s.toCover}`} title="What each fabric can do" aria-haspopup="dialog" onClick={onFabrics}><Icon name="tint" />Fabrics</button> : null}
          {covers ? <button type="button" className={`${f.btn} ${s.toCover}`} title="Default warranty" aria-haspopup="dialog" onClick={onWarranty}><Icon name="shield" />Warranty</button> : null}
          <div className={s.facts} role="group" aria-label="Status">
            {STANDS.map(is => (
              <button key={is} type="button" className={s.fact} aria-pressed={look.is === is} onClick={() => onLook({ is: look.is === is ? '' : is })}>
                <Mark is={is} words={IS[is].name} n={inKind.filter(r => isOf(r) === is).length} />
              </button>
            ))}
          </div>
        </div>
      </div>
      {groups.map((g, i) => (
        <section key={g.label} aria-label={g.label}>
          {g.title ? <h2 className={s.group}><Icon name="eyeoff" />{g.title}<small>{g.rows.length}</small></h2> : null}
          {look.view === 'card' ? (
            <div className={s.cards}>
              {g.rows.map(r => (
                <article key={r.key} className={s.card} data-dragged={dragged === r.key || undefined} {...opens(r)} {...carry(r)}>
                  {picOf(r)}
                  {flag(r) ? <span className={s.flag}>{flag(r)}</span> : null}
                  <div className={s.cardTop}>{nameOf(r)}<Mark is={isOf(r)} /></div>
                  <div className={s.cardFoot}>
                    {many ? <SeriesPick series={seriesOf(r)} onPick={pick(r)} /> : null}
                    <span className={s.kind}>{kindName(r.kind)}</span>
                  </div>
                </article>
              ))}
              {onNew && i === 0 && g.rows[0].on && !bandOn ? <button type="button" className={s.ghost} onClick={onNew}><Icon name="plus" />Product</button> : null}
            </div>
          ) : (
            <div className={`${f.sheet} ${s.sheet}`}>
              <table className={`${s.list}${many ? '' : ` ${s.noSer}`}`}>
                <thead>
                  <tr>
                    {HEADS.map(h => {
                      const on = look.sort === h.v
                      return (
                        <th key={h.v} scope="col" aria-sort={on ? (look.down ? 'descending' : 'ascending') : 'none'}>
                          <button type="button" className={s.sort} data-on={on || undefined} onClick={() => onLook({ sort: h.v, down: on ? !look.down : false })}>{h.name}<Icon name={on && look.down ? 'down' : 'up'} /></button>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map(r => (
                    <tr key={r.key} {...opens(r)}>
                      <td><div className={s.rowName}>{picOf(r)}{nameOf(r)}</div></td>
                      <td>{kindName(r.kind)}</td>
                      <td><SeriesPick series={seriesOf(r)} onPick={pick(r)} /></td>
                      <td className={s.skus}>{r.typed ? '–' : r.skus}</td>
                      <td><Mark is={isOf(r)} words={flag(r) || IS[isOf(r)].name} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {onNew && i === 0 && !bandOn ? <button type="button" className={s.add} onClick={onNew}><Icon name="plus" />Product</button> : null}
            </div>
          )}
        </section>
      ))}
      {empty && can ? <div className={s.cards}><button type="button" className={s.ghost} onClick={onAddTo}><Icon name="plus" />Products</button></div> : null}
      {!shown.length && !(empty && can) ? (
        !rows.length && onNew ? <div className={s.cards}><button type="button" className={s.ghost} onClick={onNew}><Icon name="plus" />Product</button></div> : <div className={f.none}>No results</div>
      ) : null}
    </div>
  )
}
