'use client'

import { useState } from 'react'
import { shortDay } from '@/lib/marketing/board'
import { mateNote, type MktMate } from '@/lib/marketing/work-list'
import DayPick from '../frame/DayPick'
import { OptionLook, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { rove } from '../frame/Layer'
import t from './page.module.css'

// A part for somebody else (note 06), in one small window: what it is — a thing its stage asks for, or a name of its own —
// who does it, by when. The days show in the same window, and a day picked goes back to the people.

export interface SubDraft {
  name: string
  who: string | null
  due: string
}

export interface Give {
  draft: SubDraft
  /** The field it is for; null: a part of its own. */
  field: string | null
  icon: IconName
  mates: readonly MktMate[]
  /** Whose stage it is: a part goes to somebody else. */
  owner: string | null
  today: string
  /** Its stage's day: on or before it. */
  until: string | null
  end?: boolean
  /** What the button says, where that is more than *Create*. */
  says?: string
  create: (d: SubDraft) => void
}

export function giveList(g: Give): DropList {
  return { label: 'Create sub-task', end: g.end, body: ({ close, next }) => <Window {...g} done={() => { close(true); g.create(g.draft) }} toDay={() => next(dayList(g))} /> }
}
const dayList = (g: Give): DropList => ({
  label: 'Due', end: g.end, back: () => giveList(g),
  body: ({ next }) => <DayPick day={g.draft.due} today={g.today} until={g.until} pick={d => { g.draft.due = d; next(giveList(g)) }} />,
})

function Window({ draft, field, icon, mates, owner, says = 'Create', done, toDay }: Give & { done: () => void; toDay: () => void }) {
  const [name, setName] = useState(draft.name)
  const [who, setWho] = useState(draft.who)
  const ready = !!who && !!(field ?? name.trim())
  return (
    <>
      <div className={t.giveHead}>
        <Icon name={icon} />
        {field ? <b title={field}>{field}</b> : (
          <input
            placeholder="Sub-task" aria-label="Sub-task" maxLength={120} value={name}
            onChange={e => { draft.name = e.target.value; setName(e.target.value) }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (ready) done() } }}
          />
        )}
      </div>
      <div className={f.opts} role="listbox" aria-label="Assignee" onKeyDown={rove}>
        {mates.map(m => (
          <button
            key={m.id} type="button" role="option" data-opt="" className={`${f.opt}${m.id === who ? ` ${t.giveOn}` : ''}`} aria-selected={m.id === who}
            disabled={m.id === owner} onClick={() => { draft.who = m.id; setWho(m.id) }}
          >
            <OptionLook name={m.name} face={{ letter: m.name.charAt(0), hue: m.hue }} note={mateNote(m)} tick />
          </button>
        ))}
      </div>
      <div className={t.giveFoot}>
        <button type="button" className={f.choice} title="Due" aria-haspopup="dialog" onClick={toDay}>
          <Icon name="date" /><span>{shortDay(draft.due)}</span><Icon name="pick" />
        </button>
        <button type="button" className={`${f.btn} ${f.dark}`} disabled={!ready} onClick={done}>{says}</button>
      </div>
    </>
  )
}

/** One line to type, in the same small window: a link, an option of a choice. `late`: taken as well when one goes on without
 * pressing its button — never what tells others something. */
export function lineList({ label, hint, go, ok, add, late = false }: { label: string; hint: string; go: string; ok: (v: string) => boolean; add: (v: string) => void; late?: boolean }): DropList {
  return {
    label,
    body: ({ close, onLeave }) => <Typed label={label} hint={hint} go={go} ok={ok} onType={v => onLeave(late && ok(v) ? () => add(v.trim()) : null)} add={v => { onLeave(null); close(true); add(v) }} />,
  }
}

function Typed({ label, hint, go, ok, add, onType }: { label: string; hint: string; go: string; ok: (v: string) => boolean; add: (v: string) => void; onType: (v: string) => void }) {
  const [v, setV] = useState('')
  const press = () => { if (ok(v)) add(v.trim()) }
  return (
    <>
      <div className={t.giveHead}>
        <input placeholder={hint} aria-label={label} maxLength={500} value={v} onChange={e => { setV(e.target.value); onType(e.target.value) }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); press() } }} />
      </div>
      <div className={t.askFoot}><button type="button" className={`${f.btn} ${f.dark}`} disabled={!ok(v)} onClick={press}>{go}</button></div>
    </>
  )
}
