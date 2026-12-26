'use client'

import { ASSIGN_ID } from '@/lib/marketing/flow'
import { MAX_YES, yesText } from '@/lib/marketing/flow-doc'
import type { FlowPerson } from '@/lib/marketing/flows'
import type { WfStage } from '@/lib/marketing/workflows'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import { yesList } from './lists'
import s from './flow.module.css'

// Who says yes before a stage goes on, each in their turn: a stamp and a name, changed where it stands; a faint stamp adds one.

export default function Yeses({ stage, called, people, nameOf, on = -1, max = MAX_YES, later = false, put }: {
  stage: WfStage
  /** What the stage is called. */
  called: string
  people: readonly FlowPerson[]
  nameOf: (id: string) => string
  /** The one whose eyes the page beside it shows. */
  on?: number
  /** So many that no more may be added here. */
  max?: number
  /** A workflow may leave who it is to be chosen. */
  later?: boolean
  /** Null: only read. */
  put: ((at: number, id: string | null) => void) | null
}) {
  const { choose } = useDrop()
  const taken = stage.appr.flatMap(l => l.ids)
  return (
    <>
      {stage.appr.map((l, k) => {
        const who = yesText(l, nameOf)
        const look = `${s.ok}${k === on ? ` ${s.okOn}` : ''}`
        const inner = <><Icon name="stamp" /><span>{who}</span></>
        return put ? (
          <button key={k} type="button" className={look} data-needs={l.ids.includes(ASSIGN_ID) ? '' : undefined} title={`${who} approves`} aria-label={`${who} approves ${called}`} aria-haspopup="listbox"
            onClick={e => choose(e, yesList(people, l.ids.length === 1 ? l.ids[0] : '+', id => put(k, id), { taken, later }))}>{inner}</button>
        ) : <span key={k} className={look} title={`${who} approves`}>{inner}</span>
      })}
      {put && stage.appr.length < max ? (
        <button type="button" className={`${s.ok} ${s.okAdd}`} title="Add approval" aria-label={`Add approval, ${called}`} aria-haspopup="listbox"
          onClick={e => choose(e, yesList(people, null, id => { if (id) put(stage.appr.length, id) }, { taken, later }))}><Icon name="stamp" /></button>
      ) : null}
    </>
  )
}
