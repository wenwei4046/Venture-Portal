'use client'

import { useState, type KeyboardEvent } from 'react'
import { addDays, addMonths, daysBetween, MONTH_NAMES, shortDay, weekdayOf } from '@/lib/marketing/board'
import { CAMP_MAX_SPAN, campDays, campLength, daysWords } from '@/lib/marketing/campaigns'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Marks } from '../talk'
import s from './campaign.module.css'

// The days a campaign runs (note 10; the prototype's `pickDay`): one press is the first day, the next one the last, in
// whatever order; until then the days it had stand. A dot says a holiday. The arrows walk the days and turn the month.

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export default function Period({ from, until, today, holidays, can, start = '', onHalf, onPick }: {
  /** '' while it has none. */
  from: string
  until: string
  today: string
  holidays: ReadonlyMap<string, string>
  can: boolean
  /** A first day picked already, the last still to come. */
  start?: string
  /** Between the first press and the last. */
  onHalf?: (on: boolean) => void
  onPick: (from: string, until: string) => void
}) {
  const [half, setHalf] = useState(start)
  const [over, setOver] = useState(start)
  const [turned, setTurned] = useState('')
  const [stop, setStop] = useState('')
  const month = turned || `${(start || from || today).slice(0, 7)}-01`
  const [a, b] = !half ? [from, until] : half <= over ? [half, over] : [over, half]
  const next = addMonths(month, 1)
  const days: string[] = []
  if (month.length === 10) for (let d = month; d < next; d = addDays(d, 1)) days.push(d)
  // Tab goes in at one day: where the arrows stood, else the first of its days, today, the first.
  const enter = [stop, a, today].find(d => d && days.includes(d)) ?? days[0]

  const pick = (d: string) => {
    setTurned(month)
    setStop(d)
    if (!half) {
      setHalf(d)
      setOver(d)
      return onHalf?.(true)
    }
    setHalf('')
    setOver('')
    onHalf?.(false)
    onPick(half < d ? half : d, half < d ? d : half)
  }
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    const at = (document.activeElement as HTMLElement | null)?.dataset.day
    if (!by || !at) return
    e.preventDefault()
    const grid = e.currentTarget
    const to = addDays(at, by)
    setTurned(`${to.slice(0, 7)}-01`)
    setStop(to)
    if (half) setOver(to)
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus())
  }
  const says = !a ? 'First day – last day' : a === b ? `${shortDay(a)}${half ? ' –' : ''}` : campDays({ from: a, until: b })
  return (
    <div className={s.when} role="group" aria-label="Period" data-part="period" data-name="Period" data-mild="">
      <div className={`${s.span}${a ? '' : ` ${s.none}`}`} aria-live="polite">
        <b>{says}</b>
        {a && !(half && a === b) ? <small>{daysWords(campLength({ from: a, until: b }))}</small> : null}
        <Marks part="period" className={s.onSpan} />
      </div>
      <div className={f.calHead}>
        <button type="button" className={f.round} aria-label="Month before" onClick={() => setTurned(addMonths(month, -1))}><Icon name="left" /></button>
        <b>{month.length === 10 ? `${MONTH_NAMES[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}` : ''}</b>
        <button type="button" className={f.round} aria-label="Month after" onClick={() => setTurned(next)}><Icon name="right" /></button>
      </div>
      <div className={`${f.calGrid} ${s.grid}`} onKeyDown={walk} onMouseLeave={() => { if (half) setOver(half) }}>
        {WEEK.map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
        {Array.from({ length: days.length ? weekdayOf(month) : 0 }, (_, i) => <i key={`lead${i}`} />)}
        {days.map(d => {
          const end = d === a || d === b
          const far = !!half && Math.abs(daysBetween(half, d)) > CAMP_MAX_SPAN
          const feast = holidays.get(d)
          const look = [s.day, end && s.on, a && a !== b && d >= a && d <= b && s.inside, a !== b && d === a && s.first, a !== b && d === b && s.last, d === today && s.now, feast && s.fest, far && s.far]
          return (
            <button
              key={d} type="button" data-day={d} className={look.filter(Boolean).join(' ')} disabled={!can || far} tabIndex={d === enter ? 0 : -1} title={far ? 'At most two years' : feast}
              aria-label={`${+d.slice(8)} ${MONTH_NAMES[+d.slice(5, 7) - 1]}${feast ? `, ${feast}` : ''}`} aria-pressed={end}
              onClick={() => pick(d)} onMouseEnter={() => { if (half) setOver(d) }}
            >
              <b>{+d.slice(8)}</b>
            </button>
          )
        })}
      </div>
    </div>
  )
}
