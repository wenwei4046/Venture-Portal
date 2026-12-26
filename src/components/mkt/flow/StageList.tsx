'use client'

import { useRef, type MouseEvent } from 'react'
import { addStage, backStage, copyStage, cutStage, flowDays, holds, moveStage, setDays, setWho, setYes, titled, whoOf, type FlowDoc, type PutDoc } from '@/lib/marketing/flow-doc'
import type { FlowPerson } from '@/lib/marketing/flows'
import { WF_MAX_STAGES } from '@/lib/marketing/workflows'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { daysList, whoList } from './lists'
import Yeses from './Yeses'
import s from './flow.module.css'

// A workflow's stages from top to bottom (note 08): its number, its name, who, how many working days; between two of them who
// says yes. A press on one shows its page at the right; the dots — or a right click — move it, copy it, take it out.

export default function StageList({ doc, onDoc, people, nameOf, at, eye, later, onOpen, onSee }: {
  doc: FlowDoc
  /** Null: only read. */
  onDoc: PutDoc | null
  people: readonly FlowPerson[]
  nameOf: (id: string) => string
  /** The stage whose page is shown; one past the last: the task is done. */
  at: number
  eye: number
  later: boolean
  /** Shows a stage's page; `fresh`: just added, its name is to be written. */
  onOpen: (at: number, fresh?: boolean) => void
  /** …while the page beside it stays as it is, on a narrow screen. */
  onSee: (at: number) => void
}) {
  const { choose } = useDrop()
  const list = useRef<HTMLOListElement>(null)
  const last = doc.stages.length - 1
  const full = doc.stages.length >= WF_MAX_STAGES

  const more = (i: number): DropList => {
    const put = (next: FlowDoc, to: number) => { onDoc?.(next); onSee(to) }
    return {
      label: titled(doc.stages[i], i), end: true,
      items: [
        { name: 'Move up', icon: 'mup', off: i === 0, do: () => put(moveStage(doc, i, i - 1), i - 1) },
        { name: 'Move down', icon: 'mdown', off: i === last, do: () => put(moveStage(doc, i, i + 1), i + 1) },
        { name: 'Duplicate', icon: 'copy', off: full, do: () => put(copyStage(doc, i), i + 1) },
        {
          name: 'Delete', icon: 'trash', gap: true, off: last === 0,
          do: () => {
            onDoc?.(cutStage(doc, i), holds(doc, i) ? now => backStage(now, doc, doc.stages[i].sid) : undefined)
            onSee(Math.max(0, i === last ? i - 1 : i))
            // Its dots went with it: the keys go on from the stage that took its place.
            requestAnimationFrame(() => { if (document.activeElement === document.body) list.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true }) })
          },
        },
      ],
    }
  }
  const menu = useMenu(el => {
    const row = el.closest<HTMLElement>('[data-stage]')
    // On its name, which the keys go back to.
    return row && onDoc ? { el: row.querySelector<HTMLElement>('button') ?? row, list: more(Number(row.dataset.stage)) } : null
  })
  const press = (e: MouseEvent<HTMLElement>) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-stage]')
    if (row && !(e.target as Element).closest('[aria-haspopup]')) onOpen(Number(row.dataset.stage))
  }

  return (
    <>
      <ol className={s.flow} ref={list} onClick={press} {...menu}>
        {doc.stages.map((g, i) => {
          const name = titled(g, i)
          const who = whoOf(g)
          const says = who ? nameOf(who) || '–' : g.who.cands.map(nameOf).filter(Boolean).join(', ')
          return (
            <li key={g.sid}>
              <div className={`${s.row}${i === at ? ` ${s.on}` : ''}`} data-stage={i}>
                <b className={s.no}>{i + 1}</b>
                <button type="button" className={s.stage} title={name} aria-pressed={i === at}>{name}</button>
                {onDoc ? (
                  <>
                    <button type="button" className={`${f.choice} ${s.who}${says ? '' : ` ${s.none}`}`} title="Assignee" aria-label={`${says || 'Choose'}, assignee of ${name}`} aria-haspopup="listbox"
                      onClick={e => choose(e, whoList(people, says && !who ? '+' : who, id => onDoc(setWho(doc, i, id)), later))}><span>{says || 'Choose'}</span><Icon name="pick" /></button>
                    <button type="button" className={`${f.choice} ${s.days}`} title="Days" aria-label={`${g.sla}d for ${name}`} aria-haspopup="listbox"
                      onClick={e => choose(e, daysList(g.sla, n => onDoc(setDays(doc, i, n)), true))}><span>{g.sla}d</span></button>
                    <button type="button" className={`${f.round} ${s.more}`} title="Move, duplicate, delete" aria-label={`${name}, more`} aria-haspopup="menu" onClick={e => choose(e, more(i))}><Icon name="more" /></button>
                  </>
                ) : <><span className={s.none}>{says || '–'}</span><span className={s.days}>{g.sla}d</span></>}
              </div>
              <div className={s.gate}>
                <Yeses stage={g} called={name} people={people} nameOf={nameOf} on={i === at ? eye : -1} later={later}
                  put={onDoc && ((k, id) => { onDoc(setYes(doc, i, k, id)); if (i === at) onSee(i) })} />
              </div>
            </li>
          )
        })}
      </ol>
      {onDoc && !full ? (
        <>
          <button type="button" className={s.addStage} onClick={() => { onDoc(addStage(doc, doc.stages.length)); onOpen(doc.stages.length, true) }}>
            <b className={s.no}><Icon name="plus" /></b><span>Stage</span>
          </button>
          <div className={`${s.gate} ${s.gateEnd}`} aria-hidden="true" />
        </>
      ) : null}
      <div className={`${s.end}${at > last ? ` ${s.on}` : ''}`}><i className={s.tick} aria-hidden="true"><Icon name="check" /></i><span>Done</span><b>{flowDays(doc)}d</b></div>
    </>
  )
}
