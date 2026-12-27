'use client'

import { useMemo, useRef } from 'react'
import { CAMP_MAX_PRODUCTS, PRODUCT_NAME_MAX, productKey, shelfOf, type CampKit, type CampProduct, type Good } from '@/lib/marketing/campaigns'
import { fold } from '@/lib/marketing/stories'
import { fileRoute } from '@/lib/storage/browser'
import { useDrop, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Marks } from '../talk'
import type { Put } from './Offers'
import s from './campaign.module.css'

// On which products (note 10): from the list of its company, as its Product page has them — one, a whole kind, all of them —,
// or any other by its name. The list stays open while several are ticked; the ones ticked stand on top as it opens. A name
// typed that is on the list, however it is written, is that product.

const bare = ({ id, name, cat }: CampProduct): CampProduct => ({ ...(id ? { id } : {}), name: name.slice(0, PRODUCT_NAME_MAX).trim(), ...(cat ? { cat } : {}) })
const called = (a: CampProduct, b: CampProduct) => { const w = fold(a.name); return !!w && w === fold(b.name) }
/** One more: a product of the list stands in the place of its name, typed before. */
const withOne = (on: readonly CampProduct[], p: CampProduct): CampProduct[] => {
  const rest = p.id ? on.filter(x => x.id || !called(x, p)) : [...on]
  return rest.length < CAMP_MAX_PRODUCTS ? [...rest, bare(p)] : [...on]
}

export default function Products({ products, put, kit, sub, onSub, most, can }: {
  products: readonly CampProduct[]
  put: Put
  kit: CampKit
  /** Whose campaign it is; none yet, and a product picked says it. */
  sub: string | null
  onSub?: (sub: string) => void
  /** How many stand in the row before the rest is counted. */
  most: number
  can: boolean
}) {
  const { choose } = useDrop()
  const plus = useRef<HTMLButtonElement>(null)
  const goods = useMemo(() => (sub ? shelfOf(kit, sub) : kit.subs.flatMap(x => shelfOf(kit, x.id))), [kit, sub])
  const pics = useMemo(() => new Map(kit.models.map(m => [m.id, m.face ? fileRoute('marketing', m.face) : m.pic])), [kit])
  const names = useMemo(() => new Set(goods.map(g => fold(g.name))), [goods])
  const co = (id: string) => kit.subs.find(x => x.id === id)?.name ?? ''

  const flip = (p: CampProduct & { sub?: string }) => {
    const key = productKey(p)
    if (!sub && p.sub) onSub?.(p.sub)
    return put(now => ({ products: now.products.some(x => productKey(x) === key) ? now.products.filter(x => productKey(x) !== key) : withOne(now.products, p) })).products
  }
  /** A name typed: one that is on already stays on. */
  const take = (name: string) => {
    const good = goods.find(g => called(g, { name }))
    const to: CampProduct & { sub?: string } = good ?? { name }
    if (!sub && to.sub) onSub?.(to.sub)
    return put(now => (now.products.some(x => productKey(x) === productKey(to) || (!good && called(x, to))) ? {} : { products: withOne(now.products, to) })).products
  }
  const list = (on: readonly CampProduct[]): DropList => {
    const has = (key: string) => on.some(p => productKey(p) === key)
    // What is on it and on no list — typed, or gone from it since —, then the names typed on others.
    const typed = [...on.filter(p => !p.id || !goods.some(g => g.id === p.id)), ...kit.typed.filter(t => (!sub || t.sub === sub) && !names.has(fold(t.name)) && !on.some(p => called(p, t))).map(t => ({ name: t.name }))]
    const all: (CampProduct & Partial<Good>)[] = [...typed, ...goods]
    const rows = [...all.filter(p => has(productKey(p))), ...all.filter(p => !has(productKey(p)))]
    const many = !sub && new Set(goods.map(g => g.sub)).size > 1
    const at = (ticked: readonly CampProduct[]): DropList => ({
      label: 'Products', find: true, hint: goods.length ? 'Search or type' : 'Product name', names: !goods.length, has: v => ticked.some(p => productKey(p) === v),
      add: ticked.length < CAMP_MAX_PRODUCTS ? (name, next) => next(list(take(name))) : undefined,
      items: rows.map(p => ({
        off: ticked.length >= CAMP_MAX_PRODUCTS && !ticked.some(x => productKey(x) === productKey(p)),
        v: productKey(p), name: p.name, pic: (p.id && pics.get(p.id)) || undefined, icon: 'sofa',
        note: [many && p.sub && co(p.sub), p.n && String(p.n), p.off && 'Off sale'].filter(Boolean).join(', ') || p.cat, words: [p.cat, p.brand, p.sub && co(p.sub), fold(p.name)].filter(Boolean).join(' '),
        do: next => next(at(flip(p))),
      })),
    })
    return at(on)
  }
  const shown = products.length > most ? most - 1 : most
  const open = (e: React.MouseEvent<HTMLElement>) => choose(e, list(products))
  if (!can && !products.length) return <span className={s.nothing}>–</span>
  return (
    <div className={s.bits}>
      {products.slice(0, can ? shown : undefined).map(p => {
        const pic = p.id ? pics.get(p.id) : null
        return (
          <span key={productKey(p)} className={s.bit} data-part={`product:${productKey(p)}`} data-name={p.name}>
            <span className={s.good} title={[p.name, p.cat].filter(Boolean).join(', ')}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo, in the portal's bucket or at the POS's address */}
              {pic ? <img src={pic} alt="" loading="lazy" /> : <Icon name="sofa" />}
              <span>{p.name}</span>
            </span>
            <Marks part={`product:${productKey(p)}`} className={s.onBit} />
            {can ? <button type="button" className={s.cut} title="Remove" aria-label={`Remove ${p.name}`} onClick={() => flip(p)}><Icon name="x" /></button> : null}
          </span>
        )
      })}
      {/* Its list hangs at the + : unticked down to the row, this one is gone, and the list with it. */}
      {can && products.length > shown ? <button type="button" className={s.rest} aria-haspopup="menu" onClick={() => plus.current?.click()}>+{products.length - shown}</button> : null}
      {can ? <button ref={plus} type="button" className={`${f.round} ${s.plus}`} title="Add product" aria-label="Add product" aria-haspopup="menu" onClick={open}><Icon name="plus" /></button> : null}
    </div>
  )
}
