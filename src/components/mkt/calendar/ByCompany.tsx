import type { CSSProperties } from 'react'
import { addDays, daysBetween, shortDay } from '@/lib/marketing/board'
import { daysFrom, daySpan, type CoRow } from '@/lib/marketing/cal-views'
import CoMark from '../frame/CoMark'
import { Sign } from '../frame/State'
import f from '../frame/frame.module.css'
import { EntrySign, RowLink, timeOf, type CalSeen } from './Bits'
import type { Pulled } from './usePull'
import s from './cal.module.css'

// By company (note 11, picture 11c): a row a company, a column a week. A campaign takes the weeks it runs in; a task stands in the
// week it has to be finished, one that is late in this one.

export default function ByCompany({ board, from, weeks, lit, seen }: {
  board: readonly CoRow[]
  /** The Monday of the first week, and how many there are. */
  from: string
  weeks: number
  lit: Pulled | null
  seen: CalSeen
}) {
  const { today, rows, colour, look } = seen
  const week = (d: string) => Math.floor(daysBetween(from, d) / 7)
  return (
    <>
      <div className={s.weekHeads} aria-hidden="true">
        {daysFrom(from, weeks * 7).filter((_, i) => i % 7 === 0).map(a => {
          const z = addDays(a, 6)
          return <span key={a} data-now={(a <= today && today <= z) || undefined}><b>{daySpan(a, z)}</b></span>
        })}
      </div>
      {board.map(r => (
        <section key={r.co.code} className={s.co} aria-label={r.co.name} style={colour(r.co.code)}>
          <h2><CoMark co={r.co} /></h2>
          <div className={`${f.sheet} ${s.board}`} data-board={r.co.code}>
            {r.bars.map(b => {
              const row = rows.get(b.camp.key)
              return row ? (
                <RowLink
                  key={b.camp.key} row={row} className={s.bar} label={`${b.camp.name}, ${b.camp.co.name}, ${daySpan(b.camp.from, b.camp.until)}`} data-time={timeOf(b.camp, today)} data-before={b.before || undefined} data-after={b.after || undefined}
                  style={{ gridColumn: `${b.a + 1} / ${b.z + 2}`, gridRow: b.row + 1 }} {...look(b.camp.key)}
                >
                  <b>{b.camp.name}</b><small>{daySpan(b.camp.from, b.camp.until)}</small>
                </RowLink>
              ) : null
            })}
            {r.cells.map(c => (
              <div key={c.week} className={s.stack} style={{ gridColumn: c.week + 1, gridRow: `${c.row + 1} / span ${c.items.length}` }}>
                {c.items.map(i => {
                  const row = rows.get(i.key)
                  return row ? (
                    <RowLink key={`${i.key} ${i.day}`} row={row} className={s.item} label={`${row.name}, ${row.co?.name}, ${i.says ?? row.stand.says}, ${shortDay(i.day)}`} data-card={i.card?.id} data-at={i.late ? 'late' : i.sign ? 'soon' : 'turn'} {...look(i.key)}>
                      {i.sign ? <EntrySign sign={i.sign} part={0} /> : <Sign className={s.sign} look={row.stand} part={row.stand.part} />}
                      <b>{row.name}</b>
                      <time dateTime={i.day}>{+i.day.slice(8)}<small> {shortDay(i.day).split(' ')[1]}</small></time>
                    </RowLink>
                  ) : null
                })}
              </div>
            ))}
            {lit && lit.co === r.co.code ? <i className={s.pull} style={{ gridColumn: `${week(lit.from) + 1} / ${week(lit.until) + 2}`, gridRow: `1 / span ${r.lines + 1}` } as CSSProperties} aria-hidden="true" /> : null}
          </div>
        </section>
      ))}
    </>
  )
}
