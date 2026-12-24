'use client'

import type { CalEvent } from '@/lib/marketing/calendar'
import { dayCards } from '@/lib/marketing/calendar-cards'
import { byKind, daysOf, inWeek, weekRange, workloadOf, type Kind, type Work } from '@/lib/marketing/plan-weeks'
import { Card } from './CalendarCard'
import FoldList from './FoldList'
import Sea from './Sea'
import { Sign } from './signs'
import s from './weeks.module.css'

// InHub's To-do: the month's weeks side by side, each with how full it is and what is due in it, by kind of work.

/** A kind's cards: a day's shoots in one box, everything else a card each, what is done last. */
export function KindCards({ kind, events, days }: { kind: Kind; events: CalEvent[]; days: Record<string, number> }) {
  const cards = kind.key === 'shoot'
    ? [...new Set(events.map(e => e.day))].sort().flatMap(d => dayCards(d, events.filter(e => e.day === d)))
    : events.map(event => ({ key: event.id, shoots: null, event }))
  return <FoldList className={s.stack} lines={cards.map(card => ({ key: card.key, node: <Card card={card} days={days} /> }))} />
}

export default function WeekTodo({ month, today, events, days, work, nameOf }: {
  month: string
  today: string
  events: CalEvent[]
  days: Record<string, number>
  work: Work[]
  nameOf: (id: string) => string
}) {
  const load = workloadOf(month, work, nameOf)
  return (
    <div className={s.scroll} data-wide="">
      <div key={month} className={s.wks} style={{ gridTemplateColumns: `repeat(${load.weeks.length}, minmax(228px, 1fr))` }}>
        {load.weeks.map((w, i) => {
          const list = events.filter(e => inWeek(e, w))
          const kinds = byKind(list)
          const used = load.byWeek[i].days
          const now = today >= w.monday && today <= w.sunday
          const over = used > load.cap
          return (
            <section key={w.monday} data-drop="" data-week={w.monday} className={`${s.wk}${now ? ` ${s.wkNow}` : ''}`} aria-label={`W${w.n}, ${weekRange(w)}`}>
              <Sea />
              <h3>W{w.n}<small>{weekRange(w)}</small>{now ? <span className={s.tagNow}>This week</span> : null}</h3>
              <div className={s.load}><i className={over ? s.over : used >= load.cap * 0.9 ? s.warn : undefined} style={{ width: `${Math.min(100, (used / load.cap) * 100)}%` }} /></div>
              <div className={s.capLine}>
                <b className={over ? s.red : undefined}>{used}</b> of {load.cap} days
                {list.length ? ` · ${list.filter(e => e.tone === 'done').length}/${list.length} done` : ''}
              </div>
              {kinds.map(({ kind, events: l }) => {
                const d = daysOf(l, days)
                return (
                  <div key={kind.key} className={s.st}>
                    <h4><Sign of={kind.sign} />{kind.name}<span>{kind.key === 'post' && !d ? `${l.length} to post` : d ? `${d}d` : ''}</span></h4>
                    <KindCards kind={kind} events={l} days={days} />
                  </div>
                )
              })}
              {kinds.length ? null : <div className={s.none}>Nothing this week</div>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
