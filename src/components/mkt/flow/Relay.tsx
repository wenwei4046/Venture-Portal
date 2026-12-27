import type { CSSProperties } from 'react'
import { titled, whoOf, yesText } from '@/lib/marketing/flow-doc'
import type { FlowPerson } from '@/lib/marketing/flows'
import { NOBODY } from '@/lib/marketing/task-doc'
import type { WfStage } from '@/lib/marketing/workflows'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import s from './flow.module.css'

/** Who passes it to whom: a face a stage, a stamp where somebody says yes before it goes on, a dashed ring where nobody is named yet.
 * `names`: each stage's name under it. */
export default function Relay({ stages, people, names = false, look = '' }: { stages: readonly WfStage[]; people: ReadonlyMap<string, FlowPerson>; names?: boolean; look?: string }) {
  const nameOf = (id: string) => people.get(id)?.name ?? ''
  return (
    <ol className={`${s.relay} ${look}`}>
      {stages.map((g, i) => {
        const name = titled(g, i)
        const p = people.get(whoOf(g) ?? '')
        const yes = g.appr.map(l => yesText(l, nameOf))
        const stamped = yes.length > 0 && i < stages.length - 1
        const says = [name, p?.name ?? (g.who.cands.map(nameOf).filter(Boolean).join(' / ') || NOBODY), ...yes.map(y => `${y} approves`)].join(', ')
        return (
          <li key={g.sid} className={stamped ? s.yes : undefined} {...(names ? { title: says } : { 'aria-label': says })}>
            {p ? <b className={f.face} style={{ '--hue': p.hue } as CSSProperties} aria-hidden="true">{p.name.charAt(0)}</b> : <b className={s.nobody} aria-hidden="true" />}
            {stamped ? <Icon name="stamp" /> : null}
            {names ? <span>{name}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}
