'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import { initialOf } from '@/lib/marketing/shell'
import { fileLabel, markAt, marksIn, type WorkMark } from '@/lib/marketing/marks'
import { leftBehind } from '@/lib/marketing/library'
import { namedIn, putAt } from '@/lib/marketing/talk'
import type { MktMate } from '@/lib/marketing/work-list'
import { Face } from '../frame/Drop'
import { Icon } from '../frame/icons'
import { ThingLine, useFound } from '../frame/things'
import { useCaret, useOffered, type Offered } from '../frame/useTyping'
import type { PickProps } from '../library/Pick'
import { fileHref, useMarking } from './marks'
import t from './page.module.css'

// Words one writes on a task (2026-12-31 — the user, of the Note: "i need here to have a function put @ can tag people or can select file from library"). After an @ the
// people of the team and the Library's files are offered, and the Library itself; the words stay words. Whoever is named hears of it once one has left the field, when the
// words are kept — never while they are typed.

const PEOPLE = 5
const FILES = 5

export default function Words({ label, field = label, value, onChange, flush, mates, co, Library, say }: {
  label: string
  /** As the database has it: '' for the note. */
  field?: string
  value: string
  onChange: (v: string) => void
  /** Kept now. */
  flush: () => Promise<boolean>
  mates: readonly MktMate[]
  co: string | null
  Library?: ComponentType<PickProps>
  say: (words: string) => void
}) {
  const el = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const box = el.current
    if (!box || window.CSS?.supports?.('field-sizing', 'content')) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [value])

  const { marks, tell } = useMarking()
  /** Files taken from the list here: known before they are kept. */
  const [taken, setTaken] = useState<readonly WorkMark[]>([])
  const known = [...taken, ...marks]
  const team = mates.map(m => ({ ...m, full: m.name }))
  /** Whom and what the words named when one began, or were last told of: only what is new is sent. */
  const named = (words: string): WorkMark[] => [
    ...namedIn(words, team).map((id): WorkMark => ({ k: 'person', id, as: team.find(p => p.id === id)?.name ?? '' })), ...marksIn(words, taken),
  ]
  const told = useRef<ReadonlySet<string> | null>(null)
  told.current ??= new Set(named(value).map(m => m.id))
  const leave = () => {
    const kept = flush()
    const all = named(value)
    const more = all.filter(m => !told.current?.has(m.id))
    told.current = new Set(all.map(m => m.id))
    if (more.length && tell) void kept.then(() => tell(field, more))
  }
  // The stage handed on, or the page left, while one still stands in it.
  const last = useRef(leave)
  last.current = leave
  useEffect(() => () => { last.current() }, [])

  const caret = useCaret(onChange, el)
  const at = tell ? markAt(value, caret.at, [...team.map(p => p.name), ...known.map(m => m.as)]) : null
  const q = at?.q.toLowerCase() ?? ''
  const people = at ? team.filter(p => p.name.toLowerCase().startsWith(q)).slice(0, PEOPLE) : []
  const files = useFound(at ? at.q : null, 'file').slice(0, FILES)
  /** Where in the words the Library was opened. */
  const [picking, setPicking] = useState<{ from: number; end: number } | null>(null)
  const nameFile = (file: { id: string; name: string }, among: readonly WorkMark[] = known): WorkMark => ({ k: 'file', id: file.id, as: fileLabel(file, among) })
  const lines: Offered['lines'] = !at ? [] : [
    ...people.map(p => ({ key: p.id, as: () => `@${p.name}`, line: <><Face letter={initialOf(p.name)} hue={p.hue} /><span>{p.name}</span>{p.login ? null : <small>No login</small>}</> })),
    ...files.map(x => ({
      key: x.id, line: <ThingLine t={x} />,
      as: () => {
        const mark = nameFile(x)
        setTaken(l => [mark, ...l])
        return `@${mark.as}`
      },
    })),
  ]
  // The Library itself, after the people — in view without scrolling —, as long as what is typed may still be one of these.
  if (at && Library && (lines.length || !q)) lines.splice(people.length, 0, { key: 'library', do: () => setPicking({ from: at.from, end: caret.at }), line: <><Icon name="lib" /><span>Library</span></> })
  const { list, keys, aria } = useOffered(value, caret, at && lines.length ? { label: 'People and files', from: at.from, lines } : null)
  const [here, setHere] = useState(false)
  // Under the field there may be no room for it — on a phone nearly never: it comes into view as it opens.
  const offer = useRef<HTMLDivElement>(null)
  const open = here && !!list
  useEffect(() => { if (open) offer.current?.scrollIntoView?.({ block: 'nearest' }) }, [open])
  const shown = marksIn(value, known).filter(m => m.k === 'file')

  return (
    <div className={t.words}>
      <textarea
        ref={el} className={t.ans} aria-label={label} value={value} maxLength={2000} aria-autocomplete={tell ? 'list' : undefined} {...aria}
        onChange={e => { caret.heard(e.target.selectionStart ?? 0); onChange(e.target.value) }} onSelect={e => caret.selected(e.currentTarget.selectionStart ?? 0)}
        onKeyDown={e => { if (!e.nativeEvent.isComposing && e.keyCode !== 229) keys(e) }} onFocus={() => setHere(true)} onBlur={() => { setHere(false); leave() }}
      />
      {open ? <div className={t.offer} ref={offer}>{list}</div> : null}
      {shown.length ? (
        <div className={t.namedFiles}>
          {shown.map(m => <a key={m.id} className={t.link} href={fileHref(m)} target="_blank" rel="noreferrer"><Icon name="file" /><span>{m.as}</span></a>)}
        </div>
      ) : null}
      {picking && Library ? (
        <Library co={co} several onDone={(add, _off, late) => {
          setPicking(null)
          if (late.length) say(leftBehind(late, 'task'))
          const got: WorkMark[] = []
          for (const x of add) got.push(nameFile(x, [...got, ...known]))
          if (got.length) setTaken(l => [...got, ...l])
          const { from, end } = picking
          // Nothing picked: the @ that asked for it goes too.
          caret.to(got.length ? putAt(value, from, end, got.map(m => `@${m.as}`).join(' ')) : { words: value.slice(0, from) + value.slice(end), caret: from })
        }} />
      ) : null}
    </div>
  )
}
