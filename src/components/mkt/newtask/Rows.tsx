'use client'

import { useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { shortDay } from '@/lib/marketing/board'
import { addStage, asksOf, backStage, cutStage, holds, moveStage, setDays, setName, setWho, setYes, titled, whoOf, type FlowDoc, type PutDoc } from '@/lib/marketing/flow-doc'
import type { FlowPerson } from '@/lib/marketing/flows'
import { daysOf, type OneTask } from '@/lib/marketing/new-task'
import { askSign } from '@/lib/marketing/task-doc'
import { WF_MAX_STAGES } from '@/lib/marketing/workflows'
import { composing, daysList, pasted, whoList } from '../flow/lists'
import Yeses from '../flow/Yeses'
import fl from '../flow/flow.module.css'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import s from './newtask.module.css'

// The stages of a new task, a line each (note 08): Enter makes the next — in an empty one it goes on to what is still missing —
// Backspace in an empty one takes it away (pressed for that, not held down since the last letter), a pasted list is one stage a
// line, a number pulled up or down — or Alt with an arrow — changes the order. One that says anything is taken away with a way
// back. Beside each: what has to be handed in, how many working days, who, who says yes. A day too early is let through: the days
// of the stages that would be past before today stand in red, in the place of how long they take.

const NAME = 60

export default function Rows({ task, people, today, fixed, onDoc, onBuild, onNext, foot }: {
  task: OneTask
  people: readonly FlowPerson[]
  today: string
  /** One of a pack's: its stages are its workflow's, only people, days and approvals are picked. */
  fixed: boolean
  onDoc: PutDoc
  /** Opens a stage in the Builder. */
  onBuild: (at: number) => void
  /** On to whatever is still missing. */
  onNext: () => void
  /** What stands over the last rows at the foot of the window. */
  foot: RefObject<HTMLDivElement | null>
}) {
  const { choose } = useDrop()
  const { doc } = task
  const own = !task.pick && !fixed
  const n = doc.stages.length
  const live = useRef(doc)
  live.current = doc
  const list = useRef<HTMLOListElement>(null)
  const want = useRef<number | null>(null)
  const [held, setHeld] = useState(-1)
  const nameOf = useMemo(() => { const by = new Map(people.map(p => [p.id, p.name])); return (id: string) => by.get(id) ?? '' }, [people])
  const dayOf = daysOf(task)

  /** The line written next, in view over the foot of the window. */
  const settle = () => {
    const el = want.current === null ? null : list.current?.querySelectorAll<HTMLInputElement>('[data-name]')[want.current]
    if (!el) return
    want.current = null
    el.focus({ preventScroll: true })
    el.setSelectionRange?.(el.value.length, el.value.length)
    const box = el.closest<HTMLElement>('[data-mv-scroll]')
    const row = el.closest('li')
    if (!box || !row || !foot.current) return
    const z = row.getBoundingClientRect()
    const low = (z.bottom - foot.current.getBoundingClientRect().top) / (z.width / row.offsetWidth || 1) + 40
    if (low > 0) box.scrollTop += low
  }
  useLayoutEffect(settle)
  const to = (at: number, next?: FlowDoc) => {
    want.current = at
    if (next && next !== doc) onDoc(next)
    else settle()
  }
  /** Taken away; `by`: the keys go on from the one before it. */
  const cut = (i: number, by: boolean) => {
    if (by) want.current = Math.max(0, i - 1)
    onDoc(cutStage(doc, i), holds(doc, i) ? now => backStage(now, doc, doc.stages[i].sid) : undefined)
  }

  const add = (at: number) => {
    const next = doc.stages[at]
    // The one after it, where nothing stands in it yet, is the next.
    if (next && !next.name.trim() && !whoOf(next)) return to(at)
    if (n < WF_MAX_STAGES) to(at, addStage(doc, at))
  }
  const keys = (i: number, name: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (composing(e) || fixed) return
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (name.trim()) add(i + 1)
      else onNext()
    } else if (e.key === 'Backspace' && !name && n > 1) {
      e.preventDefault()
      if (!e.repeat) cut(i, true)
    } else if (step && e.altKey && i + step >= 0 && i + step < n) {
      e.preventDefault()
      to(i + step, moveStage(doc, i, i + step))
    }
  }
  const paste = (i: number, name: string) => (e: ClipboardEvent<HTMLInputElement>) => {
    const lines = fixed ? [] : pasted(e.clipboardData.getData('text'))
    if (!lines.length) return
    e.preventDefault()
    const room = lines.map(x => x.slice(0, NAME))
    // An empty line is the first of them.
    let next = name.trim() ? doc : setName(doc, i, room.shift() ?? '')
    let at = i
    for (const x of room) {
      if (next.stages.length >= WF_MAX_STAGES) break
      next = addStage(next, ++at, x)
    }
    to(at, next)
  }

  const grab = (e: PointerEvent<HTMLElement>, from: number) => {
    if (e.button || fixed || n < 2) return
    e.preventDefault()
    const by = e.currentTarget
    let at = from
    try { by.setPointerCapture(e.pointerId) } catch { /* nothing to hold on to */ }
    const move = (v: globalThis.PointerEvent) => {
      const all = [...(list.current?.querySelectorAll('li') ?? [])]
      const hit = all.findIndex(x => v.clientY < x.getBoundingClientRect().bottom)
      const next = hit < 0 ? all.length - 1 : hit
      if (next === at || next < 0) return
      onDoc(moveStage(live.current, at, next))
      at = next
      setHeld(next)
    }
    const end = () => {
      by.removeEventListener('pointermove', move)
      by.removeEventListener('pointerup', end)
      by.removeEventListener('pointercancel', end)
      setHeld(-1)
    }
    by.addEventListener('pointermove', move)
    by.addEventListener('pointerup', end)
    by.addEventListener('pointercancel', end)
    setHeld(from)
  }

  return (
    <div className={`${s.rows}${own ? ` ${s.own}` : ''}`}>
      <ol aria-label="Stages" ref={list}>
        {doc.stages.map((g, i) => {
          const name = titled(g, i)
          const who = whoOf(g)
          const says = who ? nameOf(who) : ''
          const asks = asksOf(doc, i).filter(a => a.field.type !== 'Note')
          const signs = [...new Set(asks.map(a => askSign(a.field)))].slice(0, 4)
          const hand = `To hand in${asks.length ? `: ${asks.map(a => a.field.label).filter(Boolean).join(', ')}` : ''}`
          const day = dayOf.get(g.sid)
          const past = !!day && day < today
          return (
            // By its place: a row pulled over another keeps the pointer.
            <li key={i} className={i === held ? s.held : undefined}>
              <b className={`${fl.no} ${s.num}`} title={fixed || n < 2 ? undefined : 'Drag to move'} onPointerDown={e => grab(e, i)}>{i + 1}</b>
              <span className={s.name}>
                <input data-name="" type="text" placeholder={`Stage ${i + 1}`} aria-label={`Stage ${i + 1}`} maxLength={NAME} autoComplete="off" readOnly={fixed} title={g.name || undefined} value={g.name}
                  onChange={e => onDoc(setName(doc, i, e.target.value))} onKeyDown={keys(i, g.name)} onPaste={paste(i, g.name)} />
                {fixed ? null : (
                  <button type="button" className={`${s.asks}${signs.length ? '' : ` ${s.asksNone}`}`} title={hand} aria-label={`${hand}, ${name}`} onClick={() => onBuild(i)}>
                    {signs.length ? signs.map(x => <Icon key={x} name={x} />) : <Icon name="file" />}
                  </button>
                )}
              </span>
              <button type="button" className={`${f.choice} ${s.days}${past ? ` ${s.past}` : ''}`} title={past ? `Due ${shortDay(day)}` : 'Days'} aria-label={past ? `${shortDay(day)}, before today: ${g.sla}d for ${name}` : `${g.sla}d for ${name}`} aria-haspopup="listbox"
                onClick={e => choose(e, daysList(g.sla, x => onDoc(setDays(doc, i, x))))}><span>{past ? shortDay(day) : `${g.sla}d`}</span><Icon name="pick" /></button>
              <button type="button" className={`${f.choice} ${s.who}${says ? '' : ` ${fl.none}`}`} data-needs={!says && dayOf.has(g.sid) ? '' : undefined} title={says || 'Assignee'} aria-label={`${says || 'Choose'}, assignee of ${name}`} aria-haspopup="listbox"
                onClick={e => choose(e, whoList(people, who, id => onDoc(setWho(doc, i, id))))}><span>{says || 'Choose'}</span><Icon name="pick" /></button>
              <span className={s.yes}><Yeses stage={g} called={name} people={people} nameOf={nameOf} max={1} put={(k, id) => onDoc(setYes(doc, i, k, id))} /></span>
              {fixed || n < 2 ? null : <button type="button" className={`${f.round} ${s.cut}`} title="Remove" aria-label={`Remove ${name}`} onClick={e => cut(i, e.detail === 0)}><Icon name="x" /></button>}
            </li>
          )
        })}
      </ol>
      {fixed || n >= WF_MAX_STAGES ? null : (
        <button type="button" className={`${fl.addStage} ${s.add}`} onClick={() => add(n)}><b className={fl.no}><Icon name="plus" /></b><span>Stage</span></button>
      )}
    </div>
  )
}
