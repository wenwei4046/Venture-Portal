'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { libIx, type LibIx, type LibTree } from '@/lib/marketing/library'

// The companies and their folders as the page has them: what the server read, and over it what was just changed here. A
// change lies there until the server's next answer brings it by itself — so a card moves the moment it is let go, and
// nothing jumps back and forth while it is saved. Each says the same when it lies over an answer that has it already.

export interface Lay {
  /** Saved: the next answer has it. */
  done: () => void
  /** Refused, or taken back. */
  back: () => void
}
interface Laid { id: number; how: (t: LibTree) => LibTree; done: boolean }

export interface Tree { ix: LibIx; lay: (how: (t: LibTree) => LibTree) => Lay }

/** `alone`: nothing brings another answer, so what was changed lies there for as long as it is drawn. */
export function useTree(sent: LibTree, alone = false): Tree {
  const [laid, setLaid] = useState<readonly Laid[]>([])
  const [base, setBase] = useState(sent)
  if (base !== sent) {
    setBase(sent)
    setLaid(l => (l.some(x => x.done) ? l.filter(x => !x.done) : l))
  }
  const ix = useMemo(() => libIx(laid.reduce((t, x) => x.how(t), sent)), [laid, sent])
  const n = useRef(0)
  const lay = useCallback((how: Laid['how']): Lay => {
    const id = ++n.current
    setLaid(l => [...l, { id, how, done: false }])
    const back = () => setLaid(l => l.filter(x => x.id !== id))
    return {
      done: () => {
        if (alone) return
        setLaid(l => l.map(x => (x.id === id ? { ...x, done: true } : x)))
        // An answer that never comes leaves nothing lying for good.
        window.setTimeout(back, 20_000)
      },
      back,
    }
  }, [alone])
  return useMemo(() => ({ ix, lay }), [ix, lay])
}

/** One company of it changed. */
export const withCo = (id: string, change: Partial<LibTree['subs'][number]>) => (t: LibTree): LibTree => ({ ...t, subs: t.subs.map(c => (c.id === id ? { ...c, ...change } : c)) })
/** One folder. */
export const withDir = (id: string, change: Partial<LibTree['folders'][number]>) => (t: LibTree): LibTree => ({ ...t, folders: t.folders.map(d => (d.id === id ? { ...d, ...change } : d)) })
/** Folders put somewhere else, with all that stands in them. */
export const moved = (ids: readonly string[], to: { folder: string | null; sub: string }) => (t: LibTree): LibTree => {
  const under = new Set(ids)
  for (let more = true; more;) {
    more = false
    for (const d of t.folders) if (d.parent && under.has(d.parent) && !under.has(d.id)) more = !!under.add(d.id)
  }
  return { ...t, folders: t.folders.map(d => (ids.includes(d.id) ? { ...d, parent: to.folder, sub: to.sub } : under.has(d.id) ? { ...d, sub: to.sub } : d)) }
}
/** Folders gone, with all that stands in them. */
export const without = (ids: readonly string[]) => (t: LibTree): LibTree => {
  const ix = libIx(t)
  return { ...t, folders: t.folders.filter(d => !ix.way(d.id).some(w => ids.includes(w.id))) }
}
