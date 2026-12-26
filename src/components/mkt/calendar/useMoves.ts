'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { moveMktStage, undoMktMove } from '@/lib/marketing/calendar-actions'
import type { CalWork } from '@/lib/marketing/cal-days'
import type { CalCard } from '@/lib/marketing/cal-views'
import { movedWords } from '@/lib/marketing/move'

// A stage's card taken to another day (24 December's drag, kept — note 11): there at once and saved behind it, taken back where it
// is refused — the page is read again then. The later stages move along by working days. Undo — where it is said, or Ctrl/⌘ Z —
// puts it back.

interface Move { project: string; event: number; name: string }
const NOT_MOVED = 'It could not be moved. Please try again.'
const NOT_BACK = 'It could not be taken back. Please try again.'
type Moved = ReadonlyMap<string, string>
const leave = (l: Moved, keep: (id: string) => boolean): Moved => new Map([...l].filter(([id]) => keep(id)))

export function useMoves(work: CalWork, say: (words: string, undo?: () => void) => void, again: () => void) {
  const [moved, setMoved] = useState<Moved>(new Map())
  const [seen, setSeen] = useState(work)
  const [done, setDone] = useState<readonly Move[]>([])
  const going = useRef(new Set<string>())
  const taking = useRef(false)
  // Read again since: what it brings stands, but for what is on its way yet.
  if (seen !== work) {
    setSeen(work)
    if (moved.size) setMoved(leave(moved, id => going.current.has(id)))
  }

  const back = useCallback(async (m: Move) => {
    if (taking.current) return
    taking.current = true
    setDone(l => l.filter(x => x !== m))
    const r = await undoMktMove(m.project, m.event).catch(() => ({ ok: false as const, reason: NOT_BACK }))
    taking.current = false
    if (r.ok) setMoved(l => leave(l, id => going.current.has(id) || !id.startsWith(`${m.project}:`)))
    say(r.ok ? `${m.name} is back on its day` : r.reason)
    if (!r.ok) again()
  }, [say, again])

  const move = useCallback(async (c: CalCard, name: string, day: string) => {
    going.current.add(c.id)
    setMoved(l => new Map(l).set(c.id, day))
    const r = await moveMktStage(c.job, c.idx, day, c.due).catch(() => ({ ok: false as const, reason: NOT_MOVED }))
    going.current.delete(c.id)
    if (!r.ok) {
      setMoved(l => leave(l, id => id !== c.id))
      say(r.reason)
      return again()
    }
    const m: Move = { project: c.job, event: r.event, name }
    setDone(l => [...l.slice(-19), m])
    say(movedWords(name, day, r.later), () => void back(m))
  }, [say, back, again])

  const last = done.at(-1)
  useEffect(() => {
    if (!last) return
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return
      // A window stands over the days: the key is its own.
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      void back(last)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [last, back])

  /** A card is on its way: asked from a handler. */
  const moving = useCallback(() => going.current.size > 0, [])
  return { moved, move, moving }
}
