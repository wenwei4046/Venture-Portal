import type { Ref } from 'react'
import type { WorkRow } from '@/lib/marketing/work-list'
import { fileRoute } from '@/lib/storage/browser'
import { Icon } from '../frame/icons'
import { Sign } from '../frame/State'
import { LookHead } from './AuditLook'
import s from './work.module.css'

// What a campaign is, beside the pointer (note 10): its pictures, how long, what about, on what, what the customer gets and what is
// being done for it — and what minutes say: what was decided, who does what. Placed by usePeek, as a task's audit trail is.

/** Whether there is something to tell of a row this way. */
export const hasLook = (row: WorkRow) => !!row.camp || row.gist.length > 0

export default function CampLook({ box, row, named }: { box: Ref<HTMLDivElement>; row: WorkRow; named?: boolean }) {
  const pics = row.camp?.pics ?? []
  const gist = row.camp?.gist ?? row.gist
  return (
    <div className={s.look} ref={box} role="tooltip" aria-label={`${row.name}, ${row.camp ? 'campaign' : 'minutes'}`} style={{ visibility: 'hidden' }}>
      <ol className={`${s.trail} ${s.gist}`}>
        {named ? <LookHead row={row} /> : null}
        {pics.length ? (
          <li className={s.pics}>
            {/* eslint-disable-next-line @next/next/no-img-element -- its small pictures, signed as they are read */}
            {pics.map(p => <img key={p} src={fileRoute('marketing', p)} alt="" />)}
          </li>
        ) : null}
        {gist.map((l, i) => (
          <li key={i} className={s.step}>
            {l.sign ? <Sign className={l.sign.sign === 'empty' ? s.notYet : undefined} look={{ ...l.sign, tone: 'grey' }} part={l.part} /> : <span>{l.icon ? <Icon name={l.icon} /> : null}</span>}
            <span>{l.name}</span>
            <span>{l.who}</span>
            <span>{l.when}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
