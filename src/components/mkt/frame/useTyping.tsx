'use client'

import { useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import { initialOf } from '@/lib/marketing/shell'
import { namesAt, putAt, type TalkPerson } from '@/lib/marketing/talk'
import { Face } from './Drop'
import f from './frame.module.css'
import s from './typing.module.css'

// What is offered while one types (Marketing View v3, 27 Dec 2026): after @ the people. The field keeps the focus and the list stands over it:
// ↑ ↓ choose, Enter and Tab take, Esc puts it away until the words change; a press takes too. One part for every box of words — a comment's
// (talk/Box.tsx), the team chat's (home/TeamChat.tsx).

type Field = HTMLInputElement | HTMLTextAreaElement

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
  /** The field's own. */
  on: { onChange: (e: ChangeEvent<Field>) => void; onSelect: (e: SyntheticEvent<Field>) => void; 'aria-autocomplete': 'list'; 'aria-controls'?: string; 'aria-activedescendant'?: string }
} {
  const id = useId()
  const [caret, setCaret] = useState(0)
  // Other words are other offers: the first of them, and there again after an Esc.
  const [of, setOf] = useState(words)
  const [at, setAt] = useState(0)
  const [away, setAway] = useState(false)
  if (of !== words) {
    setOf(words)
    setAt(0)
    setAway(false)
  }
  const names = useMemo(() => namesAt(words, caret, people, me), [words, caret, people, me])
  const open = names && !away ? names : null

  /** Where one goes on writing after a name was taken: behind it as it comes into the field, before the next key is heard. */
  const going = useRef<number | null>(null)
  useLayoutEffect(() => {
    const to = going.current
    if (to === null) return
    going.current = null
    field.current?.focus({ preventScroll: true })
    field.current?.setSelectionRange(to, to)
  })
  const take = (p: TalkPerson) => {
    if (!open) return
    const next = putAt(words, open.from, caret, `@${p.name}`)
    put(next.words)
    setCaret(next.caret)
    going.current = next.caret
  }
  const keys = (e: KeyboardEvent<Field>): boolean => {
    if (!open) return false
    const n = open.people.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAt(i => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    else if (e.key === 'Enter' || e.key === 'Tab') take(open.people[at] ?? open.people[0])
    else if (e.key === 'Escape') {
      // Its own layer: the window under it stays.
      e.stopPropagation()
      setAway(true)
    } else return false
    e.preventDefault()
    return true
  }
  return {
    keys,
    many: open?.people.length ?? 0,
    list: open ? (
      <div className={s.list} role="listbox" id={id} aria-label="People">
        {open.people.map((p, i) => (
          <button key={p.id} type="button" role="option" id={`${id}${i}`} aria-selected={i === at} className={`${f.opt}${i === at ? ` ${s.on}` : ''}`} onMouseDown={e => e.preventDefault()} onClick={() => take(p)}>
            <Face letter={initialOf(p.name)} hue={p.hue} /><span>{p.name}</span>{p.login ? null : <small>No login</small>}
          </button>
        ))}
      </div>
    ) : null,
    on: {
      onChange: e => { setCaret(e.target.selectionStart ?? 0); put(e.target.value) },
      onSelect: e => setCaret(e.currentTarget.selectionStart ?? 0),
      'aria-autocomplete': 'list',
      ...(open ? { 'aria-controls': id, 'aria-activedescendant': `${id}${at}` } : {}),
    },
  }
}
