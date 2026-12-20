'use client'

import { useEffect, useRef, useState } from 'react'
import type { MktSub } from '@/lib/marketing/board'
import s from './calendar.module.css'

// The Calendar's subsidiaries (2026-12-20): one dropdown, any number ticked, none = all of them.

export default function SubsMenu({ subs, picked, onPick }: { subs: MktSub[]; picked: string[]; onPick: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      btn.current?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const on = subs.filter(x => picked.includes(x.id))
  const label = !on.length ? 'All subsidiaries' : on.length === 1 ? on[0].name : `${on.length} subsidiaries`
  return (
    <div className={s.subs} ref={box}>
      <button ref={btn} type="button" className={`${s.subsBtn}${on.length ? ` ${s.subsBtnOn}` : ''}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {on.length === 1 ? <span className={s.subsDot} style={{ background: on[0].dot }} aria-hidden="true" /> : null}
        <span>{label}</span>
        <span className={s.subsCaret} aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className={s.subsMenu} role="group" aria-label="Subsidiaries">
          <label className={s.subsRow}>
            <input type="checkbox" checked={!on.length} onChange={() => onPick([])} />
            <span>All subsidiaries</span>
          </label>
          {subs.map(x => (
            <label key={x.id} className={s.subsRow}>
              <input type="checkbox" checked={picked.includes(x.id)}
                onChange={() => onPick(picked.includes(x.id) ? picked.filter(i => i !== x.id) : [...picked, x.id])} />
              <span className={s.subsDot} style={{ background: x.dot }} aria-hidden="true" />
              <span>{x.name}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  )
}
