'use client'

import { useRef, useState } from 'react'
import { KINDS, dayWords } from '@/lib/bookings/model'
import { timeLabel } from '@/lib/leads/follow-up'
import { logBook } from '@/lib/showroom-log/actions'
import { addProblem, blankAdding, dayName, daysOf, timesOn, type Adding, type LinkBooking, type LinkCalendar } from '@/lib/showroom-log/booked'
import { Choice, Field, Head, notSaved } from './Fields'
import s from './log.module.css'

/**
 * A booking the showroom adds itself (2027-01-02 — the owner: "let them add"; what they come to see first: "espaicly come to see what category"):
 * somebody who rang, or who stands there and comes again. An hour that is full cannot be pressed, and the last word on it is the database's.
 */
export default function AddBooking({ code, cal, now, day, onMoved, onBack, onOut, onFull, onSaved }: {
  code: string; cal: LinkCalendar; now: number; /** The day that was open. */ day: string; onMoved: (m: boolean) => void; onBack: () => void; onOut: (why: string) => void
  /** It was refused: what is free is read again. */ onFull: () => void; onSaved: (b: LinkBooking) => void
}) {
  const [id] = useState(() => crypto.randomUUID())
  const days = daysOf(cal.today, cal.ahead + 1).map(d => ({ d, left: timesOn(cal, d, now).some(t => t.left > 0), open: timesOn(cal, d, now).length > 0 }))
  const [a, setA] = useState<Adding>(() => blankAdding(days.some(x => x.d === day && x.left) ? day : ''))
  const [bad, setBad] = useState<{ at: keyof Adding | null; why: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLFormElement>(null)
  const set = (p: Partial<Adding>) => { setA(x => ({ ...x, ...p })); setBad(null); onMoved(true) }
  const say = (at: keyof Adding) => (bad?.at === at ? bad.why : undefined)
  const times = a.day ? timesOn(cal, a.day, now) : []
  // Somebody else took the last place meanwhile.
  const time = times.some(t => t.time === a.time && t.left) ? a.time : ''
  const save = async () => {
    if (busy) return
    const no = addProblem({ ...a, time })
    if (no) { setBad(no); box.current?.querySelector(`[data-at="${no.at}"]`)?.scrollIntoView({ block: 'center' }); return }
    setBusy(true)
    try {
      const r = await logBook(code, id, a)
      if (r.ok) return onSaved(r.booking)
      if (r.out) return onOut(r.reason)
      setBad({ at: null, why: r.reason })
      onFull()
    } catch (e) { setBad({ at: null, why: notSaved(e, 'No connection. Nothing is lost: press Book again.') }) } finally { setBusy(false) }
  }
  const pressed = (k: (typeof KINDS)[number]) => set({ kinds: KINDS.filter(x => (x === k ? !a.kinds.includes(k) : a.kinds.includes(x))) })
  return (
    <form ref={box} className={s.form} onSubmit={e => { e.preventDefault(); void save() }}>
      <Head name="Add booking" onBack={onBack} />
      <div className={s.cards}>
        <section className={s.card}>
          <div className={`${s.field} ${s.whys}`} data-wide="" role="group" aria-label="要看什么" data-at="kinds" data-bad={say('kinds') ? '' : undefined}>
            <span data-must="">要看什么</span>
            <div className={s.chips}>{KINDS.map(k => <button key={k} type="button" aria-pressed={a.kinds.includes(k)} onClick={() => pressed(k)}>{k}</button>)}</div>
            {say('kinds') ? <em role="alert">{say('kinds')}</em> : null}
          </div>
          <Choice name="Day" at="day" why={say('day')} must wide now={a.day} onPick={d => set({ day: d, time: '' })}
            rows={days.filter(x => x.left || x.d === a.day).map(({ d }) => [d, d === cal.today || dayName(d, cal.today) === 'Tomorrow' ? `${dayName(d, cal.today)}, ${dayWords(d).slice(4)}` : dayWords(d)] as const)} />
          <div className={`${s.field} ${s.hours}`} data-wide="" role="group" aria-label="Time" data-at="time" data-bad={say('time') ? '' : undefined}>
            <span data-must="">Time</span>
            {a.day ? <div className={s.times}>{times.map(t => <button key={t.time} type="button" aria-pressed={time === t.time} disabled={!t.left} onClick={() => set({ time: t.time })}>{timeLabel(t.time).replace(':00', '')}<small>{t.left ? `${t.left} left` : 'Full'}</small></button>)}</div> : <p className={s.quiet}>Pick a day first</p>}
            {say('time') ? <em role="alert">{say('time')}</em> : null}
          </div>
          <Field name="Name" at="name" why={say('name')} must><input className={s.input} aria-required autoComplete="off" value={a.name} maxLength={80} onChange={e => set({ name: e.target.value })} /></Field>
          <Field name="People" at="people" why={say('people')}><input className={s.input} inputMode="numeric" autoComplete="off" value={a.people} maxLength={2} onChange={e => set({ people: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field name="Phone" at="phone" why={say('phone')} wide><input className={s.input} type="tel" inputMode="tel" autoComplete="off" value={a.phone} maxLength={24} placeholder="If they give one" onChange={e => set({ phone: e.target.value })} /></Field>
          <Field name="顾客担心什么" at="note" wide><textarea className={s.input} rows={2} value={a.note} maxLength={200} onChange={e => set({ note: e.target.value })} /></Field>
        </section>
      </div>
      <footer className={s.foot}>
        {bad && !bad.at ? <p className={s.why} role="alert">{bad.why}</p> : null}
        <button type="submit" className={s.main} disabled={busy}>{busy ? 'Booking…' : 'Book'}</button>
      </footer>
    </form>
  )
}
