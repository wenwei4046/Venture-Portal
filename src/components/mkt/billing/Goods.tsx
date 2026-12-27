'use client'

import { useState } from 'react'
import Link from 'next/link'
import { inside, rm, type BookGood } from '@/lib/marketing/bill-book'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Sign } from './parts'
import b from './billing.module.css'

/** The product list, as Builder has it saved: a press puts one on the company's bill at its list price — a double one too, or a key held down, once.
 * `close`: it stands over the page. */
export default function Goods({ goods, add, close }: { goods: readonly BookGood[]; add: (good: BookGood) => void; close?: () => void }) {
  const [q, setQ] = useState('')
  const typed = q.trim().toLowerCase()
  const shown = goods.filter(g => !typed || `${g.name} ${inside(g.items)}`.toLowerCase().includes(typed))
  return (
    <>
      <header className={b.sideHead}>
        <h2>Product list</h2>
        <Link href="/marketing/products" prefetch={false} className={f.round} title="Open in Builder" aria-label="Open in Builder"><Icon name="blocks" /></Link>
        {close ? <button type="button" className={f.round} title="Close" aria-label="Close" onClick={close}><Icon name="x" /></button> : null}
      </header>
      {goods.length > 7 ? (
        <label className={`${f.search} ${b.find}`}><Icon name="find" /><input type="search" placeholder="Search" aria-label="Search products" value={q} onChange={e => setQ(e.target.value)} /></label>
      ) : null}
      {goods.length ? (
        <div className={b.shelf}>
          {shown.map(g => (
            <button
              key={g.id} type="button" className={b.good} title={`Add ${g.name}\n${inside(g.items)}`} aria-label={`Add ${g.name}`}
              onClick={e => { if (e.detail < 2) add(g) }} onKeyDown={e => { if (e.repeat && e.key === 'Enter') e.preventDefault() }}
            >
              <Sign items={g.items} />
              <span className={b.what}><b>{g.name}</b><small>{inside(g.items)}</small></span>
              <span className={b.cost}><b>{g.price === null ? 'No price' : rm(g.price)}</b>{g.kind === 'recurring' ? <small>per month</small> : null}</span>
              <i className={b.add} aria-hidden="true"><Icon name="plus" /></i>
            </button>
          ))}
          {shown.length ? null : <p className={f.none}>No results</p>}
        </div>
      ) : (
        <div className={b.noGoods}><span>No products yet</span><Link href="/marketing/products" prefetch={false} className={`${f.btn} ${f.dark}`}>Builder</Link></div>
      )}
    </>
  )
}
