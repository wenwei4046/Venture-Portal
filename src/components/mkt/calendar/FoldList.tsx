'use client'

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { fold, stopFold } from '@/lib/marketing/motion'

// A list whose lines fold: one taken out (a filter) folds away and the rest closes up behind it, one put back folds in —
// InHub's Motion.morph for React. What is there when the list is first drawn is simply there.

interface Line { key: string; node: ReactNode }
interface Gone extends Line { at: number }

export default function FoldList({ lines, className }: { lines: Line[]; className?: string }) {
  const [last, setLast] = useState(lines)
  const [gone, setGone] = useState<Gone[]>([])
  if (last !== lines) {
    const now = new Set(lines.map(l => l.key))
    const left = last.flatMap((l, at) => (now.has(l.key) ? [] : [{ ...l, at }]))
    setLast(lines)
    if (left.length || gone.some(g => now.has(g.key))) setGone([...gone.filter(g => !now.has(g.key) && !left.some(l => l.key === g.key)), ...left])
  }
  const drawn = useRef(false)
  useLayoutEffect(() => {
    drawn.current = true
  }, [])
  const drop = useCallback((key: string) => setGone(g => g.filter(x => x.key !== key)), [])
  const all: (Line & { leaving: boolean })[] = lines.map(l => ({ ...l, leaving: false }))
  for (const g of [...gone].sort((a, b) => a.at - b.at)) if (!all.some(l => l.key === g.key)) all.splice(Math.min(g.at, all.length), 0, { ...g, leaving: true })
  return (
    <div className={className}>
      {all.map(l => <Fold key={l.key} id={l.key} leaving={l.leaving} drawn={drawn} onGone={drop}>{l.node}</Fold>)}
    </div>
  )
}

function Fold({ id, leaving, drawn, onGone, children }: { id: string; leaving: boolean; drawn: { current: boolean }; onGone: (key: string) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const was = useRef<boolean | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const before = was.current
    was.current = leaving
    if (!el || before === leaving) return
    if (leaving) fold(el, true, () => onGone(id))
    else if (before !== null || drawn.current) fold(el, false)
  }, [leaving, id, onGone, drawn])
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      if (el) stopFold(el)
    }
  }, [])
  return <div ref={ref} inert={leaving} data-leaving={leaving || undefined}>{children}</div>
}
