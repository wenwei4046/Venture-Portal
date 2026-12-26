'use client'

import Link from 'next/link'
import { memo, type CSSProperties } from 'react'
import type { TurnKind, WeekColumn, WeekRow } from '@/lib/marketing/space-lanes'
import CoMark from '../frame/CoMark'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './space.module.css'

// By week (note 02): the month's weeks side by side, this one on black, each a list going down — what is still to do, then what
// this person finished: one line a stage they took. All of a week done: a green tick. On a phone a week folds, this one open.

/** Where one of the stages stands, as its lane's tasks wear it. */
function Sign({ kind, part, says }: { kind: TurnKind; part: number; says: string }) {
  const it = { role: 'img', 'aria-label': says }
  if (kind === 'todo') return <i className={f.empty} {...it} />
  if (kind === 'way') return <i className={f.ring} style={{ '--p': `${part}%` } as CSSProperties} {...it} />
  if (kind === 'done') return <i className={f.disc} {...it}><Icon name="check" /></i>
  return <><Icon name={kind === 'back' ? 'back' : kind === 'later' ? 'glass' : 'stamp'} /><span className="sr-only">{says}</span></>
}

const Line = memo(function Line({ r, on, fresh }: { r: WeekRow; on: boolean; fresh: boolean }) {
  const { t, kind } = r.turn
  return (
    <Link href={t.row.href} prefetch={false} className={s.week} data-row={t.row.key} data-spot={r.key} data-was={kind === 'done' || undefined} data-on={on || undefined} data-fresh={fresh || undefined}>
      <CoMark co={t.row.co ?? { code: '', name: 'Marketing' }} className={s.mark} />
      <strong>{t.row.name}</strong>
      <span title={r.sign} data-kind={kind}><Sign kind={kind} part={t.row.stand.part} says={r.sign} /><span>{r.stage}</span></span>
      <time title={r.says || undefined} data-tone={r.late ? 'late' : undefined}>{r.late ? <Icon name="late" /> : null}{r.day}</time>
    </Link>
  )
})

export default function Weeks({ weeks, on, fresh, opened, onFold }: {
  weeks: readonly WeekColumn[]
  on: string | null
  fresh: string
  opened: (w: WeekColumn) => boolean
  onFold: (w: WeekColumn) => void
}) {
  return (
    <div className={s.weeks}>
      {weeks.map(w => {
        const free = !w.todo.length && !w.done.length
        const open = opened(w)
        return (
          <section key={w.from} className={s.weekCol} aria-label={`${w.name}, ${w.range}`} data-shut={(!free && !open) || undefined} data-free={free || undefined}>
            <h2 className={s.label}>
              <b className={w.here ? s.now : undefined}>{w.name}</b>
              {w.todo.length ? <span title={`${w.todo.length} to do`}>{w.todo.length}</span> : null}
              {!w.todo.length && w.done.length ? <i className={f.disc} role="img" aria-label="All done" title="All done"><Icon name="check" /></i> : null}
              <small>{w.range}</small>
              {w.late ? <em title={`${w.late} late`}><Icon name="late" />{w.late}</em> : null}
              {free ? null : <button type="button" className={s.fold} aria-label={w.name} aria-expanded={open} onClick={() => onFold(w)}><Icon name="right" /></button>}
            </h2>
            <div className={s.parts}>
              {free ? <div className={s.empty} /> : [{ name: 'To do', rows: w.todo }, { name: 'Done', rows: w.done, done: true }].map(g => (
                <div key={g.name} className={s.section} data-done={g.done}>
                  <h3>{g.name}<small>{g.rows.length}</small></h3>
                  {g.rows.length ? <div className={s.sheet}>{g.rows.map(r => <Line key={r.key} r={r} on={r.turn.t.row.key === on} fresh={r.turn.t.row.key === fresh} />)}</div> : null}
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
