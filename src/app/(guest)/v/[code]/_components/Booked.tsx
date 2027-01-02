'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/mkt/frame/icons'
import { dayOf, dayWords, hourOf, whenWords } from '@/lib/bookings/model'
import { timeLabel } from '@/lib/leads/follow-up'
import { SQUARES, byWords, dayName, daysOf, factsOf, isAsked, listOn, mayBeSaid, partiesOn, unsaid, type CalendarAnswer, type LinkBooking, type LinkCalendar } from '@/lib/showroom-log/booked'
import s from './log.module.css'

// The Calendar of a showroom's link (2027-01-02 — the owner: "一打开就是四格：今天、明天、后天、大后天，各写几组。按一格，下面出名单，照时间排"): everybody booked
// to the showroom, whoever booked them, and whether they came.

const MINUTE = 60_000
/** The days before today, whoever nobody has said anything of: shown in a day's place. */
export const BEFORE = 'before'

/**
 * The bookings, as new as the minute while they are looked at ("画面开着时每 1 分钟看一次，切回来也马上看一次，没有人看就停"): nothing is asked behind another
 * page, another app or a dark screen. What is asked is whether anything changed; only then does the list come.
 */
export function useBooked(code: string, on: boolean, { onOut, onOff }: { onOut: (why: string) => void; onOff: () => void }) {
  const [cal, setCal] = useState<LinkCalendar | null>(null)
  const [now, setNow] = useState(() => Date.now())
  /** When it was last answered, where the question after it was not; 0: nothing is missing. */
  const [lost, setLost] = useState(0)
  const seen = useRef(''), turn = useRef(0), last = useRef(0), told = useRef({ onOut, onOff })
  useEffect(() => { told.current = { onOut, onOff } })
  const read = useCallback(async () => {
    const mine = ++turn.current
    const got = await fetch(`/v/${encodeURIComponent(code)}/calendar?seen=${seen.current}`, { signal: AbortSignal.timeout(20_000) }).then(r => (r.ok ? (r.json() as Promise<CalendarAnswer>) : null)).catch(() => null)
    // Asked again meanwhile, after a save: that answer is the newer one.
    if (mine !== turn.current) return
    setNow(Date.now())
    if (!got) return setLost(last.current || 1)
    last.current = Date.now()
    setLost(0)
    if ('out' in got) return told.current.onOut(got.out)
    if ('off' in got) return told.current.onOff()
    if ('calendar' in got) { seen.current = got.calendar.key; setCal(got.calendar) }
  }, [code])
  useEffect(() => {
    if (!on) return
    const look = () => { if (document.visibilityState === 'visible') void read() }
    look()
    const t = window.setInterval(look, MINUTE)
    document.addEventListener('visibilitychange', look)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [on, read])
  return { cal, now, lost, read }
}

const CHIP = { confirmed: '会到', came: '来了 ✓', no_show: '没有来', cancelled: '取消了' } as const

export default function Booked({ cal, today, now, lost, day, onDay, busy, why, onCame, onSay }: {
  cal: LinkCalendar | null; today: string; now: number; /** When it was last answered, where the question after it was not; 0: nothing is missing. */ lost: number
  /** The day that is open, or BEFORE. */ day: string; onDay: (day: string) => void
  /** The booking something is being said of. */ busy: string; /** What was refused. */ why: string
  onCame: (b: LinkBooking) => void; onSay: (b: LinkBooking, state: 'no_show' | 'booked' | 'cancelled') => void
}) {
  const [all, setAll] = useState(false)
  const first = cal?.today ?? today, ahead = (cal?.days ?? 14) + 1, before = cal ? unsaid(cal) : []
  const days = daysOf(first, all ? ahead : SQUARES)
  // The day that was open is gone by, or nobody is left to be said anything of.
  const at = day === BEFORE && before.length ? BEFORE : day === BEFORE || day < first ? first : day
  const rows = !cal ? [] : at === BEFORE ? before : listOn(cal, at)
  return (
    <>
      <div className={s.squares} role="group" aria-label="Days">
        {(days.includes(at) || at === BEFORE ? days : [...days, at]).map(d => (
          <button key={d} type="button" aria-pressed={d === at} aria-label={`${dayWords(d)}, ${cal ? partiesOn(cal, d) : 0} booked`} onClick={() => onDay(d)}>
            <span>{dayName(d, first)}</span><b>{cal ? partiesOn(cal, d) : '–'}</b><small>{dayWords(d).slice(4)}</small>
          </button>
        ))}
      </div>
      <button type="button" className={s.further} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Fewer days' : `${ahead - 1} days`}<Icon name={all ? 'up' : 'down'} /></button>
      {before.length ? <button type="button" className={s.earlier} aria-pressed={at === BEFORE} onClick={() => onDay(at === BEFORE ? first : BEFORE)}><Icon name="clock" />{before.length} from the days before: 来了没有？</button> : null}
      {why ? <p className={s.why} role="alert">{why}</p> : null}
      {lost ? <p className={s.stale} role="status">No connection{cal ? `. This is as of ${timeLabel(hourOf(new Date(lost).toISOString()))}` : ''}</p> : null}
      {rows.length ? (
        <ul className={s.booked} aria-label={at === BEFORE ? 'From the days before' : dayWords(at)}>
          {rows.map(b => {
            const may = mayBeSaid(b, first, now), asked = isAsked(b, now), still = busy === b.id
            return (
              <li key={b.id} data-s={asked ? 'asked' : b.state} data-over={b.logged || b.state === 'cancelled' ? '' : undefined}>
                <h3><b>{at === BEFORE ? whenWords(b.start) : timeLabel(hourOf(b.start))}</b>{' '}<span>{b.name}</span></h3>
                {asked ? <i data-chip="asked">来了没有？</i> : b.state in CHIP ? <i data-chip={b.state}>{CHIP[b.state as keyof typeof CHIP]}</i> : null}
                <p className={s.see}>{b.kinds.map(k => <em key={k}>{k}</em>)}</p>
                <div className={s.about}>
                  <p>{factsOf(b)}</p>
                  {b.note ? <q>{b.note}</q> : null}
                  <small>
                    {b.logged ? `Logged by ${b.logged}` : `Booked by ${byWords(b)}`}
                    {may.cancel ? <button type="button" disabled={still} onClick={() => { if (window.confirm(`Cancel ${b.name}’s booking, ${whenWords(b.start)}?`)) onSay(b, 'cancelled') }} aria-label={`Cancel: ${b.name}`}>Cancel</button> : null}
                  </small>
                </div>
                {may.came || may.noShow || may.undo ? (
                  <div className={s.says}>
                    {may.came ? <button type="button" className={s.main} disabled={still} onClick={() => onCame(b)} aria-label={`来了: ${b.name}`}>来了</button> : null}
                    {may.noShow ? <button type="button" disabled={still} onClick={() => onSay(b, 'no_show')} aria-label={`没有来: ${b.name}`}>没有来</button> : null}
                    {may.undo ? <button type="button" disabled={still} onClick={() => onSay(b, 'booked')} aria-label={`Undo: ${b.name}`}>Undo</button> : null}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : cal ? <p className={s.none}>Nobody is booked</p> : lost ? null : <p className={s.none}>Reading…</p>}
    </>
  )
}

/** What the visit's form says of the booking it came from: whoever it is for reads it while they write. */
export const FromBooking = ({ b, today }: { b: LinkBooking; today: string }) => (
  <p className={s.from}>
    <b>From the booking · {dayOf(b.start) === today ? timeLabel(hourOf(b.start)) : whenWords(b.start)} · {b.name}</b>
    <span>{[b.kinds.join(', '), b.products, b.people ? `${b.people} ${b.people === 1 ? 'person' : 'people'}` : ''].filter(Boolean).join(' · ')}</span>
    {b.note ? <q>{b.note}</q> : null}
  </p>
)
