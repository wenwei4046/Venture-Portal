'use client'

import { useState } from 'react'
import { listed, nameIn, renamed, shownProduct } from '@/lib/showroom-log/products'
import type { SetupProduct } from '@/lib/showroom-log/admin'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import { FieldEditor } from './FormSetup'
import { Add, Do, Item, type Part } from './parts'
import s from './showroom.module.css'

/** What one branch sells, by its own categories: what is on in Marketing › Product, of its brand, and what is typed here. */
export default function Goods(p: Part) {
  const { shop, acts, busy, run, say } = p
  const field = shop.fields.find(x => x.key === 'products')
  const kinds = field?.options ?? []
  const [find, setFind] = useState('')
  const [to, setTo] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const into = kinds.some(k => k.v === to) ? to : kinds[0]?.v ?? ''
  const q = find.trim().toLowerCase()
  const shown = shop.products.filter(x => !q || `${x.name} ${x.label ?? ''}`.toLowerCase().includes(q))
  const save = (x: SetupProduct, more: Partial<SetupProduct>) => run(() => acts.saveLogProduct({ id: x.id, branch: shop.id, name: x.name, category: x.category, active: x.active, ...more }), () => setOpen(null))
  const groups = [...kinds, ...(shown.some(x => !kinds.some(k => k.v === x.category)) ? [{ v: null, label: 'No category' }] : [])]
  return (
    <div className={s.two}>
      {field ? <FieldEditor key={JSON.stringify(field)} {...p} field={field} only="Categories" /> : null}
      <section className={`${f.sheet} ${s.box}`} aria-label="Products">
        <header><h2>Products</h2>{shop.products.some(x => x.label) ? <a className={`${f.round} ${s.away}`} href="/marketing/product" target="_blank" rel="noreferrer" aria-label="Open Marketing › Product" title="Open Marketing › Product"><Icon name="open" /></a> : null}<label className={`${s.mark} ${s.find}`}><Icon name="find" /><input className={s.input} type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Find" aria-label="Find a product" /></label></header>
        <Add label="New product" busy={busy || !into} onAdd={(name, clear) => run(() => acts.saveLogProduct({ id: null, branch: shop.id, name: listed(into, name), category: into, active: true }), () => { clear(); say(`${name} is added`) })}>
          <select className={s.input} aria-label="Category of the new product" value={into} onChange={e => setTo(e.target.value)}>{kinds.map(k => <option key={k.v} value={k.v}>{k.label}</option>)}</select>
        </Add>
        <div className={s.goods}>
          {groups.map(k => {
            const l = shown.filter(x => (k.v === null ? !kinds.some(y => y.v === x.category) : x.category === k.v))
            return l.length ? (
              <div key={k.label}>
                <h3 data-off={'off' in k && k.off ? '' : undefined}>{k.label}</h3>
                <ul className={s.rows}>
                  {l.map(x => {
                    // Marketing's own: named, and on or off, there.
                    if (x.label) return (
                      <li key={x.id} data-off={x.active ? undefined : ''}>
                        <span className={`${s.name} ${s.said}`}><b>{x.label}</b></span>
                        <Do icon={x.active ? 'eye' : 'eyeoff'} label={`${x.active ? 'Hide' : 'Show'} ${x.label}`} disabled={busy} onClick={() => run(() => acts.showLogGood(shop.id, x.id, !x.active))} />
                      </li>
                    )
                    const { name, line } = shownProduct(x.name)
                    return (
                      <Item key={x.id} name={name} small={l.some(y => y !== x && nameIn(shop.products, y.name) === name) ? line || undefined : undefined} off={!x.active} open={open === x.id} busy={busy} warn={`Delete ${name}? Visits that name it keep it.`} onOpen={on => setOpen(on ? x.id : null)}
                        onSave={n => save(x, { name: renamed(x.name, n) })} onHide={() => save(x, { active: !x.active })} onDrop={() => run(() => acts.dropLogProduct(shop.id, x.id), () => { setOpen(null); say(`${name} is deleted`) })}>
                        <select className={s.input} aria-label={`Category of ${name}`} value={k.v ?? ''} disabled={busy} onChange={e => save(x, { category: e.target.value, name: listed(e.target.value, name, line) })}>{k.v === null ? <option value="" disabled>Choose</option> : null}{kinds.map(y => <option key={y.v} value={y.v}>{y.label}</option>)}</select>
                      </Item>
                    )
                  })}
                </ul>
              </div>
            ) : null
          })}
          {shown.length ? null : <p className={f.none}>No product by that</p>}
        </div>
      </section>
    </div>
  )
}
