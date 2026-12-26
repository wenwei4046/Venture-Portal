import type { CSSProperties, MouseEvent } from 'react'
import { shortDay, WEEKDAYS } from '@/lib/marketing/board'
import type { CalCamp, CalNamed } from '@/lib/marketing/cal-days'
import { daySpan, spanWords, wallOf, type CalEntry, type CalPlace, type CalPlan } from '@/lib/marketing/cal-views'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import { dayKeys, dayLabel, entryLabel, RowLink, timeOf, Tiny, type CalSeen } from './Bits'
import type { Pulled } from './usePull'
import s from './cal.module.css'

// Full month (note 11, picture 11b): the whole month in the window, weeks of equal height; every campaign on its own days in its
// company's colour, a day's work right under it — late in red, what is to come or done in grey —, and +3 for what has no room.

const cls = (...on: (string | false | undefined)[]) => on.filter(Boolean).join(' ')

export default function FullMonth({ place, plan, camps, named, lit, fits, room, seen, onDay, onAll, onCamps }: {
  place: CalPlace
  plan: CalPlan
  camps: readonly CalCamp[]
  named: ReadonlyMap<string, readonly CalNamed[]>
  lit: Pulled | null
  /** How many lines a week has room for, and how high the weeks are together; null before it is measured. */
  fits: number
  room: number | null
  seen: CalSeen
  onDay: (e: MouseEvent<HTMLElement>, day: string) => void
  /** Everything of a day; the campaigns of a week with no bar of their own. */
  onAll: (e: MouseEvent<HTMLElement>, day: string, entries: readonly CalEntry[]) => void
  onCamps: (e: MouseEvent<HTMLElement>, camps: readonly CalCamp[]) => void
}) {
  const { today, rows, mates, colour, look } = seen
  const weeks = wallOf(place.month, camps, plan, fits)
  const month = place.month.slice(0, 7)
  const first = weeks[0].days[0]
  // One of the days takes the Tab: today, or the 1st.
  const stop = today.startsWith(month) ? today : place.month
  /** Something just made is behind a +3. */
  const hides = (l: readonly { key: string }[]) => l.some(x => look(x.key)['data-fresh']) || undefined
  return (
    <div className={cls(f.sheet, s.full)} style={room ? ({ '--room': `${room}px` } as CSSProperties) : undefined}>
      <div className={s.top} aria-hidden="true">{WEEKDAYS.map(w => <span key={w}>{w}</span>)}</div>
      <div className={s.weeks} role="group" aria-label={spanWords(place)} onKeyDown={dayKeys}>
        {weeks.map(w => (
          <div key={w.days[0]} className={s.week} style={{ gridTemplateRows: `var(--cal-date)${w.lines ? ` repeat(${w.lines}, var(--cal-line))` : ''} minmax(0, 1fr)` }}>
            {w.days.map((d, i) => {
              const feasts = named.get(d)
              return (
                <button
                  key={d} type="button" data-day={d} tabIndex={d === stop ? 0 : -1} aria-label={dayLabel(d, feasts, plan.get(d)?.length ?? 0)} title={feasts?.map(n => n.name).join(', ')}
                  style={{ gridColumn: i + 1 }}
                  className={cls(s.cell, d < today && s.past, d === today && s.now, i > 4 && s.off, !d.startsWith(month) && s.out, !!lit && d >= lit.from && d <= lit.until && s.lit)}
                  onClick={e => onDay(e, d)}
                >
                  <b>{d === first || d.endsWith('-01') ? shortDay(d) : +d.slice(8)}</b>
                  <small>{feasts?.map(n => n.short).join(', ')}</small>
                </button>
              )
            })}
            {w.bars.map(b => {
              const row = rows.get(b.camp.key)
              return row ? (
                <RowLink
                  key={b.camp.key} row={row} className={s.run} label={`${b.camp.name}, ${b.camp.co.name}, ${daySpan(b.camp.from, b.camp.until)}`} data-time={timeOf(b.camp, today)} data-starts={b.starts || undefined} data-ends={b.ends || undefined}
                  style={{ ...colour(b.camp.co.code), gridColumn: `${b.x + 1} / ${b.y + 2}`, gridRow: b.row + 2 }} {...look(b.camp.key)}
                >
                  <Tiny co={b.camp.co} /><b>{b.camp.name}</b>
                </RowLink>
              ) : null
            })}
            {w.rest.length ? <button type="button" className={s.more} data-fresh={hides(w.rest)} aria-label={`${w.rest.length} more campaigns`} aria-haspopup="menu" onClick={e => onCamps(e, w.rest)}>{`+${w.rest.length}`}</button> : null}
            {w.cells.map(c => (
              <div key={c.i} className={s.items} style={{ gridColumn: c.i + 1, gridRow: `${c.row + 2} / -1` }}>
                {c.show.map(e => {
                  const row = rows.get(e.key)
                  return row ? (
                    <RowLink key={e.key} row={row} className={s.it} label={entryLabel(row, e, e.who ? mates.get(e.who)?.name : undefined)} data-card={e.card?.id} data-step={e.step ?? ''} data-at={e.at} style={colour(row.co?.code)} {...look(e.key)}>
                      <Tiny co={row.co} /><b>{row.name}</b>{e.late ? <Icon name="late" /> : null}
                    </RowLink>
                  ) : null
                })}
                {c.all.length > c.show.length ? (
                  <button type="button" className={s.more} data-fresh={hides(c.all.slice(c.show.length))} aria-label={`${c.all.length - c.show.length} more`} aria-haspopup="menu" onClick={e => onAll(e, w.days[c.i], c.all)}>{`+${c.all.length - c.show.length}`}</button>
                ) : null}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
