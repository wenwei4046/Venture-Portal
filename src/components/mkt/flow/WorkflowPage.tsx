'use client'

import { memo, useCallback, useMemo } from 'react'
import { FLOW_ICONS, flowDays, flowSize, type PutDoc } from '@/lib/marketing/flow-doc'
import { flowSign, flowStands, flowWords, NEW_FLOW, type Flow, type FlowPerson } from '@/lib/marketing/flows'
import type { OptionLists } from '@/lib/marketing/options'
import { Icon } from '../frame/icons'
import { useNewTask } from '../newtask/open'
import BuilderTab, { type Words } from './BuilderTab'
import FlowEditor from './FlowEditor'
import Relay from './Relay'
import { FLOWS, type OpenFlow } from './useFlows'
import s from './flow.module.css'

// Builder › Workflow (Marketing View v2, 2026-12-27 — note 08): a card a workflow — what it is, how long it takes, who passes it to
// whom; opened, its stages stand at the left, at the right what each person will see. Only what is saved is offered in New Task.

const WORDS: Words = { fresh: NEW_FLOW, one: 'Workflow', many: 'workflows', dots: 'Edit, duplicate, delete' }

export default function WorkflowPage({ flows, people, today, lists, edit }: {
  flows: readonly Flow[]
  people: readonly FlowPerson[]
  today: string
  /** The options the group shares: a choice that names one shows them. */
  lists: OptionLists
  /** Viewing as somebody, it is only read. */
  edit: boolean
}) {
  const newTask = useNewTask()
  const named = useMemo(() => new Map(people.map(p => [p.id, p])), [people])
  const nameOf = useCallback((id: string) => named.get(id)?.name ?? '', [named])
  return (
    <BuilderTab
      kind={FLOWS} sent={flows} edit={edit} page="/marketing/workflows" param="w" words={WORDS} longest={60}
      sign={flowSign} note={w => `${flowDays(w.doc)}d`} finds={w => flowWords(w, nameOf)} stays={w => (w.inUse ? 'In use' : null)}
      card={(w, edited) => <Card flow={w} edited={edited} people={named} />}
      onCard={(w, { edit: opens, copy, cut }, at) => [{ name: 'New Task', icon: 'plus', off: !w.version, do: () => newTask({ flow: w.id }, at) }, opens, copy, cut]}
      onOpen={(w, { rename, copy, undo, cut }, put) => [
        rename,
        { name: 'Icon', icon: flowSign(w), do: next => next({ label: 'Icon', now: flowSign(w), pick: icon => put({ icon }), items: FLOW_ICONS.map(x => ({ v: x.icon, name: x.name, icon: x.icon })) }) },
        copy, undo, cut,
      ]}
    >
      {(w, { head, put, say }) => {
        const onDoc: PutDoc = (doc, back) => {
          put?.({ doc })
          if (back) say('Removed', () => put?.(now => ({ doc: back(now.doc) })))
        }
        return <FlowEditor key={w.id} doc={w.doc} onDoc={put ? onDoc : null} head={head} people={people} today={today} lists={lists} later />
      }}
    </BuilderTab>
  )
}

const Card = memo(function Card({ flow: w, edited, people }: { flow: OpenFlow; edited: boolean; people: ReadonlyMap<string, FlowPerson> }) {
  const name = w.name || NEW_FLOW
  return (
    <>
      <span className={s.icon}><Icon name={flowSign(w)} /></span>
      <button type="button" className={s.called} title={name}>{name}</button>
      <small>{flowStands({ version: w.version, edited })}{flowSize(w.doc)}</small>
      <Relay stages={w.doc.stages} people={people} names />
    </>
  )
})
