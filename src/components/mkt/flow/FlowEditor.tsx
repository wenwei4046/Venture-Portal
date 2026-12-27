'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { whoOf, yesText, type FlowDoc, type PutDoc } from '@/lib/marketing/flow-doc'
import { LOOK, type Look } from '@/lib/marketing/flow-preview'
import type { FlowPerson } from '@/lib/marketing/flows'
import type { OptionLists } from '@/lib/marketing/options'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import Preview, { type PreviewTask } from './Preview'
import StageList from './StageList'
import s from './flow.module.css'

// One workflow being built (note 08): its stages at the left, at the right what each person will see, and all of it can be
// changed there. The Builder shows one it keeps — its name, its dots and Save stand over its stages (`head`); New Task shows
// one for that task alone, in its window. On a narrow screen the right side is a page of its own, with a way back.

const NO_LISTS: OptionLists = {}

export default function FlowEditor({ doc, onDoc, head, people, today, task = null, lists = NO_LISTS, later = false, first = null }: {
  doc: FlowDoc
  /** Null: only read. */
  onDoc: PutDoc | null
  /** What stands over its stages. */
  head: ReactNode
  people: readonly FlowPerson[]
  today: string
  task?: PreviewTask | null
  lists?: OptionLists
  /** Who does a stage, or says yes to it, may be left to be chosen. */
  later?: boolean
  /** The stage it opens on, its page in view. */
  first?: number | null
}) {
  const [look, setLook] = useState<Look>(() => ({ ...LOOK, at: first ?? 0 }))
  const [whole, setWhole] = useState(false)
  /** On a narrow screen: the page at the right, not the stages. */
  const [seeing, setSeeing] = useState(first !== null)
  /** Counts the stages just added: the name of each is written next — as of one that is opened without one. */
  const [fresh, setFresh] = useState(() => (first !== null && !doc.stages[first]?.name.trim() ? 1 : 0))
  const root = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const names = useMemo(() => new Map(people.map(p => [p.id, p.name])), [people])
  const nameOf = useCallback((id: string) => names.get(id) ?? '', [names])

  const n = doc.stages.length
  const at = Math.min(look.at, n)
  const cur = doc.stages[at]
  const eye = cur && look.eye < cur.appr.length ? look.eye : -1
  const see = (to: number, by = -1) => setLook(l => ({ ...l, at: to, eye: by }))
  const open = (to: number, isNew = false) => {
    see(to)
    setSeeing(true)
    if (isNew) setFresh(x => x + 1)
  }
  // One side gives its place to the other: it starts at its top, and the keys go with it.
  const side = useRef(seeing)
  useEffect(() => {
    if (side.current === seeing) return
    side.current = seeing
    const left = root.current?.querySelectorAll('section')[seeing ? 0 : 1]
    if (!left || getComputedStyle(left).display !== 'none') return
    const page = left.closest<HTMLElement>('[data-mv-scroll]')
    if (page) page.scrollTop = 0
    if (document.activeElement !== document.body && !left.contains(document.activeElement)) return
    root.current?.querySelector<HTMLElement>(seeing ? '[data-back]' : '[data-stage] [aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [seeing])

  // Where it has the screen to itself it is a layer over the stages: Esc and the phone's Back lead to them.
  const [alone, setAlone] = useState(false)
  useEffect(() => {
    const left = root.current?.querySelector('section')
    setAlone(seeing && !!left && getComputedStyle(left).display === 'none')
  }, [seeing])
  useEscape(alone, () => setSeeing(false))

  const who = cur && (nameOf(whoOf(cur) ?? '') || cur.who.cands.map(nameOf).filter(Boolean).join(', ') || 'Assignee')
  return (
    <div className={`${s.editor}${seeing ? ` ${s.looking}` : ''}`} ref={root} data-looking={seeing || undefined}>
      <div className={s.two}>
        <section className={s.left} aria-label="Stages">
          <div className={s.head}>{head}</div>
          <div className={s.pane}><StageList doc={doc} onDoc={onDoc} people={people} nameOf={nameOf} at={at} eye={eye} later={later} onOpen={open} onSee={see} /></div>
        </section>
        <section className={s.right} aria-label="What the person sees">
          <div className={s.head}>
            <button type="button" className={`${f.round} ${s.back}`} data-back="" title="Stages" aria-label="Back to the stages" onClick={() => setSeeing(false)}><Icon name="left" /></button>
            <span className={s.eye} title="What this person sees"><Icon name="eye" /></span>
            <div className={`${f.seg} ${f.words} ${s.eyes}`} role="group" aria-label="What this person sees">
              {cur ? (
                <>
                  <button type="button" title={who} aria-pressed={eye < 0} onClick={() => see(at)}><span>{who}</span></button>
                  {cur.appr.map((l, k) => {
                    const yes = yesText(l, nameOf)
                    return <button key={k} type="button" title={yes} aria-pressed={eye === k} onClick={() => see(at, k)}><Icon name="stamp" /><span>{yes}</span></button>
                  })}
                </>
              ) : <button type="button" aria-pressed="true"><span>Everyone</span></button>}
            </div>
            <div className={`${f.seg} ${f.words} ${s.views}`} role="group" aria-label="Preview">
              <button type="button" aria-pressed={!whole} onClick={() => setWhole(false)}>Stage</button>
              <button type="button" aria-pressed={whole} onClick={() => setWhole(true)}>Full page</button>
            </div>
          </div>
          <div className={s.pane} ref={pane}>
            <Preview doc={doc} onDoc={onDoc} look={{ ...look, at, eye }} onLook={setLook} whole={whole} nameOf={nameOf} mates={people} today={today} task={task} lists={lists} fresh={fresh} pane={pane} />
          </div>
        </section>
      </div>
    </div>
  )
}
