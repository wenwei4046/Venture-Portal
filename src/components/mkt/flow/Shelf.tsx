'use client'

import { memo, type CSSProperties, type MouseEvent } from 'react'
import { flowSize, titled, whoOf, yesText } from '@/lib/marketing/flow-doc'
import { flowSign, flowStands, NEW_FLOW, type FlowPerson } from '@/lib/marketing/flows'
import { NOBODY } from '@/lib/marketing/task-doc'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { isEdited, type OpenFlow } from './useFlows'
import s from './flow.module.css'

// Builder › Workflow's cards (note 08): what each is, how long it takes, who passes it to whom — a stamp where somebody says
// yes before it goes on, a dashed ring where nobody is named yet.

type People = ReadonlyMap<string, FlowPerson>

const Card = memo(function Card({ flow: w, people }: { flow: OpenFlow; people: People }) {
  const nameOf = (id: string) => people.get(id)?.name ?? ''
  const { stages } = w.doc
  return (
    <>
      <span className={s.icon}><Icon name={flowSign(w)} /></span>
      <button type="button" className={s.called} title={w.name || NEW_FLOW}>{w.name || NEW_FLOW}</button>
      <small>{flowStands({ version: w.version, edited: isEdited(w) })}{flowSize(w.doc)}</small>
      <ol className={s.relay}>
        {stages.map((g, i) => {
          const name = titled(g, i)
          const p = people.get(whoOf(g) ?? '')
          const yes = g.appr.map(l => yesText(l, nameOf))
          const stamped = yes.length > 0 && i < stages.length - 1
          return (
            <li key={g.sid} className={stamped ? s.yes : undefined} title={[name, p?.name ?? (g.who.cands.map(nameOf).filter(Boolean).join(' / ') || NOBODY), ...yes.map(y => `${y} approves`)].join(', ')}>
              {p ? <b className={f.face} style={{ '--hue': p.hue } as CSSProperties} aria-hidden="true">{p.name.charAt(0)}</b> : <b className={s.nobody} aria-hidden="true" />}
              {stamped ? <Icon name="stamp" /> : null}
              <span>{name}</span>
            </li>
          )
        })}
      </ol>
    </>
  )
})

export default function Shelf({ flows, people, more, onOpen }: {
  flows: readonly OpenFlow[]
  people: People
  /** What can be done with one; null: only read. */
  more: ((flow: OpenFlow, e?: { clientX: number; clientY: number }) => DropList) | null
  onOpen: (key: string) => void
}) {
  const { choose, shut } = useDrop()
  const at = (el: Element) => {
    const card = el.closest<HTMLElement>('[data-flow]')
    const flow = card && flows.find(w => w.key === card.dataset.flow)
    return card && flow ? { card, flow } : null
  }
  const menu = useMenu(el => {
    const on = more && at(el)
    // On its name, which the keys go back to.
    return on ? { el: on.card.querySelector<HTMLElement>('button') ?? on.card, list: { ...more(on.flow), end: false } } : null
  })
  const press = (e: MouseEvent<HTMLElement>) => {
    const on = at(e.target as Element)
    // A press that closed a list opens nothing; the dots open theirs.
    if (on && !shut() && !(e.target as Element).closest('[aria-haspopup]')) onOpen(on.flow.key)
  }
  return (
    <div className={s.shelf} {...menu} onClick={press}>
      {flows.map(w => (
        <article key={w.key} className={s.card} data-flow={w.key} aria-label={w.name || NEW_FLOW}>
          <Card flow={w} people={people} />
          {more ? (
            <button type="button" className={`${f.round} ${s.dots}`} title="Edit, duplicate, delete" aria-label={`${w.name || NEW_FLOW}, more`} aria-haspopup="menu" onClick={e => choose(e, more(w, e))}><Icon name="more" /></button>
          ) : null}
        </article>
      ))}
    </div>
  )
}
