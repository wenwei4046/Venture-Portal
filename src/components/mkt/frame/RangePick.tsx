'use client'

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { addDays, addMonths, MONTH_NAMES, weekdayOf } from '@/lib/marketing/board'
import { dayCount, daysLong, monthEnd, runsOf, sayDay, sayDays, type Days } from '@/lib/marketing/range'
import { useDrop, type DropApi, type DropList } from './Drop'
import { Icon } from './icons'
import s from './range.module.css'

// Any days (Marketing View v2, note 13), the same on every page of Performance and on the Tracking Dashboard: the runs asked
// for most at the left, two months to choose from — a day and then the last one, or a month whole by its name — and what is
// chosen said under them. One month where the window is narrow, the runs in a row over it. The arrows walk the days, or the
// runs. Days before `first` or after today are not there to choose.

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

export interface RangePickProps {
  days: Days
  /** The office's today: the last day there is. */
  today: string
  /** The first day there is anything of. */
  first: string
  onPick: (days: Days) => void
}

/** The days a page shows, a word in its bar; pressed, the days to choose from open at it. `large`: a phone's second line. */
export default function RangePick({ large, ...p }: RangePickProps & { large?: boolean }) {
  const { choose } = useDrop()
  return (
    <button type="button" className={`${s.when}${large ? ` ${s.large}` : ''}`} title="Dates" data-days="" aria-haspopup="dialog" onClick={e => choose(e, rangeList(p))}>
      <Icon name="date" />
      <span>{sayDays(p.days, p.today)}</span>
      <Icon name="pick" />
    </button>
  )
}

/** The same list for another opener. */
export const rangeList = (p: RangePickProps): DropList => ({ label: 'Dates', look: s.box, body: api => <Choose {...p} api={api} /> })

const NARROW = '(max-width: 640px)'
const heard = (ear: () => void) => {
  const m = window.matchMedia?.(NARROW)
  m?.addEventListener?.('change', ear)
  return () => m?.removeEventListener?.('change', ear)
}
const useNarrow = () => useSyncExternalStore(heard, () => !!window.matchMedia?.(NARROW).matches, () => false)

function Choose({ days, today, first, onPick, api }: RangePickProps & { api: DropApi }) {
  const box = useRef<HTMLDivElement>(null)
  const one = useNarrow()
  /** The month at the right is this day's. */
  const [at, setAt] = useState(days.to)
  /** The first day pressed, and the one pointed at since. */
  const [start, setStart] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  /** The day the arrows stand on. */
  const [stop, setStop] = useState(days.to)
  const goal = useRef<string | null>(null)

  const low = addMonths(first, 0)
  const top = addMonths(today, 0)
  let right = addMonths(at, 0)
  if (!one && right <= low && low < top) right = addMonths(low, 1)
  const left = addMonths(right, -1)
  const months = one ? [right] : [left, right]
  const end = over ?? start
  const now: Days = start && end ? (start <= end ? { from: start, to: end } : { from: end, to: start }) : days
  const half = !!start && now.from === now.to
  // Tab goes in at the day the arrows stand on, or at the last there is in sight.
  const seen = (d: string) => months.some(m => m.slice(0, 7) === d.slice(0, 7))
  const tab = seen(stop) ? stop : monthEnd(right) < today ? monthEnd(right) : today

  useLayoutEffect(() => {
    if (!goal.current) return
    box.current?.querySelector<HTMLElement>(`[data-day="${goal.current}"]`)?.focus({ preventScroll: true })
    goal.current = null
  })
  // On a phone the runs stand in one row: the one that is on comes into sight.
  useLayoutEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    const row = on?.parentElement
    if (on && row && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2
  }, [])

  const done = (d: Days, byKey: boolean) => {
    api.close(byKey)
    onPick(d)
  }
  const press = (d: string, byKey: boolean) => {
    setStop(d)
    if (start) return done(start <= d ? { from: start, to: d } : { from: d, to: start }, byKey)
    setStart(d)
    setOver(d)
  }
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = STEP[e.key]
    if (!by) return
    e.preventDefault()
    const el = document.activeElement as HTMLElement | null
    const run = el?.closest<HTMLElement>('[data-run]')
    if (run) {
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-run]')]
      all[all.indexOf(run) + Math.sign(by)]?.focus()
      return
    }
    const from = el?.dataset.day
    if (!from) return
    const next = addDays(from, by)
    const to = next < first ? first : next > today ? today : next
    goal.current = to
    setStop(to)
    if (!seen(to)) setAt(by < 0 && !one ? addMonths(to, 1) : to)
    if (start) setOver(to)
  }
  const runs = runsOf(today, first)
  const on = start ? -1 : runs.findIndex(r => r.from === days.from && r.to === days.to)

  return (
    <div ref={box} className={s.cal} onKeyDown={walk}>
      <div className={s.runs} role="group" aria-label="Common choices">
        {runs.map((r, i) => (
          <button key={r.name} type="button" data-run="" aria-pressed={i === on} onClick={e => done({ from: r.from, to: r.to }, e.detail === 0)}>{r.name}</button>
        ))}
      </div>
      <div className={s.main}>
        <button type="button" className={`${s.turn} ${s.back}`} aria-label="Month before" disabled={months[0] <= low} onClick={() => setAt(addMonths(right, -1))}><Icon name="left" /></button>
        <button type="button" className={`${s.turn} ${s.next}`} aria-label="Month after" disabled={right >= top} onClick={() => setAt(addMonths(right, 1))}><Icon name="right" /></button>
        <div className={s.months} onPointerLeave={() => { if (start) setOver(start) }}>
          {months.map(m => {
            const last = monthEnd(m)
            const name = MONTH_NAMES[+m.slice(5, 7) - 1]
            const lead = weekdayOf(m)
            return (
              <div key={m} className={s.month}>
                <button
                  type="button"
                  className={s.name}
                  title={`Choose all of ${name}`}
                  disabled={last < first || m > today}
                  onClick={e => done({ from: m < first ? first : m, to: last > today ? today : last }, e.detail === 0)}
                >
                  {`${name} ${m.slice(0, 4)}`}
                </button>
                <div className={s.grid} role="listbox" aria-multiselectable="true" aria-label={`${name} ${m.slice(0, 4)}`}>
                  {WEEK.map((w, i) => <span key={i} aria-hidden="true">{w}</span>)}
                  {Array.from({ length: +last.slice(8) }, (_, i) => {
                    const d = addDays(m, i)
                    const col = (lead + i) % 7
                    const off = d < first || d > today
                    const look = [
                      s.day, d === today && s.today, !off && d === now.from && s.from, !off && d === now.to && s.to,
                      !off && d > now.from && d < now.to && s.in, (col === 0 || !i) && s.edgeL, (col === 6 || d === last) && s.edgeR,
                    ].filter(Boolean).join(' ')
                    return (
                      <button
                        key={d}
                        type="button"
                        role="option"
                        data-day={d}
                        className={look}
                        style={i ? undefined : { gridColumn: lead + 1 }}
                        aria-label={`${WEEKDAYS[col]}, ${i + 1} ${name}`}
                        aria-selected={!off && d === now.to}
                        disabled={off}
                        tabIndex={d === tab ? 0 : -1}
                        onClick={e => press(d, e.detail === 0)}
                        onPointerEnter={() => { if (start && !off) setOver(d) }}
                      >
                        {i + 1}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <p className={s.say} role="status">
          <b>{half ? `${sayDay(now.from, today)} –` : sayDays(now, today)}</b>
          <span>{half ? 'Choose the last day' : dayCount(daysLong(now))}</span>
        </p>
      </div>
    </div>
  )
}
