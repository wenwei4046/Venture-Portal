'use client'

import { useEffect, useRef, useState } from 'react'
import { kindName, type Brand } from '@/lib/marketing/stories'
import f from '../frame/frame.module.css'
import { MvWindow } from '../frame/Layer'
import s from './shop.module.css'

// A product of a brand whose list does not come by itself (note 15; Carres has no feed): its name and what kind it is — a new
// one, or one renamed.

export default function NameWindow({ brand, was, busy, onDone, onClose }: { brand: Brand; was: { name: string; kind: string } | null; busy: boolean; onDone: (name: string, kind: string) => void; onClose: () => void }) {
  const [name, setName] = useState(was?.name ?? '')
  const [kind, setKind] = useState(was?.kind ?? '')
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => { first.current?.focus() }, [])
  const ready = !!name.trim() && !!kind && !busy
  const title = was ? 'Name and kind' : 'New product'
  return (
    <MvWindow label={title} look={s.small} onClose={onClose}>
      <form className={s.form} onSubmit={e => { e.preventDefault(); if (ready) onDone(name.trim(), kind) }}>
        <h2>{title}</h2>
        <input ref={first} aria-label="Name" placeholder="Name" maxLength={120} value={name} onChange={e => setName(e.target.value)} />
        <div className={s.formKinds} role="radiogroup" aria-label="Kind">
          {brand.kinds.map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{kindName(k)}</button>)}
        </div>
        <div className={s.formFoot}>
          <button type="button" className={f.btn} onClick={onClose}>Cancel</button>
          <button type="submit" className={`${f.btn} ${f.dark}`} disabled={!ready}>{was ? 'Save' : 'Add'}</button>
        </div>
      </form>
    </MvWindow>
  )
}
