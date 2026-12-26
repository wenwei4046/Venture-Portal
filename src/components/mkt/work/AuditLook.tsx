import type { Ref } from 'react'
import type { StandLook } from '@/lib/marketing/stand'
import type { WorkRow } from '@/lib/marketing/work-list'
import { Sign, State } from '../frame/State'
import s from './work.module.css'

// A row's audit trail beside the pointer (note 05): each stage, who has it and when — the one it is at on blue, what came
// back with why. Placed by usePeek.

const DONE: StandLook = { says: 'Done', sign: 'tick', tone: 'done' }
const NEXT: StandLook = { says: 'Not started', sign: 'empty', tone: 'grey' }

export default function AuditLook({ box, row }: { box: Ref<HTMLDivElement>; row: WorkRow }) {
  return (
    <div className={s.look} ref={box} role="tooltip" aria-label={`${row.name}, Audit Trail`} style={{ visibility: 'hidden' }}>
      <ol className={s.trail}>
        {row.steps.map((p, i) => (
          <li key={i} className={`${s.step} ${s[p.at]}`} aria-current={p.at === 'now' ? 'step' : undefined}>
            <Sign look={p.at === 'done' ? DONE : p.at === 'now' ? row.stand.own : NEXT} part={row.stand.part} />
            <span>{p.name}</span>
            <span>{p.who}</span>
            {p.late ? <State className={s.late} stand={{ says: p.when, sign: 'late', tone: 'late', part: 0 }} /> : <span>{p.when}</span>}
            {p.why ? <q className={s.why}>{p.why}</q> : null}
          </li>
        ))}
      </ol>
    </div>
  )
}
