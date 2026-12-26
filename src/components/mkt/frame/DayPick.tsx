'use client'

import { useState, type KeyboardEvent } from 'react'
import { addDays, addMonths, MONTH_NAMES, MONTH_SHORT, weekdayOf } from '@/lib/marketing/board'
import { Icon } from './icons'
import s from './frame.module.css'

// A month to pick a day from (note 01's one list, as a window): the days before `from` cannot be picked, the arrows walk the
// days and turn the month with them. Tab goes in at the day it stands on, or at the first that can be picked.

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export default function DayPick({ day, today, from = today, until, pick, clear }: {
  day: string | null
  today: string
  /** The first day that can be picked; null for any. */
  from?: string | null
  until?: string | null
  pick: (day: string) => void
  /** Takes the day off again; none where a day has to stand. */
  clear?: () => void
}) {
  const [at, setAt] = useState(day ?? today)
  const month = `${at.slice(0, 7)}-01`
  const lead = weekdayOf(month)
  const next = addMonths(month, 1)
  const days: string[] = []
  for (let d = month; d < next; d = addDays(d, 1)) days.push(d)
  const off = (d: string) => (!!from && d < from) || (!!until && d > until)
  const stop = off(at) ? days.find(d => !off(d)) : at
  const turn = (n: number) => setAt(addMonths(month, n))
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!by) return
    e.preventDefault()
    e.stopPropagation()
    const grid = e.currentTarget
    const to = addDays((document.activeElement as HTMLElement | null)?.dataset.day ?? at, by)
    if (off(to)) return
    setAt(to)
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus())
  }
  return (
    <>
      <div className={s.calHead}>
        <button type="button" className={s.round} aria-label="Month before" onClick={() => turn(-1)}><Icon name="left" /></button>
        <b>{MONTH_NAMES[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</b>
        <button type="button" className={s.round} aria-label="Month after" onClick={() => turn(1)}><Icon name="right" /></button>
      </div>
      <div className={s.calGrid} role="listbox" aria-label="Day" onKeyDown={walk}>
        {DAYS.map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <i key={`lead${i}`} />)}
        {days.map(d => (
          <button
            key={d}
            type="button"
            role="option"
            data-day={d}
            className={`${s.day}${d === day ? ` ${s.dayOn}` : ''}${d === today ? ` ${s.dayNow}` : ''}`}
            aria-label={`${+d.slice(8)} ${MONTH_SHORT[+d.slice(5, 7) - 1]}`}
            aria-selected={d === day}
            disabled={off(d)}
            tabIndex={d === stop ? 0 : -1}
            onClick={() => pick(d)}
          >
            {+d.slice(8)}
          </button>
        ))}
      </div>
      {day && clear ? <button type="button" className={`${s.opt} ${s.optGap}`} onClick={clear}><Icon name="x" /><span>Clear</span></button> : null}
    </>
  )
}
