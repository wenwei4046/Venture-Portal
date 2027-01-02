'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { sayVisit } from '@/lib/bookings/actions'
import { BY_LABEL, STATE_LABEL, canSay, isLive, isOver, seeWords, whenWords, type Booking, type BookingState } from '@/lib/bookings/model'
import { asksChange, reminderLines } from '@/lib/bookings/remind'
import { formatPhone } from '@/lib/leads/phone'
import { officeToday } from '@/lib/office-time'
import u from './ui/ui.module.css'
import s from './calendar.module.css'

/** Where a visit stands, as a chip. Its time over and nobody has said: never read as not come. */
export function StateChip({ b, now }: { b: Booking; now: number }) {
  const unsaid = isLive(b) && isOver(b, now), asks = !unsaid && asksChange(b)
  return <span className={s.state} data-s={unsaid || asks ? 'unsaid' : b.state}>{unsaid ? 'Not said yet' : asks ? 'Asks to change' : STATE_LABEL[b.state]}</span>
}

/** One visit: when, what they come to see, who booked it, its story, and what may be said of it. The Calendar's side and the Inbox's customer. */
export default function BookingCard({ b, now, canEdit, head = true, more, onChange, onSaved }: {
  b: Booking
  now: number
  canEdit: boolean
  /** With the name over it (the Calendar); the Inbox has it already. */
  head?: boolean
  /** More to press, at the end of the row. */
  more?: ReactNode
  onChange: () => void
  onSaved: (b: Booking) => void
}) {
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const say = (state: Exclude<BookingState, 'moved'>) => start(async () => {
    const r = await sayVisit(b.id, state)
    setAsking(false)
    setError(r.ok ? null : r.reason)
    if (r.ok) onSaved(r.data)
  })
  const live = isLive(b), rows: [string, string][] = [
    ['To see', seeWords(b)], ['People', b.people ? String(b.people) : ''], ['For the showroom', b.note],
    ...(head ? [['Phone', b.phone ? formatPhone(b.phone) : 'None yet'] as [string, string]] : []),
    ['Visit', b.logged ? 'Logged by the showroom' : ''],
    ['Reminders', reminderLines(b, now).join('\n')],
    ['Booked by', [BY_LABEL[b.by], b.by === 'ai' ? '' : b.byName, whenWords(b.createdAt)].filter(Boolean).join(' · ')],
  ]
  return (
    <div className={s.visit}>
      {head ? <h2 className={s.visitName}>{b.name}</h2> : null}
      <div className={s.visitWhen}><span>{whenWords(b.start)} · {b.shopName}</span><StateChip b={b} now={now} /></div>
      <dl className={s.facts}>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {b.log.length > 1 ? <ul className={s.story}>{b.log.slice(1).map((l, i) => <li key={i}><b>{whenWords(l.at)}</b> {l.what}{l.by ? ` · ${l.by}` : ''}</li>)}</ul> : null}
      {error ? <p className={s.err} role="alert">{error}</p> : null}
      {asking ? (
        <div className={u.confirm} role="alertdialog" aria-label="Cancel this visit?">
          <span className={u.confirmText}>Cancel this visit? Its place is free again.</span>
          <div className={u.confirmRow}>
            <button type="button" className={u.confirmCancel} onClick={() => setAsking(false)} disabled={busy}>Keep it</button>
            <button type="button" className={u.confirmDelete} onClick={() => say('cancelled')} disabled={busy}>Cancel visit</button>
          </div>
        </div>
      ) : (
        <div className={s.acts}>
          {canEdit && live && canSay(b, officeToday()) ? (
            <>
              <button type="button" className={`${u.positive} ${s.act}`} onClick={() => say('came')} disabled={busy}>Came</button>
              <button type="button" className={`${u.ghost} ${s.act}`} onClick={() => say('no_show')} disabled={busy}>No show</button>
            </>
          ) : null}
          {canEdit && live && b.state !== 'confirmed' && !isOver(b, now) ? <button type="button" className={`${u.ghost} ${s.act}`} onClick={() => say('confirmed')} disabled={busy}>Will come</button> : null}
          {canEdit && live && !isOver(b, now) ? <button type="button" className={`${u.ghost} ${s.act}`} onClick={onChange} disabled={busy}>Change</button> : null}
          {canEdit && live ? <button type="button" className={`${u.ghost} ${s.act}`} onClick={() => setAsking(true)} disabled={busy}>Cancel</button> : null}
          {canEdit && !live && !b.logged && !(b.state === 'cancelled' && isOver(b, now)) ? <button type="button" className={`${u.ghost} ${s.act}`} onClick={() => say('booked')} disabled={busy}>Undo</button> : null}
          {more}
        </div>
      )}
    </div>
  )
}
