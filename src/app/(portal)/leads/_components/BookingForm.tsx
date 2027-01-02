'use client'

import { useEffect, useState, useTransition } from 'react'
import { bookVisit, changeVisit, readShowrooms } from '@/lib/bookings/actions'
import { KINDS, addDays, blankDraft, dayOf, dayWords, draftOf, draftProblem, hourOf, placesOn, roomFor, roomsFor, weekOf, type Booking, type BookingDraft, type Kind, type Showroom } from '@/lib/bookings/model'
import { timeLabel } from '@/lib/leads/follow-up'
import { formatPhone } from '@/lib/leads/phone'
import type { LeadContact } from '@/lib/leads/types'
import { officeToday } from '@/lib/office-time'
import Modal from './ui/Modal'
import u from './ui/ui.module.css'
import s from './calendar.module.css'

/** Whose visit it is, where the window is opened from a chat or a lead. */
export type Visitor = Pick<LeadContact, 'id' | 'brandId' | 'outletId' | 'name' | 'phone' | 'interest'>
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** Where the visit being changed stands at a showroom: it takes nothing from itself. */
const ownOf = (b: Booking | null, shop: string) => (b && b.shop === shop ? `${dayOf(b.start)}T${hourOf(b.start)}` : undefined)

/**
 * A visit booked or changed (2027-01-02): the day, the time with what is left of it, what they come to see, who, and a line for the showroom.
 * The one window of the Calendar, the Inbox and Leads. What is free is read as it opens, and again when the database says no: the
 * last word on a full hour is the database's.
 */
