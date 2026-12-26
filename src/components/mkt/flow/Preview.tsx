'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { shortDay } from '@/lib/marketing/board'
import { setName, type FlowDoc } from '@/lib/marketing/flow-doc'
import { lookOn, previewDoc, type Look } from '@/lib/marketing/flow-preview'
import type { OptionLists } from '@/lib/marketing/options'
import type { MktMate } from '@/lib/marketing/work-list'
import CoMark from '../frame/CoMark'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { State } from '../frame/State'
import Stage, { Mark } from '../task/Stage'
import t from '../task/page.module.css'
import Asks from './Asks'
import s from './flow.module.css'

// What each person of a workflow will see (note 08): the page of a task started from it, at the stage chosen, through the eyes
// of whoever does it or of whoever says yes — one stage, or the whole page. It is the task page itself, and everything on it
// can be changed there: the stage's name, what it asks for. Its buttons work: sent on, approved or sent back, the next
// person's page comes up. None of that is kept.

export interface PreviewTask {
  co: { code: string; name: string } | null
  name: string
  brief: string
}

/** What stands above a stage that is brought into view. */
const OVER = 16

export default function Preview({ doc, onDoc, look, onLook, whole, nameOf, mates, today, task, lists, fresh, pane }: {
  doc: FlowDoc
  /** Null: only read. */
  onDoc: ((next: FlowDoc) => void) | null
  look: Look
  onLook: (next: Look) => void
  /** Every stage, not the chosen one alone. */
  whole: boolean
  nameOf: (id: string) => string
  mates: readonly MktMate[]
  today: string
  /** The task it is made for; none in the Builder. */
  task: PreviewTask | null
  lists: OptionLists
  /** Changes when a stage was just added: its name is written next. */
  fresh: number
  /** What scrolls it, where it has a side of its own. */
  pane: RefObject<HTMLDivElement | null>
}) {
  const view = previewDoc(doc, look, nameOf, today, task)
  const [asking, setAsking] = useState(false)
  const [why, setWhy] = useState('')
  const name = useRef<HTMLInputElement>(null)
  const whyBox = useRef<HTMLTextAreaElement>(null)
  const secs = useRef(new Map<number, HTMLElement>())
  const cur = doc.stages[view.at]
  const over = !cur

  useEffect(() => { if (asking) whyBox.current?.focus({ preventScroll: true }) }, [asking])
  const wrote = useRef(0)
  useEffect(() => {
    if (!fresh || wrote.current === fresh) return
    wrote.current = fresh
    name.current?.focus({ preventScroll: true })
  }, [fresh])

  // Another stage, or another pair of eyes: it starts at the top of its stage, and the keys go with it.
  const was = useRef(view.key)
  useEffect(() => {
    if (was.current === view.key) return
    was.current = view.key
    setAsking(false)
    setWhy('')
    // On a narrow screen the page it is on scrolls, not its own pane.
    const box = [pane.current, pane.current?.closest<HTMLElement>('[data-mv-scroll]')].find(x => x && x.scrollHeight > x.clientHeight + 1)
    const el = secs.current.get(view.at)
    if (!el) return
    if (document.activeElement === document.body) el.focus({ preventScroll: true })
    if (!box) return
    if (!view.at) return box.scrollTo?.({ top: 0 })
    const a = el.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const k = b.height / box.offsetHeight || 1
    const y = (a.top - b.top) / k
    if (y < OVER || y + a.height / k > box.clientHeight - 12) box.scrollTo?.({ top: box.scrollTop + y - OVER })
  }, [view.key, view.at, pane])

  const go = (at: number) => onLook({ ...look, at, eye: -1 })
  const press = () => {
    if (!cur) return
    if (asking) return onLook({ ...look, at: view.at, eye: -1, back: { sid: cur.sid, who: view.stages[view.at].log.find(l => l.look === 'now')?.who ?? '', why: why.trim() } })
    onLook(lookOn(doc, { ...look, at: view.at, eye: view.sent ? look.eye : -1 }))
  }
  const box = (i: number) => (el: HTMLElement | null) => { if (el) secs.current.set(i, el); else secs.current.delete(i) }

  return (
    <article className={`${t.task} ${s.page}`}>
      <header className={t.head}>
        {task?.co ? <CoMark co={task.co} className={t.logo} /> : null}
        <i aria-hidden="true" />
        <State stand={view.stand} />
      </header>
      <div className={t.top}>
        <h2 className={view.name ? undefined : s.unnamed}>{view.name || 'Task name'}</h2>
        {view.due ? <span className={t.due} title="Due"><Icon name="date" />{shortDay(view.due)}</span> : null}
      </div>
      {view.brief ? <p className={t.brief}>{view.brief}</p> : null}
      <ol className={t.parts} aria-label="Progress">
        {view.stages.map((g, i) => (
          <li key={g.sid} className={g.at === 'done' ? t.partDone : g.at === 'now' ? `${t.partNow}${view.sent ? ` ${t.partAsk}` : ''}` : undefined} aria-current={g.at === 'now' ? 'step' : undefined}>
            <button type="button" title={g.name} onClick={() => go(i)}><Mark n={i + 1} done={g.at === 'done'} /><span>{g.name}</span></button>
          </li>
        ))}
      </ol>
      <div className={`${t.track}${whole ? '' : ` ${s.one}`}`}>
        {view.stages.map((g, i) => {
          const here = g.at === 'now'
          const does = here && !view.sent
          return (
            <Stage
              key={g.sid} stage={g} doc={view} box={box(i)} look={here ? s.here : s.goes} onGo={here ? undefined : () => go(i)}
              title={does && onDoc ? <input ref={name} className={s.stageName} placeholder="Stage name" aria-label="Stage name" maxLength={80} value={doc.stages[i].name} onChange={e => onDoc(setName(doc, i, e.target.value))} /> : undefined}
              fields={does ? <Asks key={g.sid} doc={doc} onDoc={onDoc} at={i} said={look.said[doc.stages[i].sid]} onSaid={work => onLook({ ...look, said: { ...look.said, [doc.stages[i].sid]: work } })} mates={mates} today={today} lists={lists} /> : null}
              extraOf={() => []} onWho={() => undefined} onDue={() => undefined} onLine={() => null}
              foot={here ? (
                <>
                  {asking ? <textarea ref={whyBox} className={`${t.ans} ${t.why}`} placeholder="What should change?" aria-label="What should change?" maxLength={1000} value={why} onChange={e => setWhy(e.target.value)} /> : null}
                  <div className={t.foot}>
                    <i />
                    {view.sent ? <button type="button" className={`${f.btn} ${t.plain}`} onClick={() => { setAsking(a => !a); setWhy('') }}>{asking ? 'Cancel' : 'Ask for changes'}</button> : null}
                    <button type="button" className={`${f.btn} ${f.dark} ${t.go}`} disabled={asking && !why.trim()} onClick={press}>
                      {view.go.stamp && !asking ? <Icon name="stamp" /> : null}{asking ? 'Send back' : view.go.says}
                    </button>
                  </div>
                </>
              ) : null}
            />
          )
        })}
        <div className={`${t.sec} ${t.end} ${s.last}${over ? ` ${t.done}` : ''}`} ref={box(doc.stages.length)} tabIndex={-1}>
          <b className={t.mark}>{over ? <Icon name="check" /> : null}</b><h3>Done</h3>
          <div className={t.by}>{over ? <><span /><button type="button" className={`${f.btn} ${t.plain}`} onClick={() => go(0)}>Start again</button></> : null}</div>
        </div>
      </div>
    </article>
  )
}
