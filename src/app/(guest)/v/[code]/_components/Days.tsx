'use client'

import { useEffect, useRef, useState } from 'react'
import type { Span } from '@/lib/showroom-log/model'
import { Icon } from '@/components/mkt/frame/icons'
import { leave } from './leave'
import s from './log.module.css'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const dayWord = (d: string, today: string) => (d === today ? 'Today' : `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`)

export const spanWord = ({ from, to }: Span, today: string) => (from === to ? dayWord(from, today) : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} – ${dayWord(to, '')}` : `${dayWord(from, today)} – ${dayWord(to, today)}`)

// A day is its own text, reckoned in UTC: no clock of a phone's moves it.
const at = (d: string) => new Date(`${d}T00:00:00Z`)
export const plus = (d: string, n: number) => { const x = at(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
/** Monday 0 … Sunday 6. */
const weekday = (d: string) => (at(d).getUTCDay() + 6) % 7
const nextMonth = (m: string, n: number) => { const x = at(`${m}-01`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 7) }
const daysOf = (m: string) => { const last = Number(plus(`${nextMonth(m, 1)}-01`, -1).slice(8)); return Array.from({ length: last }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`) }

/** The customers' calendar: a day, or two for all between them. The days somebody came are marked. */
export default function Days({ today, since, came, now, none, onPick }: { /** What no day picked shows. */ none: string; today: string; /** The first day the list goes back to. */ since: string; came: ReadonlyMap<string, number>; now: Span | null; onPick: (v: Span | null) => void }) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(today.slice(0, 7))
  /** One day tapped: the next makes it a stretch. */
  const [first, setFirst] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const shut = () => { leave(box.current); setOpen(false); setFirst(null) }
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) shut() }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  const tap = (d: string) => {
    if (first === null) { setFirst(d); onPick({ from: d, to: d }); return }
    setFirst(null)
    onPick(d < first ? { from: d, to: first } : { from: first, to: d })
  }
  const quick: [string, Span | null][] = [['Today', { from: today, to: today }], ['This week', { from: plus(today, -weekday(today)), to: today }], ...(none === 'This month' ? [] : [['This month', { from: `${today.slice(0, 7)}-01`, to: today }] as [string, Span]]), [none, null]]
  const [y, m] = month.split('-').map(Number)
  return (
    <div ref={box} onKeyDown={e => { if (e.key === 'Escape' && open) { shut(); box.current?.querySelector('button')?.focus() } }}>
      <div className={s.pick} data-pick="">
      <button type="button" className={`${s.input} ${s.sign}`} data-bare={!now && none === 'All dates' ? '' : undefined} title={now ? undefined : none} aria-expanded={open} aria-label={`Dates: ${now ? spanWord(now, today) : none}`} onClick={() => { if (open) { shut(); return } setMonth((now?.to ?? today).slice(0, 7)); setOpen(true) }}><Icon name="cal" /><span>{now ? spanWord(now, today) : none}</span></button>
      {open ? <>
        <div className={s.shade} data-goes="shade" onClick={shut} />
        <div className={`${s.panel} ${s.calendar}`} data-goes="panel" role="group" aria-label="Calendar">
          <div className={s.quick}>{quick.map(([l, v]) => <button key={l} type="button" aria-pressed={v?.from === now?.from && v?.to === now?.to} onClick={() => { onPick(v); shut() }}>{l}</button>)}</div>
          <div className={s.month}>
            <button type="button" aria-label="Month before" disabled={month <= since.slice(0, 7)} onClick={() => setMonth(nextMonth(month, -1))}><Icon name="left" /></button>
            <b aria-live="polite">{MONTH[m - 1]} {y}</b>
            <button type="button" aria-label="Month after" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(nextMonth(month, 1))}><Icon name="right" /></button>
          </div>
          <div className={s.days}>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
            {daysOf(month).map((d, i) => {
              const n = came.get(d) ?? 0, on = !!now && d >= now.from && d <= now.to
              return <button key={d} type="button" style={i ? undefined : { gridColumnStart: weekday(d) + 1 }} aria-label={`${i + 1} ${MONTH[m - 1]}${n ? `, ${n} ${n === 1 ? 'customer' : 'customers'}` : ''}`} aria-pressed={on} aria-current={d === today ? 'date' : undefined} data-end={on && (d === now.from || d === now.to) ? '' : undefined} data-came={n ? '' : undefined} disabled={d > today || d < since} onClick={() => tap(d)}>{i + 1}</button>
            })}
          </div>
          <div className={s.end}><button type="button" className={s.main} onClick={shut}>Done</button></div>
        </div>
      </> : null}
      </div>
    </div>
  )
}
