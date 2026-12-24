'use client'

import { Fragment } from 'react'
import { MONTH_SHORT } from '@/lib/marketing/board'
import type { CalEvent } from '@/lib/marketing/calendar'
import { boardWeeks, byKind, daysOf, inWeek, KINDS, weekRange } from '@/lib/marketing/plan-weeks'
import Sea from './Sea'
import { KindCards } from './WeekTodo'
import s from './weeks.module.css'

// InHub's Board: week by kind of work — the end of last month, this month, the start of the next. A week that is over
// and holds nothing is one thin line; the week it is now stands in yellow.

const GROUP = { last: 'Last month', this: 'This month', next: 'Next month' } as const

export default function WeekBoard({ month, today, events, days }: { month: string; today: string; events: CalEvent[]; days: Record<string, number> }) {
  const rows = boardWeeks(month).map(r => ({ ...r, kinds: byKind(events.filter(e => inWeek(e, r.week))) }))
  const cols = KINDS.filter(k => k.always || rows.some(r => r.kinds.some(x => x.kind.key === k.key)))
  // "This month" is the office's; another month says only its name.
  const isNow = today.slice(0, 7) === month.slice(0, 7) || rows.some(r => r.group === 'this' && today >= r.week.monday && today <= r.week.sunday)
  return (
    <div className={s.box}>
      <Sea />
      <div className={s.wrap} data-wide="">
        <table className={s.mx} style={{ minWidth: 78 + cols.length * 167 }}>
          <thead><tr><th scope="col">Week</th>{cols.map(k => <th key={k.key} scope="col">{k.name}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const w = r.week
              const now = today >= w.monday && today <= w.sunday
              const gone = w.sunday < today && !r.kinds.length
              return (
                <Fragment key={w.monday}>
                  {i && rows[i - 1].group === r.group ? null : (
                    <tr className={`${s.grp}${r.group === 'this' ? ` ${s.grpThis}` : ''}`}>
                      <td colSpan={cols.length + 1}>{isNow ? `${GROUP[r.group]} · ` : ''}{MONTH_SHORT[+w.month.slice(5, 7) - 1]} {w.month.slice(0, 4)}</td>
                    </tr>
                  )}
                  <tr className={[now ? s.now : '', r.group === 'this' ? '' : s.other, gone ? s.gone : ''].filter(Boolean).join(' ') || undefined} data-drop="" data-week={w.monday} aria-current={now ? 'date' : undefined}>
                    <th scope="row">W{w.n}<span className={s.range}>{weekRange(w)}</span></th>
                    {cols.map(k => {
                      const l = r.kinds.find(x => x.kind.key === k.key)?.events ?? []
                      const d = daysOf(l, days)
                      return (
                        <td key={k.key}>
                          <div className={s.dsum}>{d ? <><b>{d}</b> day{d === 1 ? '' : 's'}</> : null}</div>
                          <KindCards kind={k} events={l} days={days} />
                        </td>
                      )
                    })}
                  </tr>
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
