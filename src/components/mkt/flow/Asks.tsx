'use client'

import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { addAsk, askKind, asksOf, backAsk, bareAsk, cutAsk, formOf, guessKind, NAME_MAX, setAskKind, setAskName, type AskKind, type FlowDoc, type PutDoc } from '@/lib/marketing/flow-doc'
import type { OptionLists } from '@/lib/marketing/options'
import { askSign } from '@/lib/marketing/task-doc'
import { EMPTY_WORK, tableRows, type FormField, type StageWork } from '@/lib/marketing/tasks'
import type { MktMate } from '@/lib/marketing/work-list'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import CanvasBlock from '../task/CanvasBlock'
import { Answer, type FieldHelp } from '../task/Fields'
import type { Answer as Said, Work } from '../task/useWork'
import t from '../task/page.module.css'
import GridEdit from './GridEdit'
import { composing, kindList, pasted } from './lists'
import s from './flow.module.css'

// What a stage asks for, on the page its person gets (note 08): a line for each, its kind and its words changed where they
// stand — Enter makes the next, Backspace on an empty one takes it away (pressed for that, not held down since the last letter), a
// pasted list is one line each. One that says anything is taken away with a way back. What kind a new line is, its own words say,
// until somebody picks one. Under each stands what they will fill in, and it works: nothing typed there is kept.

const ADD: Partial<Record<ReturnType<typeof askSign>, string>> = { photo: 'Add photo', video: 'Add video or link' }

