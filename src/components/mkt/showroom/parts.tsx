'use client'

import { useState } from 'react'
import type * as actions from '@/lib/showroom-log/admin-actions'
import type { SetupDone } from '@/lib/showroom-log/admin-actions'
import type { SetupShop } from '@/lib/showroom-log/admin'
import { Icon, type IconName } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './showroom.module.css'

// What the parts of Showroom Link's set-up share.

/** The writes, handed in so that a trial can hand in its own. */
export type Acts = typeof actions
export type Run = <T>(ask: () => Promise<SetupDone<T>>, then?: (got: T) => void) => void
/** What each part is given: the showroom, and how it writes and says. */
export interface Part { shop: SetupShop; acts: Acts; busy: boolean; run: Run; say: (t: string) => void; /** Something typed is not saved yet; asked before it is left. */ keep: { set: (on: boolean) => void; leave: () => boolean } }

/** A deed whose sign says it; its name is what a pointer resting on it, or a reader, is told. */
export const Do = ({ icon, label, dark, type = 'button', ...rest }: { icon: IconName; label: string; dark?: boolean; type?: 'button' | 'submit'; disabled?: boolean; 'aria-pressed'?: boolean; onClick?: () => void }) =>
  <button type={type} className={dark ? `${f.btn} ${f.dark} ${f.plus}` : f.round} aria-label={label} title={label} {...rest}><Icon name={icon} /></button>

export const Switch = ({ on, busy, label, words, onFlip }: { on: boolean; busy: boolean; label: string; /** Drawn beside it. */ words?: string; onFlip: () => void }) =>
  <button type="button" role="switch" aria-checked={on} aria-label={label} title={words ? undefined : label} className={s.switch} disabled={busy} onClick={onFlip}>{words ? <span>{words}</span> : null}<i /></button>

export function Add({ label, busy, onAdd, children }: { label: string; busy: boolean; onAdd: (name: string, clear: () => void) => void; children?: React.ReactNode }) {
  const [name, setName] = useState('')
  return (
    <form className={s.add} onSubmit={e => { e.preventDefault(); if (name.trim() && !busy) onAdd(name.trim(), () => setName('')) }}>
      <input className={s.input} value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder={label} aria-label={label} />
      {children}
      <Do type="submit" dark icon="plus" label="Add" disabled={busy || !name.trim()} />
    </form>
  )
}
/** One of a list: pressed, it opens where it stands, to be renamed, hidden or deleted. `warn`: what is asked before it is deleted. */
export function Item({ name, small, off, open, busy, onOpen, onSave, onHide, onDrop, warn, fixed, children }: { name: string; small?: string; off: boolean; open: boolean; busy: boolean; onOpen: (on: boolean) => void; onSave: (name: string) => void; onHide: () => void; onDrop: () => void; warn: string; /** Its name stays. */ fixed?: boolean; /** What else of it can be changed. */ children?: React.ReactNode }) {
  const [now, setNow] = useState(name)
  if (!open) return (
    <li data-off={off ? '' : undefined}>
      <button type="button" className={s.name} aria-expanded={false} aria-label={off ? `${name}, hidden` : undefined} onClick={() => { setNow(name); onOpen(true) }}><b>{name}</b>{small ? <small>{small}</small> : null}</button>
      <i aria-hidden="true" className={s.pen}><Icon name={off ? 'eyeoff' : 'pencil'} /></i>
    </li>
  )
  const same = !now.trim() || now.trim() === name
  return (
    <li className={s.opened}>
      <form aria-label={name} onSubmit={e => { e.preventDefault(); if (!same && !busy) onSave(now.trim()) }}>
        <input className={s.input} aria-label="Name" value={now} maxLength={80} disabled={fixed} autoFocus={!fixed} onChange={e => setNow(e.target.value)} />
        {children}
        <div className={s.does}>
          {fixed ? null : <Do type="submit" dark icon="check" label="Save" disabled={busy || same} />}
          <Do icon={off ? 'eyeoff' : 'eye'} label={off ? 'Show' : 'Hide'} disabled={busy} onClick={onHide} />
          <Do icon="trash" label="Delete" disabled={busy} onClick={() => { if (window.confirm(warn)) onDrop() }} />
          <Do icon="x" label="Close" onClick={() => onOpen(false)} />
        </div>
      </form>
    </li>
  )
}
