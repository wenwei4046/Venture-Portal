'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { addDays, mondayOf, MONTH_SHORT, WEEKDAYS, type MktSub } from '@/lib/marketing/board'
import {
  ALL_LAYERS, LAYERS, addMonths, listDays, monthCells, monthLabel, monthOf, passes, weekCells, weekLabel,
  type CalEvent, type CalKind, type CalView, type MonthCell,
} from '@/lib/marketing/calendar'
import { dayCards, weekNo, type TaskPath } from '@/lib/marketing/calendar-cards'
import { Card } from './CalendarCard'
import FilterPanel, { type Filters } from './FilterPanel'
import FoldList from './FoldList'
import Sea from './Sea'
import Seg from './Seg'
import TaskPeek, { type PeekAt } from './TaskPeek'
import { HUE, Sign, SubLogo } from './signs'
import s from './glass.module.css'

// The Calendar in InHub's look and motion (the user, 2026-12-23: its calendar and its motion, "一模一样"), on the portal's own
// dates: glass cards on moving water, a day's shoots in one box, Month / Week / List on a sliding switch, a Filter that
// grows from its button. Pointing at a card lights the task's other dates and opens its code and whole path; pressing it
// opens the task. Months outside what the page read are read again (`?d=`).

export interface MktCalendarProps {
  events: CalEvent[]
  paths: Record<string, TaskPath>
  subs: MktSub[]
  today: string
  /** The viewer's People id ("Me"), when their login has one. */
  me: string | null
  /** One person's dates, from the search: their id and first name. */
  who: { id: string; name: string } | null
  people: Record<string, string>
  view: CalView
  day: string
  window: { from: string; to: string }
}

const NONE: Filters = { layers: ALL_LAYERS, subs: [], who: null, hideDone: false }
const VIEWS = [{ key: 'month', label: 'Month' }, { key: 'week', label: 'Week' }, { key: 'list', label: 'List' }] as const

