'use client'

import { useState, useTransition } from 'react'
import { LeadIcon } from '@/components/layout/lead-icons'
import { flash } from '@/components/hrv/toast'
import { saveShowroom } from '@/lib/bookings/actions'
import type { Showroom } from '@/lib/bookings/model'
import { DAY_NAMES, type WeekDay } from '@/lib/leads/info'
import { dayRange, holidayMode } from '@/lib/leads/pages'
import { HolidayForm, TimeSelect } from './HoursParts'
import Modal from './ui/Modal'
import { Toggle } from './ui/bits'
import h from './hours.module.css'
import u from './ui/ui.module.css'
import s from './calendar.module.css'

/** A showroom's own calendar: whether it takes bookings, its week, the holidays, how long a slot is, how many fit in one and how far ahead. */
export default function ShowroomHours({ shop, today, onClose, onSaved }: { shop: Showroom; today: string; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState({ taking: shop.taking, week: shop.week, specials: shop.specials, minutes: shop.minutes, places: String(shop.places), days: String(shop.days), address: shop.address, mapUrl: shop.mapUrl })
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const set = (o: Partial<typeof d>) => { setError(null); setD(x => ({ ...x, ...o })) }
  const day = (i: number, o: Partial<WeekDay>) => set({ week: d.week.map((w, j) => (j === i ? { ...w, ...o } : w)) })
  const save = () => start(async () => {
    const r = await saveShowroom(shop.id, { ...d, places: Number(d.places), days: Number(d.days) })
    if (!r.ok) { setError(r.reason); return }
    flash(`${shop.name} saved`)
    onSaved()
  })
  return (
    <Modal open onClose={() => (busy ? undefined : onClose())} title={shop.name} width={720}
      foot={<div className={s.formFoot}>
        {error ? <span className={s.err} role="alert">{error}</span> : null}<span className={s.gap} />
        <button type="button" className={u.ghost} onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className={u.primary} onClick={save} disabled={busy || adding}>{busy ? 'Saving…' : 'Save'}</button>
      </div>}>
      <div className={s.hours}>
        <div className={s.hoursOn}><Toggle on={d.taking} onChange={taking => set({ taking })} label="Takes bookings" disabled={busy} /><b>Takes bookings</b><span className={s.quiet}>{d.taking ? 'On' : 'Off: nobody can book a visit here.'}</span></div>
        <div className={s.hoursRow}>
          <label className={s.label}>One slot
            <select className={u.input} value={d.minutes} onChange={e => set({ minutes: Number(e.target.value) })}>{[30, 60, 90, 120].map(m => <option key={m} value={m}>{m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`}</option>)}</select>
          </label>
          <label className={s.label}>Parties in a slot<input className={u.input} inputMode="numeric" maxLength={2} value={d.places} onChange={e => set({ places: e.target.value.replace(/\D/g, '') })} /></label>
          <label className={s.label}>Days ahead<input className={u.input} inputMode="numeric" maxLength={2} value={d.days} onChange={e => set({ days: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <div className={s.hoursWeek}>
          {d.week.map((w, i) => (
            <div key={w.day} className={s.hoursDay}>
              <Toggle on={w.on} onChange={on => day(i, { on })} label={`${DAY_NAMES[i]} open`} disabled={busy} /><span>{DAY_NAMES[i]}</span>
              {w.on ? <span className={h.times}><TimeSelect value={w.from} onChange={from => day(i, { from })} label={`${DAY_NAMES[i]} opens`} /><span className={h.to}>to</span><TimeSelect value={w.to} onChange={to => day(i, { to })} label={`${DAY_NAMES[i]} closes`} /></span> : <span className={h.closed}>Closed</span>}
            </div>
          ))}
          <button type="button" className={h.copy} onClick={() => set({ week: d.week.map(w => (w.on ? { ...w, from: d.week[0].from, to: d.week[0].to } : w)) })}>Copy Monday’s hours to all open days</button>
        </div>
        <div className={s.hoursOff}>
          <div className={s.hoursHead}><b>Public holidays</b>{adding ? null : <button type="button" className={h.add} onClick={() => setAdding(true)}><LeadIcon name="plus" size={14} />Add holiday</button>}</div>
          {adding ? <HolidayForm today={today} busy={busy} onCancel={() => setAdding(false)} onAdd={x => { set({ specials: [...d.specials, { ...x, id: crypto.randomUUID() }] }); setAdding(false) }} /> : null}
          {d.specials.filter(x => x.to >= today).sort((a, b) => a.from.localeCompare(b.from)).map(x => (
            <div key={x.id} className={s.hoursSpecial}>
              <span>{x.name || 'Holiday'}</span><span className={h.date}>{dayRange(x.from, x.to, Number(today.slice(0, 4)))}</span><span className={h.mode} data-closed={x.mode === 'closed' || undefined}>{holidayMode(x)}</span>
              <button type="button" className={u.trashBtn} aria-label={`Remove ${x.name}`} onClick={() => set({ specials: d.specials.filter(y => y.id !== x.id) })}><LeadIcon name="trash-2" size={15} /></button>
            </div>
          ))}
        </div>
        <div className={s.hoursWhere}>
          <label className={s.label}>Address, for the customer<input className={u.input} value={d.address} maxLength={300} onChange={e => set({ address: e.target.value })} /></label>
          <label className={s.label}>Google Maps link<input className={u.input} value={d.mapUrl} maxLength={300} placeholder="https://maps.app.goo.gl/…" onChange={e => set({ mapUrl: e.target.value })} /></label>
        </div>
      </div>
    </Modal>
  )
}