export default function BookingForm({ visitor, booking = null, at, onClose, onSaved }: {
  /** Null: somebody with no chat, who rang or walked in. */
  visitor: Visitor | null
  /** The visit to change; none: a new one. */
  booking?: Booking | null
  /** Where it opens: the hour that was pressed on the calendar. */
  at?: { shop: string; day: string; time: string }
  onClose: () => void
  onSaved: (b: Booking, shop: Showroom) => void
}) {
  const [id] = useState(() => booking?.id ?? crypto.randomUUID())
  const [shops, setShops] = useState<Showroom[] | null>(null)
  const [d, setD] = useState<BookingDraft>(() => (booking ? draftOf(booking) : { ...blankDraft(at?.shop ?? '', visitor?.name ?? ''), day: at?.day ?? '', time: at?.time ?? '', products: visitor?.interest ?? '' }))
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const [now, setNow] = useState(() => Date.now())
  const brandId = visitor?.brandId ?? booking?.brandId ?? null
  const read = () => readShowrooms().then(r => {
    if (!r.ok) { setError(r.reason); return }
    const at = Date.now()
    setShops(r.data)
    setNow(at)
    setD(x => {
      const shop = x.shop || roomFor(r.data, brandId, visitor?.outletId), room = r.data.find(s => s.id === shop)
      // An hour that filled up meanwhile is chosen no more.
      const open = !!room && placesOn(room, x.day, at, ownOf(booking, shop)).some(t => t.time === x.time && t.left > 0)
      return { ...x, shop, time: x.day && open ? x.time : '' }
    })
  })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  useEffect(() => { void read() }, [])

  const set = <K extends keyof BookingDraft>(k: K, v: BookingDraft[K]) => { setError(null); setD(x => ({ ...x, [k]: v })) }
  const rooms = roomsFor(shops ?? [], brandId), shop = (shops ?? []).find(x => x.id === d.shop) ?? null
  const ownAt = ownOf(booking, d.shop)
  const today = officeToday(), last = shop ? addDays(today, shop.days) : today
  const free = (day: string) => (shop ? placesOn(shop, day, now, ownAt).filter(t => !t.past || ownAt === `${day}T${t.time}`) : [])
  const weeks: string[][] = []
  for (let w = weekOf(today); w[0] <= last; w = weekOf(addDays(w[0], 7))) weeks.push(w)
  const times = d.day ? free(d.day) : []
  const pick = (k: Kind) => set('kinds', d.kinds.includes(k) ? d.kinds.filter(x => x !== k) : KINDS.filter(x => x === k || d.kinds.includes(x)))
  const save = () => {
    const problem = draftProblem(d)
    if (problem || !shop) { setError(problem ?? 'Choose a showroom.'); return }
    start(async () => {
      const r = booking ? await changeVisit(id, d) : await bookVisit(id, d, visitor?.id ?? null)
      if (r.ok) { onSaved(r.data, shop); return }
      await read()
      setError(r.reason)
    })
  }

  return (
    <Modal open onClose={() => (busy ? undefined : onClose())} title={booking ? 'Change the visit' : 'Book a visit'} width={780}
      foot={<div className={s.formFoot}>
        {error ? <span className={s.err} role="alert">{error}</span> : d.day && d.time ? <span className={s.formWhen}>{dayWords(d.day)}, {timeLabel(d.time)}</span> : null}
        <span className={s.gap} />
        <button type="button" className={u.ghost} onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className={u.primary} onClick={save} disabled={busy || !shop}>{busy ? 'Saving…' : booking ? 'Save' : 'Book'}</button>
      </div>}>
      {!shops ? <div className={s.quiet}>{error ? null : 'Reading what is free…'}</div> : !rooms.length && !booking ? <div className={s.quiet}>{brandId ? 'This brand’s showroom takes no bookings yet.' : 'No showroom takes bookings yet.'} It is switched on in Calendar › Hours & places.</div> : (
        <fieldset className={s.form} disabled={busy}>
          <div className={s.formCol}>
            <label className={s.label}>Showroom
              <select className={u.input} value={d.shop} onChange={e => setD(x => ({ ...x, shop: e.target.value, time: '' }))} disabled={rooms.length < 2}>
                {(shop && !rooms.includes(shop) ? [shop, ...rooms] : rooms).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <div className={s.label} role="group" aria-label="Day">Day
              <div className={s.pickDays}>
                {WEEK.map(w => <span key={w} className={s.pickHead}>{w}</span>)}
                {weeks.flat().map(day => {
                  const open = day >= today && day <= last ? free(day) : [], full = open.length > 0 && open.every(t => !t.left)
                  const word = day === today ? 'Today' : full ? 'Full' : day.endsWith('-01') ? dayWords(day).slice(-3) : ''
                  return (
                    <button key={day} type="button" className={s.pickDay} aria-pressed={d.day === day} disabled={!open.length || full} title={dayWords(day)}
                      onClick={() => setD(x => ({ ...x, day, time: open.some(t => t.time === x.time && t.left) ? x.time : '' }))}>
                      {Number(day.slice(8))}{word ? <small>{word}</small> : null}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className={s.label} role="group" aria-label="Time">Time
              {d.day ? (
                <div className={s.pickTimes}>
                  {times.map(t => (
                    <button key={t.time} type="button" className={s.pickTime} aria-pressed={d.time === t.time} disabled={!t.left} onClick={() => set('time', t.time)}>
                      {timeLabel(t.time)}<small>{t.left ? `${t.left} left` : 'Full'}</small>
                    </button>
                  ))}
                </div>
              ) : <span className={s.quiet}>Pick a day first.</span>}
            </div>
          </div>
          <div className={s.formCol}>
            <div className={s.label} role="group" aria-label="To see">To see
              <div className={u.chips}>{KINDS.map(k => <button key={k} type="button" className={u.chip} aria-pressed={d.kinds.includes(k)} onClick={() => pick(k)}>{k}</button>)}</div>
            </div>
            <label className={s.label}>Which ones
              <input className={u.input} value={d.products} maxLength={300} onChange={e => set('products', e.target.value)} placeholder="Sellat L-shape, queen mattress" />
            </label>
            <div className={s.pair}>
              <label className={s.label}>Name<input className={u.input} value={d.name} maxLength={80} onChange={e => set('name', e.target.value)} /></label>
              <label className={s.label}>People<input className={u.input} value={d.people} maxLength={2} inputMode="numeric" onChange={e => set('people', e.target.value.replace(/\D/g, ''))} /></label>
            </div>
            {visitor || booking?.contactId
              ? <div className={s.label}>Phone<span className={s.formSaid}>{visitor?.phone || booking?.phone ? formatPhone(visitor?.phone ?? booking!.phone) : 'None yet'}</span></div>
              : <label className={s.label}>Phone<input className={u.input} type="tel" value={d.phone} maxLength={24} onChange={e => set('phone', e.target.value)} /></label>}
            <label className={s.label}>For the showroom
              <textarea className={u.textarea} rows={2} value={d.note} maxLength={200} onChange={e => set('note', e.target.value)} placeholder="A cat at home, worried about scratches" />
            </label>
          </div>
        </fieldset>
      )}
    </Modal>
  )
}
