'use client'

import { useMemo, useRef } from 'react'
import { called, meantBy, withOne } from '@/lib/marketing/campaign-goods'
import { CAMP_MAX_PRODUCTS, productKey, shelfOf, type CampKit, type CampProduct, type Good } from '@/lib/marketing/campaigns'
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
// typed that is on the list, however it is written, is that product — once it is known whose, where two companies have one.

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
  const pics = useMemo(() => new Map(kit.models.map(m => [m.id, m.face ? fileRoute('marketing', m.face) : m.pic])), [kit])
  const co = (id: string) => kit.subs.find(x => x.id === id)?.name ?? ''

  /** `says`: it is the first to say whose the campaign is. A name typed before may be this very product by then: it stays. */
  const flip = (p: CampProduct, says?: string) => {
    const key = productKey(p)
    if (says) onSub?.(says)
    return put(now => (!now.products.some(x => productKey(x) === key) ? { products: withOne(now.products, p) } : says ? {} : { products: now.products.filter(x => productKey(x) !== key) })).products
  }
  /** A name that is on no list: one that is on already stays on. */
  const take = (name: string) => put(now => (now.products.some(x => productKey(x) === productKey({ name }) || called(x, { name })) ? {} : { products: withOne(now.products, { name }) })).products
  /** `of`: whose, as it is known when this list is made. */
  const list = (on: readonly CampProduct[], of = sub): DropList => {
    const goods = of ? shelfOf(kit, of) : kit.subs.flatMap(x => shelfOf(kit, x.id))
    const names = new Set(goods.map(g => fold(g.name)))
    const has = (key: string) => on.some(p => productKey(p) === key)
    // What is on it and on no list — typed, or gone from it since —, then the names typed on others.
    const before = kit.typed.filter(t => (!of || t.sub === of) && !names.has(fold(t.name)) && !on.some(p => called(p, t)))
    const typed = [...on.filter(p => !p.id || !goods.some(g => g.id === p.id)), ...before.filter((t, i) => before.findIndex(x => called(x, t)) === i).map(t => ({ name: t.name }))]
    const all: (CampProduct & Partial<Good>)[] = [...typed, ...goods]
    const rows = [...all.filter(p => has(productKey(p))), ...all.filter(p => !has(productKey(p)))]
    /** Its line: *All sofas* is one of each company's, until it is known whose. */
    const lineOf = (p: CampProduct & { sub?: string }) => (!of && p.sub ? `${p.sub} ${productKey(p)}` : productKey(p))
    const many = !of && new Set(goods.map(g => g.sub)).size > 1
    const at = (ticked: readonly CampProduct[]): DropList => ({
      label: 'Products', find: true, hint: goods.length ? 'Search or type' : 'Product name', names: !goods.length, has: v => ticked.some(p => productKey(p) === v),
      add: ticked.length < CAMP_MAX_PRODUCTS ? (name, next) => next(list(take(name), of)) : undefined,
      means: name => { const p = meantBy(name, goods, typed, ticked); return p && lineOf(p) },
      // Gone on from before anybody said whose it is — by pressing a company, it may be —, it says nothing of that: it is a name, until then.
      late: of ? undefined : name => { const p = meantBy(name, goods, typed, ticked); take(p && !p.id ? p.name : name) },
      items: rows.map(p => ({
        off: ticked.length >= CAMP_MAX_PRODUCTS && !ticked.some(x => productKey(x) === productKey(p)),
        v: lineOf(p), name: p.name, pic: (p.id && pics.get(p.id)) || undefined, icon: 'sofa',
        note: [many && p.sub && co(p.sub), p.n && String(p.n), p.off && 'Off sale'].filter(Boolean).join(', ') || p.cat, words: [p.cat, p.brand, p.code, p.sub && co(p.sub), fold(p.name)].filter(Boolean).join(' '),
        // The first that says whose it is: from then on the list is that company's.
        do: next => { const says = of ? undefined : p.sub; const on = flip(p, says); next(says ? list(on, says) : at(on)) },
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
