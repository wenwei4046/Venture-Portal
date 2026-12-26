'use client'

import { useMemo, useRef } from 'react'
import { CAMP_MAX_PRODUCTS, PRODUCT_NAME_MAX, productKey, shelfOf, type CampKit, type CampProduct, type Good } from '@/lib/marketing/campaigns'
import { useDrop, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Marks } from '../talk'
import type { Put } from './Offers'
import s from './campaign.module.css'

// On which products (note 10): from the list of its company — one, a whole kind, all of them —, or any other by its name.
// The list stays open while several are ticked; the ones ticked stand on top as it opens.

const bare = ({ id, name, cat }: CampProduct): CampProduct => ({ ...(id ? { id } : {}), name: name.slice(0, PRODUCT_NAME_MAX).trim(), ...(cat ? { cat } : {}) })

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
  const pics = useMemo(() => new Map(kit.models.map(m => [m.id, m.pic])), [kit])
  const co = (id: string) => kit.subs.find(x => x.id === id)?.name ?? ''

  const flip = (p: CampProduct & { sub?: string }) => {
    const key = productKey(p)
    if (!sub && p.sub) onSub?.(p.sub)
    return put(now => ({
      products: now.products.some(x => productKey(x) === key) ? now.products.filter(x => productKey(x) !== key) : now.products.length < CAMP_MAX_PRODUCTS ? [...now.products, bare(p)] : now.products,
    })).products
  }
  const list = (on: readonly CampProduct[]): DropList => {
    const has = (key: string) => on.some(p => productKey(p) === key)
    const typed = [...on.filter(p => !p.id), ...kit.typed.filter(t => (!sub || t.sub === sub) && !on.some(p => productKey(p) === productKey(t))).map(t => ({ name: t.name }))]
    const all: (CampProduct & Partial<Good>)[] = [...typed, ...goods]
    const rows = [...all.filter(p => has(productKey(p))), ...all.filter(p => !has(productKey(p)))]
    const many = !sub && new Set(goods.map(g => g.sub)).size > 1
    const at = (ticked: readonly CampProduct[]): DropList => ({
      label: 'Products', find: true, hint: goods.length ? 'Search' : 'Product name', has: v => ticked.some(p => productKey(p) === v),
      add: ticked.length < CAMP_MAX_PRODUCTS ? (name, next) => next(list(flip(bare({ name })))) : undefined,
      items: rows.map(p => ({
        off: ticked.length >= CAMP_MAX_PRODUCTS && !ticked.some(x => productKey(x) === productKey(p)),
        v: productKey(p), name: p.name, pic: p.pic ?? undefined, icon: 'sofa', note: p.n ? String(p.n) : many && p.sub ? co(p.sub) : p.cat, words: [p.cat, p.brand, p.sub && co(p.sub)].filter(Boolean).join(' '),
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
              {/* eslint-disable-next-line @next/next/no-img-element -- the product's own photo, at the POS's address */}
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
