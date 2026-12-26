'use client'

import type { MouseEvent } from 'react'
import { BRANDS, productHref, type BrandId } from '@/lib/marketing/stories'
import CoMark from '../frame/CoMark'
import s from './shop.module.css'

// Whose products (note 15): 2990 or Carres, each with one of its own. The menu asks again each time.

export default function Brands({ counts, onOpen }: { counts: Readonly<Record<BrandId, number>>; onOpen: (b: BrandId) => void }) {
  const press = (e: MouseEvent, b: BrandId) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); onOpen(b) }
  return (
    <section className={s.brands} aria-label="Brand">
      {BRANDS.map(b => (
        <a key={b.id} href={productHref(b.id)} className={s.brand} aria-label={`${b.name}, ${counts[b.id]} products`} onClick={e => press(e, b.id)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- one still picture of the brand's own */}
          <span className={s.brandPic}><img src={b.pic} alt="" draggable={false} /></span>
          <span className={s.brandFoot}><CoMark co={{ code: b.code, name: b.name }} className={s.logo} /><span>{`${counts[b.id]} products`}</span></span>
        </a>
      ))}
    </section>
  )
}
