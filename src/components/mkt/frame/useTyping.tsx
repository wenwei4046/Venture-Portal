'use client'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import { initialOf } from '@/lib/marketing/shell'
import { namesAt, putAt, type TalkPerson } from '@/lib/marketing/talk'
import { thingAt, tokenOf, type ThingKind } from '@/lib/marketing/things'
import { Face } from './Drop'
import f from './frame.module.css'
import { nameToType, pickedNames, ThingLine, useFound } from './things'
import s from './typing.module.css'

// What is offered while one types (Marketing View v3, 27 Dec 2026): after @ the people; after # a task, a campaign, minutes, a product, the
// Library's files and folders, a company (28 Dec 2026). The field keeps the focus and the list stands over it: ↑ ↓ choose, Enter and Tab
// take, Esc puts it away until the words change; a press takes too. One part for every box of words — a comment's (talk/Box.tsx), the
// team chat's (home/TeamChat.tsx).

type Field = HTMLInputElement | HTMLTextAreaElement

/** What is offered for what is typed from `from` on. */
export interface Offered {
  label: string
  from: number
  /** `as`: what is written in its place — or `do`: something else it opens. */
  lines: { key: string; line: ReactNode; as?: () => string; do?: () => void }[]
}
export interface Caret {
  at: number
  /** Writes on from there. */
  to: (next: { words: string; caret: number }) => void
  heard: (at: number) => void
  selected: (at: number) => void
}

/** Where one stands in a field, and where one goes on after a name was taken: behind it as it comes into the field, before the next key is heard. */
export function useCaret(put: (words: string) => void, field: RefObject<Field | null>): Caret {
  const [at, setAt] = useState(0)
  const going = useRef<number | null>(null)
  useLayoutEffect(() => {
    const to = going.current
    if (to === null) return
    going.current = null
    field.current?.focus({ preventScroll: true })
    field.current?.setSelectionRange(to, to)
  })
  return {
    at,
    to: next => {
      put(next.words)
      setAt(next.caret)
      going.current = next.caret
    },
    heard: setAt,
    // Where one stood before the name was taken is told with the very key that took it.
    selected: x => { if (going.current === null) setAt(x) },
  }
}

/** The list itself: walked with the arrows, taken from, put away. */
export function useOffered(words: string, caret: Caret, offered: Offered | null): { list: ReactNode; many: number; keys: (e: KeyboardEvent<Field>) => boolean; aria: { 'aria-controls'?: string; 'aria-activedescendant'?: string } } {
  const id = useId()
  // Other words are other offers: the first of them, and there again after an Esc.
  const [of, setOf] = useState(words)
  const [at, setAt] = useState(0)
  const [away, setAway] = useState(false)
  if (of !== words) {
    setOf(words)
    setAt(0)
    setAway(false)
  }
  const open = away ? null : offered
  // Walked with the arrows, the line one is at is in view.
  const lit = open ? `${id}${at}` : null
  useEffect(() => { if (lit) document.getElementById(lit)?.scrollIntoView?.({ block: 'nearest' }) }, [lit])
  const take = (x: Offered['lines'][number]) => {
    if (!open) return
    if (x.as) return caret.to(putAt(words, open.from, caret.at, x.as()))
    setAway(true)
    x.do?.()
  }
  const keys = (e: KeyboardEvent<Field>): boolean => {
    if (!open) return false
    const n = open.lines.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAt(i => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    else if (e.key === 'Enter' || e.key === 'Tab') take(open.lines[at] ?? open.lines[0])
    else if (e.key === 'Escape') {
      // Its own layer: the window under it stays.
      e.stopPropagation()
      setAway(true)
    } else return false
    e.preventDefault()
    return true
  }
  return {
    keys, many: open?.lines.length ?? 0,
    aria: lit ? { 'aria-controls': id, 'aria-activedescendant': lit } : {},
    list: open ? (
      <div className={s.list} role="listbox" id={id} aria-label={open.label}>
        {open.lines.map((x, i) => (
          <button key={x.key} type="button" role="option" id={`${id}${i}`} aria-selected={i === at} className={`${f.opt}${i === at ? ` ${s.on}` : ''}`} onMouseDown={e => e.preventDefault()} onClick={() => take(x)}>
            {x.line}
          </button>
        ))}
      </div>
    ) : null,
  }
}

export function useTyping({ words, put, field, people, me }: {
  words: string
  put: (words: string) => void
  field: RefObject<Field | null>
  /** Who may be named; none: nothing is offered. */
  people: readonly TalkPerson[]
  me: string | null
}): {
  /** Stands over the field. */
  list: ReactNode
  /** How many it offers: what stands above gives way to as many lines. */
  many: number
  /** A key the list took: the box has nothing to do with it. */
  keys: (e: KeyboardEvent<Field>) => boolean
  /** Begins a # where one stands, for that kind alone: what the paperclip does. */
  attach: (kind: ThingKind) => void
  /** The field's own. */
  on: { onChange: (e: ChangeEvent<Field>) => void; onSelect: (e: SyntheticEvent<Field>) => void; 'aria-autocomplete': 'list'; 'aria-controls'?: string; 'aria-activedescendant'?: string }
} {
  const at = useCaret(put, field)
  const caret = at.at
  const names = useMemo(() => namesAt(words, caret, people, me), [words, caret, people, me])
  const thing = thingAt(words, caret, pickedNames())
  /** The kind the paperclip asked for, at that # alone. */
  const [only, setOnly] = useState<{ kind: ThingKind; from: number } | null>(null)
  const kind = only && thing?.from === only.from ? only.kind : null
  const found = useFound(thing && !names ? thing.q : null, kind)
  const { list, many, keys, aria } = useOffered(words, at, names ? { label: 'People', from: names.from, lines: names.people.map(p => ({
    key: p.id, as: () => `@${p.name}`, line: <><Face letter={initialOf(p.name)} hue={p.hue} /><span>{p.name}</span>{p.login ? null : <small>No login</small>}</>,
  })) } : thing && found.length ? { label: 'Attach', from: thing.from, lines: found.map(t => ({ key: tokenOf(t), as: () => `#${nameToType(t)}`, line: <ThingLine t={t} /> })) } : null)
  const attach = (k: ThingKind) => {
    const from = Math.min(field.current?.selectionStart ?? words.length, words.length)
    const before = words.slice(0, from)
    const begun = /(^|\s)$/.test(before) ? before : `${before} `
    setOnly({ kind: k, from: begun.length })
    at.to({ words: `${begun}#${words.slice(from)}`, caret: begun.length + 1 })
  }
  return {
    keys, attach, many, list,
    on: {
      onChange: e => { at.heard(e.target.selectionStart ?? 0); put(e.target.value) },
      onSelect: e => at.selected(e.currentTarget.selectionStart ?? 0),
      'aria-autocomplete': 'list',
      ...aria,
    },
  }
}
