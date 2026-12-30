'use client'

import { useEffect, useRef } from 'react'
import { kindName, type Brand, type ProductRow, type Warranties } from '@/lib/marketing/stories'
import type { Tell } from '../campaign/useTell'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import { WARRANTY_BOOK } from './books'
import s from './shop.module.css'
import { useKept } from './useKept'

// What each kind of a brand's products is covered for (31 Dec 2026): written here once, and said by every product of the kind whose own
// Warranty says nothing. Kept as it is typed, as everything on this page.

export default function WarrantyWindow({ brand, warranty, rows, at, can, say, onSaved, onClose }: {
  brand: Brand
  warranty: Warranties
  rows: readonly ProductRow[]
  /** The kind it was opened from: written first. */
  at: string
  can: boolean
  say: Tell
  onSaved: (w: Warranties) => void
  onClose: () => void
}) {
  const { doc, now, dirty, put, flush } = useKept(WARRANTY_BOOK[brand.id], warranty, say, onSaved)
  const box = useRef<HTMLDivElement>(null)
  const from = useRef(at)
  useEffect(() => { if (from.current) box.current?.querySelector<HTMLTextAreaElement>(`[data-kind="${from.current}"] textarea`)?.focus() }, [])
  const kinds = [...new Set([...brand.kinds, ...rows.map(r => r.kind), ...Object.keys(now)])]
  return (
    <MvWindow label="Default warranty" look={s.cover} onClose={onClose}>
      <div className={s.winHead}>
        <h2><span>Default warranty</span></h2>
        {can ? <button type="button" className={`${f.btn} ${s.coverSave}`} disabled={!dirty} title={!dirty && doc.by ? `Last saved by ${doc.by}` : undefined} onClick={() => void flush()}>{dirty ? 'Save' : <><Icon name="check" />Saved</>}</button> : null}
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div ref={box} className={s.covers}>
        {kinds.map(k => (
          <label key={k} data-kind={k}>
            <span>{kindName(k)}<small>{rows.filter(r => r.kind === k).length}</small></span>
            <textarea aria-label={kindName(k)} rows={2} maxLength={5000} readOnly={!can} placeholder={can ? undefined : '–'} value={now[k] ?? ''} onChange={e => put(() => ({ [k]: e.target.value }), true)} />
          </label>
        ))}
      </div>
    </MvWindow>
  )
}