export default function MktCalendar(p: MktCalendarProps) {
  const router = useRouter()
  const [view, setView] = useState<CalView>(p.view)
  const [cursor, setCursor] = useState(p.day)
  const [f, setF] = useState<Filters>({ ...NONE, who: p.who?.id ?? null })
  const set = (part: Partial<Filters>) => setF(x => ({ ...x, ...part }))

  // A month the page did not read: read again around it.
  useEffect(() => {
    if (cursor < p.window.from || cursor > p.window.to) router.push(`/marketing/calendar?d=${cursor}&view=${view}${p.who ? `&who=${p.who.id}` : ''}`, { scroll: false })
  }, [cursor, view, p.window.from, p.window.to, p.who, router])

  const month = monthOf(cursor)
  const shown = useMemo(() => p.events.filter(e => passes(e, f) && !(f.hideDone && e.tone === 'done')), [p.events, f])
  const counts = useMemo(() => {
    const all = p.events.filter(e => e.day.slice(0, 7) === month.slice(0, 7) && passes(e, { ...f, layers: ALL_LAYERS }) && !(f.hideDone && e.tone === 'done'))
    return Object.fromEntries(LAYERS.map(l => [l.key, all.filter(e => e.kind === l.key).length])) as Record<CalKind, number>
  }, [p.events, f, month])
  const step = (dir: number) => setCursor(c => (view === 'week' ? addDays(c, dir * 7) : addMonths(monthOf(c), dir)))
  const nameOf = (id: string) => p.people[id] ?? '—'

  const tokens: { key: string; label: string; drop: () => void }[] = [
    ...(f.who ? [{ key: 'who', label: f.who === p.me ? 'Me' : p.who?.id === f.who ? p.who.name : nameOf(f.who), drop: () => set({ who: null }) }] : []),
    ...p.subs.filter(x => f.subs.includes(x.id)).map(x => ({ key: x.id, label: x.name, drop: () => set({ subs: f.subs.filter(i => i !== x.id) }) })),
    ...LAYERS.filter(l => !f.layers[l.key]).map(l => ({ key: l.key, label: `No ${l.label.toLowerCase()}`, drop: () => set({ layers: { ...f.layers, [l.key]: true } }) })),
    ...(f.hideDone ? [{ key: 'done', label: 'Done hidden', drop: () => set({ hideDone: false }) }] : []),
  ]

  const { root, at, fast, keep, letGo, on } = usePeek(p.events)
  const seen = useMemo(() => p.subs.filter(x => p.events.some(e => e.sub?.id === x.id && e.day.slice(0, 7) === month.slice(0, 7))), [p.subs, p.events, month])

  return (
    <div className={s.page} ref={root} {...on}>
      <div className={s.bar}>
        <div className={s.mid}>
          <button type="button" className={s.round} onClick={() => step(-1)} aria-label="Previous"><Sign of="left" /></button>
          <h2 aria-live="polite">{view === 'week' ? weekLabel(cursor) : <span aria-label={monthLabel(month)}>{MONTH_SHORT[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</span>}</h2>
          <button type="button" className={s.round} onClick={() => step(1)} aria-label="Next"><Sign of="right" /></button>
          <button type="button" className={s.btn} onClick={() => setCursor(p.today)}>Today</button>
        </div>
        <Seg label="View" items={VIEWS} value={view} onPick={setView} />
        <div className={s.tools}>
          <FilterPanel f={f} set={set} me={p.me} subs={p.subs} counts={counts} on={tokens.length} onClear={() => setF(NONE)} />
        </div>
      </div>
      {tokens.length ? (
        <div className={s.toks}>
          {tokens.map(t => (
            <button key={t.key} type="button" className={s.tok} onClick={t.drop} aria-label={`Remove ${t.label}`}>
              <span>{t.label}</span>
              <i aria-hidden="true">×</i>
            </button>
          ))}
          {tokens.length > 1 ? <button type="button" className={s.link} onClick={() => setF(NONE)}>Clear all</button> : null}
        </div>
      ) : null}

      {view === 'list' ? <Agenda key={month} month={month} events={shown} today={p.today} /> : (
        <div className={s.scroll}>
          <Grid key={view === 'week' ? mondayOf(cursor) : month} cells={view === 'week' ? weekCells(cursor, shown, p.today) : monthCells(month, shown, p.today)} tall={view === 'week'} />
        </div>
      )}

      <div className={s.legend}>
        {seen.map(x => <span key={x.id}><SubLogo sub={x} />{x.name}</span>)}
        <span><i className={`${s.box} ${HUE.stage}`} />Stage due</span>
        <span><i className={`${s.box} ${HUE.post}`} />Post</span>
        <span><i className={`${s.box} ${HUE.shoot}`} />Shoot</span>
        <span><i className={`${s.box} ${HUE.meet}`} />Meeting</span>
        <span><i className={`${s.box} ${HUE.ads}`} />Ads & reports</span>
        <span><span className={`${s.ptick} ${s.ptickOn}`}><Sign of="check" /></span>Done</span>
        <span><i className={`${s.box} ${s.boxDash}`} />Not started yet</span>
      </div>
      <TaskPeek at={at} fast={fast} paths={p.paths} nameOf={nameOf} onEnter={keep} onLeave={letGo} />
    </div>
  )
}

function Grid({ cells, tall }: { cells: MonthCell[]; tall: boolean }) {
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  return (
    <div className={`${s.cal}${tall ? ` ${s.tall}` : ''}`}>
      <Sea />
      <div className={s.days} aria-hidden="true">{WEEKDAYS.map(w => <span key={w}>{w}</span>)}</div>
      {weeks.map(week => (
        <div key={week[0].day} className={s.week}>
          {week.map((c, i) => (
            <div key={c.day} data-day={c.day} className={`${s.cd}${i > 4 ? ` ${s.we}` : ''}${c.out ? ` ${s.oth}` : ''}`}>
              <div className={s.dn}>
                {i ? null : <small>W{weekNo(c.day)}</small>}
                <span className={c.today ? s.now : undefined} aria-current={c.today ? 'date' : undefined}>
                  {c.n === 1 ? `1 ${MONTH_SHORT[+c.day.slice(5, 7) - 1]}` : c.n}
                </span>
              </div>
              <Day day={c.day} events={c.events} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function Day({ day, events }: { day: string; events: CalEvent[] }) {
  return <FoldList className={s.stack} lines={dayCards(day, events).map(card => ({ key: card.key, node: <Card card={card} /> }))} />
}

function Agenda({ month, events, today }: { month: string; events: CalEvent[]; today: string }) {
  const days = listDays(month, events, today)
  return (
    <div className={s.agl}>
      <Sea />
      {days.length ? null : <div className={s.empty}>Nothing scheduled this month.</div>}
      <FoldList
        className={s.agDays}
        lines={days.map(d => ({
          key: d.day,
          node: (
            <section className={`${s.ag}${d.today ? ` ${s.agNow}` : ''}`}>
              <h3>{d.today ? 'Today' : d.wd} <small>{d.today ? `${d.wd} ${d.label}` : d.label}</small></h3>
              <Day day={d.day} events={d.events} />
            </section>
          ),
        }))}
      />
    </div>
  )
}

/** Pointing at a card: its task's other dates light up at once, one after the other; its preview 150 ms later, and 350 ms
 * after leaving both it goes. By the keyboard's focus as well; never by touch, which opens the task. */
function usePeek(events: CalEvent[]) {
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const [at, setAt] = useState<PeekAt | null>(null)
  const [fast, setFast] = useState(false)

  const dark = useCallback(() => root.current?.querySelectorAll<HTMLElement>('[data-kin]').forEach(e => e.removeAttribute('data-kin')), [])
  const hide = useCallback((quick: boolean) => {
    window.clearTimeout(timer.current)
    dark()
    setFast(quick)
    setAt(null)
  }, [dark])
  const show = useCallback((el: HTMLElement) => {
    window.clearTimeout(timer.current)
    dark()
    const from = Number(el.dataset.at)
    root.current?.querySelectorAll<HTMLElement>('[data-task]').forEach(e => {
      if (e.dataset.task !== el.dataset.task) return
      e.style.setProperty('--i', String(Math.min(8, Math.abs(Number(e.dataset.at) - from))))
      e.setAttribute('data-kin', '')
    })
    timer.current = window.setTimeout(() => {
      const e = events.find(x => x.id === el.dataset.id)
      if (!e || !el.isConnected) return
      setFast(false)
      setAt(was => (was?.el === el ? was : { e, el }))
    }, 150)
  }, [events, dark])
  const keep = useCallback(() => window.clearTimeout(timer.current), [])
  const letGo = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => hide(false), 350)
  }, [hide])

  useEffect(() => {
    const scrolled = () => {
      if (root.current?.querySelector('[data-kin]')) hide(true)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide(false)
    }
    window.addEventListener('scroll', scrolled, { passive: true, capture: true })
    document.addEventListener('keydown', esc)
    return () => {
      window.clearTimeout(timer.current)
      window.removeEventListener('scroll', scrolled, { capture: true })
      document.removeEventListener('keydown', esc)
    }
  }, [hide])

  const card = (t: EventTarget) => (t instanceof Element ? t.closest<HTMLElement>('[data-task]') : null)
  return {
    root, at, fast, keep, letGo,
    on: {
      onPointerOver: (e: React.PointerEvent) => {
        const el = card(e.target)
        if (el && e.pointerType !== 'touch' && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) show(el)
      },
      onPointerOut: (e: React.PointerEvent) => {
        const el = card(e.target)
        if (el && e.pointerType !== 'touch' && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) letGo()
      },
      onFocus: (e: React.FocusEvent) => {
        const el = card(e.target)
        if (el?.matches(':focus-visible')) show(el)
      },
      onBlur: (e: React.FocusEvent) => {
        if (card(e.target)) letGo()
      },
      // The light inside the glass sits under the pointer.
      onPointerMove: (e: React.PointerEvent) => {
        const g = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-glass]') : null
        if (!g || e.pointerType === 'touch') return
        const r = g.getBoundingClientRect()
        g.style.setProperty('--mx', `${e.clientX - r.left}px`)
        g.style.setProperty('--my', `${e.clientY - r.top}px`)
      },
    },
  }
}
