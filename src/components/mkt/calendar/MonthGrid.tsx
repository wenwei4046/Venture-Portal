'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { addDays, MONTH_SHORT, shortDay, WEEKDAYS } from '@/lib/marketing/board'
import type { MonthCell } from '@/lib/marketing/calendar'
import { dayCards, weekNo } from '@/lib/marketing/calendar-cards'
import { scatterDust } from '@/lib/marketing/dust'
import { calm } from '@/lib/marketing/motion'
import { Card } from './CalendarCard'
import Dust from './Dust'
import FoldList from './FoldList'
import Sea from './Sea'
import type { useCover } from './useCover'
import s from './glass.module.css'

// The month or the week in InHub's calendar: a "+" on a day still to come opens a new task due that day; a later week may
// lie under silver dust — pressed it scatters and the cards come up behind it, right-clicked the week is covered again.

const SPRING = 'cubic-bezier(.32,1.12,.4,1)'
type At = { x: number; y: number }

export default function MonthGrid({ cells, tall, today, canAdd, cover }: {
  cells: MonthCell[]
  tall: boolean
  today: string
  canAdd: boolean
  cover: ReturnType<typeof useCover>
}) {
  const box = useRef<HTMLDivElement>(null)
  const [from, setFrom] = useState<At | null>(null)
  const [menu, setMenu] = useState<(At & { monday: string }) | null>(null)
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  const later = weeks.map(w => w[0].day).filter(d => d > today)
  const section = (monday: string) => box.current?.querySelector<HTMLElement>(`[data-mon="${monday}"]`) ?? null

  const grow = (sec: HTMLElement, was: number) => {
    const h = sec.offsetHeight
    if (Math.abs(h - was) > 1 && !calm()) sec.animate?.([{ height: `${was}px` }, { height: `${h}px` }], { duration: 560, easing: SPRING })
  }
  const show = (mondays: string[], at: At | null) => {
    const secs = mondays.map(section).filter(x => x !== null).map(sec => ({ sec, was: sec.offsetHeight }))
    for (const { sec } of secs) {
      const dust = sec.querySelector<HTMLElement>('[data-dust]')
      if (dust && box.current) scatterDust(dust, box.current, at)
    }
    const keys = !at && secs.some(({ sec }) => sec.contains(document.activeElement))
    flushSync(() => cover.show(mondays))
    for (const { sec, was } of secs) {
      grow(sec, was)
      if (calm()) continue
      const r = sec.getBoundingClientRect()
      const p = at ?? { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      sec.querySelectorAll<HTMLElement>('[data-glass]').forEach(n => {
        const b = n.getBoundingClientRect()
        n.animate?.([{ opacity: 0, filter: 'blur(9px)', scale: '.94' }, { opacity: 1, filter: 'blur(0)', scale: '1' }],
          { duration: 460, delay: 90 + Math.hypot(b.left + b.width / 2 - p.x, b.top + b.height / 2 - p.y) / 1.7, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' })
      })
    }
    // Opened by the keyboard: its button is gone, so the keyboard goes on at the first card.
    if (keys) secs[0].sec.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true })
  }
  const hide = (mondays: string[], at: At) => {
    const secs = mondays.map(section).filter(x => x !== null && x.dataset.cov !== '1').map(sec => ({ sec: sec as HTMLElement, was: (sec as HTMLElement).offsetHeight }))
    flushSync(() => {
      setFrom(at)
      cover.hide(mondays)
    })
    for (const { sec, was } of secs) grow(sec, was)
  }

  return (
    <div ref={box} className={`${s.cal}${tall ? ` ${s.tall}` : ''}`}>
      <Sea />
      <div className={s.days} aria-hidden="true">{WEEKDAYS.map(w => <span key={w}>{w}</span>)}</div>
      {weeks.map(week => {
        const mon = week[0].day
        const cov = cover.covered(mon)
        const n = week.reduce((sum, c) => sum + c.events.length, 0)
        return (
          <div
            key={mon}
            className={`${s.week}${cov ? ` ${s.cov}` : ''}`}
            data-mon={mon}
            data-cov={cov ? '1' : undefined}
            onContextMenu={e => {
              if (!cover.on || mon <= today || e.defaultPrevented || (e.target instanceof Element && e.target.closest('[data-id]'))) return
              e.preventDefault()
              const r = e.currentTarget.getBoundingClientRect()
              setMenu({ x: e.clientX || r.left + 20, y: e.clientY || r.top + 20, monday: mon })
            }}
          >
            {week.map((c, i) => (
              <div key={c.day} data-day={c.day} data-drop="" style={{ gridColumn: i + 1 }} className={`${s.cd}${i > 4 ? ` ${s.we}` : ''}${c.out ? ` ${s.oth}` : ''}`}>
                <div className={s.dn}>
                  {i ? null : <small>W{weekNo(c.day)}</small>}
                  <span className={c.today ? s.now : undefined} aria-current={c.today ? 'date' : undefined}>
                    {c.n === 1 ? `1 ${MONTH_SHORT[+c.day.slice(5, 7) - 1]}` : c.n}
                  </span>
                </div>
                {/* A task is due after today and on a working day: the days a stage is given in. */}
                {!cov && canAdd && c.day > today && i < 5
                  ? <Link className={s.addc} href={`/marketing/new?day=${c.day}`} prefetch={false} aria-label={`Add a task due ${shortDay(c.day)}`}>+</Link>
                  : null}
                {cov ? null : <FoldList className={s.stack} lines={dayCards(c.day, c.events).map(card => ({ key: card.key, node: <Card card={card} /> }))} />}
              </div>
            ))}
            {cov ? (
              <>
                <Dust at={from} />
                <button type="button" className={s.covB} onClick={e => show([mon], e.detail ? { x: e.clientX, y: e.clientY } : null)}
                  aria-label={`Show ${shortDay(mon)} to ${shortDay(addDays(mon, 6))}, ${n} date${n === 1 ? '' : 's'}`}>
                  <span>Show W{weekNo(mon)}<small>{n || 'No'} date{n === 1 ? '' : 's'}</small></span>
                </button>
              </>
            ) : null}
          </div>
        )
      })}
      {menu ? (
        <WeekMenu
          at={menu}
          items={cover.covered(menu.monday)
            ? [{ label: 'Show this week', run: () => show([menu.monday], menu) }, { label: 'Show all weeks', run: () => show(later.filter(cover.covered), menu) }]
            : [{ label: 'Cover this week', run: () => hide([menu.monday], menu) },
              ...(later.filter(d => !cover.covered(d)).length > 1 ? [{ label: 'Cover all later weeks', run: () => hide(later, menu) }] : [])]}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </div>
  )
}

function WeekMenu({ at, items, onClose }: { at: At; items: { label: string; run: () => void }[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus({ preventScroll: true })
    const away = (e: Event) => {
      if (!(e.target instanceof Node && ref.current?.contains(e.target))) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('scroll', away, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('scroll', away, true)
      document.removeEventListener('keydown', key)
    }
  }, [onClose])
  return (
    <div ref={ref} role="menu" className={s.menu} style={{ left: Math.min(at.x, window.innerWidth - 240), top: Math.min(at.y, window.innerHeight - 100) }}>
      {items.map(i => (
        <button key={i.label} type="button" role="menuitem" onClick={() => {
          onClose()
          i.run()
        }}>{i.label}</button>
      ))}
    </div>
  )
}
