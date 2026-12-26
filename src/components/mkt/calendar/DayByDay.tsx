import { Fragment, type CSSProperties, type MouseEvent } from 'react'
import { daysBetween, longDay, MONTH_SHORT, WEEKDAYS } from '@/lib/marketing/board'
import type { CalCamp, CalNamed } from '@/lib/marketing/cal-days'
import { dayGroups, daysFrom, daysIn, daySpan, lateWords, spanWords, type CalEntry, type CalPlace, type CalPlan } from '@/lib/marketing/cal-views'
import CoMark from '../frame/CoMark'
import { Face } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import { TalkCount } from '../talk'
import { dayKeys, dayLabel, entryLabel, EntrySign, RowLink, timeOf, type CalSeen } from './Bits'
import type { Pulled } from './usePull'
import s from './cal.module.css'

// Day by day (note 11, picture 11a): six weeks as small days, how much falls on each in dots; what falls on them beside, day after
// day; the campaigns that run in them under the days. Choosing a day brings it to the top of the list.

const cls = (...on: (string | false | undefined)[]) => on.filter(Boolean).join(' ')

export default function DayByDay({ place, plan, camps, named, lit, seen, onDay, onNew, menuDay }: {
  place: CalPlace
  plan: CalPlan
  camps: readonly CalCamp[]
  named: ReadonlyMap<string, readonly CalNamed[]>
  /** The days pulled over, or those of the campaign pointed at — in its colour. */
  lit: (Pulled & { style?: CSSProperties }) | null
  seen: CalSeen
  onDay: (day: string) => void
  /** Something new on a day; none for whoever may make nothing. */
  onNew: ((e: MouseEvent<HTMLElement>, day: string) => void) | null
  /** The day whose list of new things is open. */
  menuDay: string | null
}) {
  const { today, rows, mates, colour, look } = seen
  const { from, to } = daysIn(place)
  const here = from <= today && today <= to
  const day = place.day || (here ? today : from)
  const days = daysFrom(from, daysBetween(from, to) + 1)
  const running = camps.filter(c => c.from <= to && c.until >= from)
  const groups = dayGroups({ place, today, plan, camps, named })
  const at = (n: number) => `${(n / days.length) * 100}%`

  const line = (e: CalEntry) => {
    const row = rows.get(e.key)
    if (!row) return null
    const mate = e.who ? mates.get(e.who) : undefined
    return (
      <RowLink key={e.key} row={row} className={s.line} label={entryLabel(row, e, mate?.name)} data-card={e.card?.id} data-step={e.step ?? ''} data-at={e.at} style={colour(row.co?.code)} {...look(e.key)}>
        {row.co ? <CoMark co={row.co} className={s.mark} /> : <b className={s.own}>Marketing</b>}
        <span className={s.name}><b>{row.name}</b><TalkCount id={row.key} code={row.code} />{e.late ? <em><Icon name="late" />{lateWords(e.late)}</em> : null}</span>
        <span className={s.part} title={e.says}><EntrySign sign={e.sign} at={e.at} part={row.stand.part} /><span>{e.says}</span></span>
        {mate ? <span className={s.who} title={mate.name}><Face letter={mate.name.charAt(0)} hue={mate.hue} /></span> : null}
      </RowLink>
    )
  }
  const turn = (c: CalCamp, says: string) => {
    const row = rows.get(c.key)
    return row ? (
      <RowLink key={`${c.key} ${says}`} row={row} className={cls(s.line, s.whole)} label={`${c.name}, ${c.co.name}, ${says}`} style={colour(c.co.code)} {...look(c.key)}>
        <CoMark co={c.co} className={s.mark} />
        <span className={s.name}><b>{c.name}</b><TalkCount id={row.key} code={row.code} /></span>
        <span className={s.part}><Icon name="ads" /><span>{says}</span></span>
      </RowLink>
    ) : null
  }

  return (
    <>
      <div className={s.side}>
        <div className={cls(f.sheet, s.month)}>
          <div className={s.heads} aria-hidden="true">{WEEKDAYS.map(w => <span key={w}>{w}</span>)}</div>
          <div className={s.grid} role="group" aria-label={spanWords(place)} onKeyDown={dayKeys}>
            {days.map((d, i) => {
              const list = plan.get(d) ?? []
              const feasts = named.get(d)
              const in_ = !!lit && d >= lit.from && d <= lit.until
              return (
                <button
                  key={d} type="button" data-day={d} tabIndex={d === day ? 0 : -1} aria-pressed={d === day} aria-label={dayLabel(d, feasts, list.length)} title={feasts?.map(n => n.name).join(', ')}
                  style={in_ ? lit.style : undefined}
                  className={cls(s.day, d < today && s.past, d === today && s.now, d === place.day && s.chosen, feasts?.some(n => !n.co) && s.free, in_ && s.in, in_ && (d === lit.from || !(i % 7)) && s.first, in_ && (d === lit.until || i % 7 === 6) && s.last)}
                  onClick={() => onDay(d)}
                >
                  <small>{!i || d.endsWith('-01') ? MONTH_SHORT[+d.slice(5, 7) - 1] : ''}</small>
                  <b>{+d.slice(8)}</b>
                  <span className={s.dots}>{list.slice(0, 4).map(e => <i key={e.key} data-at={e.at} />)}</span>
                </button>
              )
            })}
          </div>
        </div>
        {running.length ? (
          <section className={s.camps} aria-label="Campaign">
            <h2 className={s.head}><Icon name="ads" /><span>Campaign</span><small>{running.length}</small></h2>
            <div className={cls(f.sheet, s.campList)} style={{ '--now': here ? at(daysBetween(from, today) + 0.5) : '-100%' } as CSSProperties}>
              {running.map(c => {
                const row = rows.get(c.key)
                const a = Math.max(0, daysBetween(from, c.from))
                const z = Math.min(days.length, daysBetween(from, c.until) + 1)
                return row ? (
                  <RowLink key={c.key} row={row} className={s.camp} label={`${c.name}, ${c.co.name}, ${daySpan(c.from, c.until)}`} data-time={timeOf(c, today)} style={colour(c.co.code)} {...look(c.key)}>
                    <CoMark co={c.co} className={s.mark} />
                    <span className={s.campName}><b>{c.name}</b><small>{daySpan(c.from, c.until)}</small></span>
                    <span className={s.track}><i style={{ left: at(a), width: at(z - a) }} /></span>
                  </RowLink>
                ) : null
              })}
            </div>
          </section>
        ) : null}
      </div>
      <div className={s.agenda}>
        {groups.map(g => (
          <Fragment key={g.day}>
            {g.month ? <h2 className={s.monthName}>{g.month}</h2> : null}
            <section className={s.group} data-day={g.day} data-now={g.day === today || undefined} data-chosen={g.day === place.day || undefined} data-more={g.lines.length + g.named.length > 1 || undefined} aria-label={longDay(g.day)}>
              <div className={s.date}>
                <b>{+g.day.slice(8)}</b>
                <span>{g.day === today ? 'Today' : longDay(g.day).slice(0, 3)}</span>
                {onNew ? (
                  <button type="button" className={s.add} data-new="" title="New" aria-label={`New on ${longDay(g.day)}`} aria-haspopup="menu" data-on={menuDay === g.day || undefined} onClick={e => onNew(e, g.day)}>
                    <Icon name="plus" />
                  </button>
                ) : null}
              </div>
              <div className={cls(f.sheet, s.rows)}>
                {g.named.map((n, i) => (
                  <p key={i} className={s.fest}>{n.co ? <CoMark co={n.co} className={s.mark} /> : <span />}<span>{n.name}</span></p>
                ))}
                {g.lines.map(l => ('camp' in l ? turn(l.camp, l.says) : line(l.entry)))}
                {g.lines.length || g.named.length ? null : onNew
                  ? <button type="button" className={s.none} data-new="" aria-haspopup="menu" onClick={e => onNew(e, g.day)}><Icon name="plus" />New</button>
                  : <p className={s.none}>Nothing</p>}
              </div>
            </section>
          </Fragment>
        ))}
      </div>
    </>
  )
}
