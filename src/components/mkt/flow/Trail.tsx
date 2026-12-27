import { titled, whoOf, yesText } from '@/lib/marketing/flow-doc'
import { NOBODY } from '@/lib/marketing/task-doc'
import type { WfStage } from '@/lib/marketing/workflows'
import { Icon } from '../frame/icons'
import s from './flow.module.css'

/** A workflow pointed at (`.peek`): its stages, how long each, who does it and who says yes. `more`: what else a stage says of itself. */
export default function Trail({ stages, nameOf, more }: { stages: readonly WfStage[]; nameOf: (id: string) => string; more?: (i: number) => string[] }) {
  return (
    <ol>
      {stages.map((g, i) => {
        const yes = g.appr.map(l => yesText(l, nameOf)).join(', ')
        return (
          <li key={g.sid}>
            <b className={s.no}>{i + 1}</b>
            <span className={s.peekName}><b>{titled(g, i)}</b><small>{[`${g.sla}d`, ...(more?.(i) ?? [])].join(' · ')}</small></span>
            <span>{nameOf(whoOf(g) ?? '') || NOBODY}</span>
            {yes ? <span className={s.peekYes} title={yes}><Icon name="stamp" />{yes}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}
