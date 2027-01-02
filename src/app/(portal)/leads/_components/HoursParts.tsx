'use client'

import { useState } from 'react'
import { HALF_HOURS, type SpecialDate } from '@/lib/leads/info'
import s from './hours.module.css'

/** What Working hours and a showroom's calendar are both set with: a time on the half hour, and a holiday. */
export function TimeSelect({ value, onChange, disabled, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  return (
    <select className={s.time} value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-label={label}>
      {HALF_HOURS.map(h => <option key={h.v} value={h.v}>{h.v === '00:00' && label.endsWith('closes') ? 'Midnight' : h.l}</option>)}
    </select>
  )
}

export function HolidayForm({ today, busy, onAdd, onCancel }: { today: string; busy: boolean; onAdd: (h: SpecialDate) => void; onCancel: () => void }) {
  const [h, setH] = useState<SpecialDate>({ id: '', name: '', from: today, to: today, mode: 'closed', open: '10:00', close: '18:00' })
  return (
    <div className={s.form}>
      <label className={`${s.field} ${s.grow}`}>Name<input value={h.name} onChange={e => setH({ ...h, name: e.target.value })} maxLength={80} placeholder="Deepavali" autoFocus /></label>
      <label className={s.field}>From<input type="date" value={h.from} onChange={e => setH({ ...h, from: e.target.value, to: e.target.value > h.to ? e.target.value : h.to })} /></label>
      <label className={s.field}>To<input type="date" value={h.to} min={h.from} onChange={e => setH({ ...h, to: e.target.value })} /></label>
      <label className={s.field}>Hours
        <select value={h.mode} onChange={e => setH({ ...h, mode: e.target.value as SpecialDate['mode'] })}>
          <option value="closed">Closed all day</option>
          <option value="custom">Shorter hours</option>
        </select>
      </label>
      {h.mode === 'custom' ? (
        <>
          <label className={s.field}>Opens<select value={h.open} onChange={e => setH({ ...h, open: e.target.value })}>{HALF_HOURS.map(x => <option key={x.v} value={x.v}>{x.l}</option>)}</select></label>
          <label className={s.field}>Closes<select value={h.close} onChange={e => setH({ ...h, close: e.target.value })}>{HALF_HOURS.map(x => <option key={x.v} value={x.v}>{x.v === '00:00' ? 'Midnight' : x.l}</option>)}</select></label>
        </>
      ) : null}
      <div className={s.formBtns}>
        <button type="button" className={s.cancel} onClick={onCancel}>Cancel</button>
        <button type="button" className={s.ok} disabled={busy || !h.name.trim() || !h.from || !h.to} onClick={() => onAdd({ ...h, name: h.name.trim() })}>Add</button>
      </div>
    </div>
  )
}
