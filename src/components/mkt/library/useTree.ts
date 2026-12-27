'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { libIx, type LibIx, type LibTree } from '@/lib/marketing/library'

// The companies and their folders as the page has them: what the server read, and over it what was just changed here. A
// change lies there until the server's next answer brings it by itself — so a card moves the moment it is let go, and
// nothing jumps back and forth while it is saved. Each says the same when it lies over an answer that has it already.
// What is made here is drawn under a passing name until the server has given it its own; whoever holds the first — an open
// list, a hand that drags it, a change over it — finds it by that one too.

export interface Lay {
  /** Saved: the next answer has it. `how`: as this one says it is, where it was drawn before that was known. */
  done: (how?: How) => void
  /** Refused, or taken back. */
  back: () => void
}
/** `idOf`: what a thing named in it is called by now. */
export type How = (t: LibTree, idOf: (id: string) => string) => LibTree
interface Laid { id: number; how: How; done: boolean }

export interface Tree {
  ix: LibIx
  lay: (how: How) => Lay
  /** The server has named what was drawn as `was`. */
  named: (was: string, id: string) => void
  /** What it is called by now… */
  idOf: (id: string) => string
  /** …and what it was drawn as first: its card stays the same card. */
  keyOf: (id: string) => string
}

/** `alone`: nothing brings another answer, so what was changed lies there for as long as it is drawn. */
export function useTree(sent: LibTree, alone = false): Tree {
  const [laid, setLaid] = useState<readonly Laid[]>([])
  const [base, setBase] = useState(sent)
  if (base !== sent) {
    setBase(sent)
    setLaid(l => (l.some(x => x.done) ? l.filter(x => !x.done) : l))
  }
  const [names, setNames] = useState<readonly (readonly [was: string, id: string])[]>([])
  const idOf = useMemo(() => { const m = new Map(names); return (id: string) => m.get(id) ?? id }, [names])
  const keyOf = useMemo(() => { const m = new Map(names.map(([was, id]) => [id, was])); return (id: string) => m.get(id) ?? id }, [names])
  const named = useCallback((was: string, id: string) => setNames(l => [...l, [was, id]]), [])
  const ix = useMemo(() => libIx(laid.reduce((t, x) => x.how(t, idOf), sent), idOf), [laid, sent, idOf])
  const n = useRef(0)
  const lay = useCallback((how: How): Lay => {
    const id = ++n.current
    setLaid(l => [...l, { id, how, done: false }])
    return {
      // However late the answer: until it is there, what was saved stands on this alone.
      done: how => setLaid(l => l.map(x => (x.id === id ? { ...x, how: how ?? x.how, done: !alone } : x))),
      back: () => setLaid(l => l.filter(x => x.id !== id)),
    }
  }, [alone])
  return useMemo(() => ({ ix, lay, named, idOf, keyOf }), [ix, lay, named, idOf, keyOf])
}

/** One company of it changed. */
export const withCo = (id: string, change: Partial<LibTree['subs'][number]>): How => (t, idOf) => ({ ...t, subs: t.subs.map(c => (c.id === idOf(id) ? { ...c, ...change } : c)) })
/** One folder. */
export const withDir = (id: string, change: Partial<LibTree['folders'][number]>): How => (t, idOf) => ({ ...t, folders: t.folders.map(d => (d.id === idOf(id) ? { ...d, ...change } : d)) })
/** Folders put somewhere else, with all that stands in them. */
export const moved = (what: readonly string[], to: { folder: string | null; sub: string }): How => (t, idOf) => {
  const ids = what.map(idOf)
  const [parent, sub] = [to.folder && idOf(to.folder), idOf(to.sub)]
  const under = new Set(ids)
  for (let more = true; more;) {
    more = false
    for (const d of t.folders) if (d.parent && under.has(d.parent) && !under.has(d.id)) more = !!under.add(d.id)
  }
  return { ...t, folders: t.folders.map(d => (ids.includes(d.id) ? { ...d, parent, sub } : under.has(d.id) ? { ...d, sub } : d)) }
}
/** Folders gone, with all that stands in them. */
export const without = (what: readonly string[]): How => (t, idOf) => {
  const ids = what.map(idOf)
  const ix = libIx(t)
  return { ...t, folders: t.folders.filter(d => !ix.way(d.id).some(w => ids.includes(w.id))) }
}