export default function Asks({ doc, onDoc, at, said, onSaid, mates, today, lists }: {
  doc: FlowDoc
  /** Null: only read. */
  onDoc: PutDoc | null
  at: number
  /** What stands in them while the page is looked at. */
  said: StageWork | undefined
  onSaid: (work: StageWork) => void
  mates: readonly MktMate[]
  today: string
  lists: OptionLists
}) {
  const { choose } = useDrop()
  const box = useRef<HTMLDivElement>(null)
  const want = useRef<string | null>(null)
  // Made here, and nobody has said yet what kind they are.
  const guessed = useRef(new Set<string>())
  const [table, setTable] = useState<string | null>(null)
  useEffect(() => {
    const to = want.current && box.current?.querySelector<HTMLElement>(`[data-ask="${want.current}"] input`)
    if (!to) return
    want.current = null
    to.focus({ preventScroll: true })
    to.closest('[data-ask]')?.scrollIntoView?.({ block: 'nearest' })
  })

  const { sid } = doc.stages[at]
  const asks = asksOf(doc, at)
  const form = formOf(doc, at)
  const now = said ?? EMPTY_WORK
  const answer = (label: string, v: Said | null) => {
    const vals = { ...now.vals }
    if (v === null) delete vals[label]
    else vals[label] = v
    onSaid({ ...now, vals })
  }
  const work: Work = { now, answer, note: () => undefined, link: () => undefined, flush: async () => true, send: () => undefined, pick: () => undefined, drop: () => undefined, sending: {}, clash: {}, settle: () => undefined }
  const help: FieldHelp = { co: null, mates, today, lists, onList: () => undefined, extraOf: () => [], say: () => undefined }

  /** Lines made after the one named, or at the end; the last of them is written next. */
  const make = (after: string | null, names: readonly string[], base = doc) => {
    let next = base
    let last = after
    for (const name of names) {
      const made = addAsk(next, at, name, last, guessKind(name))
      if (made.doc === next) break
      next = made.doc
      last = made.id
      guessed.current.add(made.id)
      want.current = made.id
    }
    onDoc?.(next)
  }
  const cut = (id: string, to: string | null) => {
    want.current = to
    const x = asks.find(a => a.field.id === id)?.field
    onDoc?.(cutAsk(doc, id), x && !bareAsk(x) ? now => backAsk(now, doc, id) : undefined)
  }
  /** The line the keys go on from, once this one is gone. */
  const near = (k: number) => asks[k - 1]?.field.id ?? asks[k + 1]?.field.id ?? null
  const rename = (id: string, name: string) => {
    let next = setAskName(doc, id, name)
    if (guessed.current.has(id)) next = setAskKind(next, id, guessKind(name))
    onDoc?.(next)
  }
  const pick = (id: string, was: AskKind | null, to: AskKind, label: string) => {
    guessed.current.delete(id)
    if (was === to) return
    answer(label, null)
    onDoc?.(setAskKind(doc, id, to))
    if (to === 'table') setTable(id)
  }
  const keys = (id: string, k: number, label: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (composing(e)) return
    if (e.key === 'Enter') {
      e.preventDefault()
      if (label.trim()) make(id, [''])
    } else if (e.key === 'Backspace' && !label) {
      e.preventDefault()
      if (!e.repeat) cut(id, near(k))
    }
  }
  const paste = (id: string, label: string) => (e: ClipboardEvent<HTMLInputElement>) => {
    const lines = pasted(e.clipboardData.getData('text'))
    if (!lines.length) return
    e.preventDefault()
    if (label.trim()) return make(id, lines)
    // The empty line it was pasted in is the first of them.
    make(id, lines.slice(1), setAskKind(setAskName(doc, id, lines[0]), id, guessKind(lines[0])))
  }

  const fill = (field: FormField, x: (typeof asks)[number]['field']) => {
    if (field.type === 'Table') {
      return onDoc ? (
        <GridEdit field={x} doc={doc} onDoc={next => { guessed.current.delete(x.id); onDoc(next) }} typed={tableRows(now.vals[field.label])} onTyped={cells => answer(field.label, JSON.stringify(cells))}
          mates={mates} today={today} fresh={table === x.id} onFresh={() => setTable(null)} />
      ) : <Answer field={field} work={work} help={help} sid={sid} />
    }
    if (field.type === 'File') {
      const sign = askSign(field)
      const on = now.vals[field.label] !== undefined
      return (
        <button type="button" className={`${t.ans} ${t.box}${on ? ` ${t.full}` : ''}`} aria-pressed={on} onClick={() => answer(field.label, on ? null : field.label)}>
          <Icon name={sign} /><span>{on ? field.label : ADD[sign] ?? 'Add file'}</span>
        </button>
      )
    }
    // A choice from a list the group shares shows its options here, and adds none to it.
    return <Answer field={field.list ? { ...field, list: undefined, opts: [...(lists[field.list] ?? field.opts ?? [])] } : field} work={work} help={help} sid={sid} />
  }

  return (
    <div ref={box}>
      {asks.map(({ field: x }, k) => {
        const field = form.find(y => y.id === x.id) ?? { label: x.label, type: x.type, ask: x.ask, cols: x.cols, rows: x.rows }
        if (x.type === 'Note') {
          return (
            <div key={x.id} className={`${t.text} ${s.words}`}>
              <CanvasBlock block={x.block ?? 'text'} label={x.label} body={x.body} />
              {onDoc ? <button type="button" className={`${f.round} ${s.cut}`} title="Remove" aria-label={`Remove ${x.label || 'line'}`} onClick={() => cut(x.id, null)}><Icon name="x" /></button> : null}
            </div>
          )
        }
        const kind = askKind(x)
        const sign = askSign(x)
        return (
          <div key={x.id} className={`${t.field} ${s.ask}`} data-ask={x.id}>
            <div className={t.fieldTop}>
              {onDoc ? (
                <>
                  <button type="button" className={s.kind} title="Type" aria-label={`Type of ${x.label || 'to do'}`} aria-haspopup="listbox" onClick={e => choose(e, kindList(kind, to => pick(x.id, kind, to, x.label)))}><Icon name={sign} /><Icon name="pick" /></button>
                  <input className={s.asked} placeholder="What has to be done" aria-label="To do" maxLength={NAME_MAX} value={x.label} onChange={e => rename(x.id, e.target.value)} onKeyDown={keys(x.id, k, x.label)} onPaste={paste(x.id, x.label)} />
                  <button type="button" className={`${f.round} ${s.cut}`} title="Remove" aria-label={`Remove ${x.label || 'to do'}`} onClick={e => cut(x.id, e.detail === 0 ? near(k) : null)}><Icon name="x" /></button>
                </>
              ) : <><Icon name={sign} /><span title={x.label}>{x.label || '–'}</span></>}
            </div>
            {fill(field, x)}
          </div>
        )
      })}
      {onDoc ? <button type="button" className={`${t.add} ${s.addAsk}`} onClick={() => make(null, [''])}><Icon name="plus" />To do</button> : null}
    </div>
  )
}
