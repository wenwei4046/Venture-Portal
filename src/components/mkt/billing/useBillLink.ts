'use client'

import { useRef, useState } from 'react'
import { linkMktBill } from '@/lib/marketing/bill-actions'
import { billHref, lineCalled, lineMonth, linesFor, lineWhen, type TaskBill, type TieLine } from '@/lib/marketing/bill-ties'
import type { DropList } from '../frame/Drop'

// The line of the billing a task is for, as a press on its page leaves it (2026-12-27 — the user: "Task page 要有 bill 的 link，已有的 task 也能连去 bill
// line"): drawn at once and kept behind it, taken back where it is refused, and Undo gives the line it had before. A task has one line, or none.

const UNSAVED = 'It could not be saved. Please try again.'

export function useBillLink(sent: TaskBill | null, task: { id: string; co: string }, say: (words: string, undo?: () => void) => void) {
  const [on, setOn] = useState(sent?.on ?? null)
  const [seen, setSeen] = useState(sent)
  const going = useRef(0)
  /** As the database has it, by all that is known here. */
  const kept = useRef(on)
  /** As it is drawn: Undo is pressed on a page drawn since. */
  const now = useRef(on)
  const put = (id: string | null) => { now.current = id; setOn(id) }
  // Read again since: it stands, but for what is on its way yet.
  if (seen !== sent) {
    setSeen(sent)
    if (!going.current) {
      kept.current = sent?.on ?? null
      put(kept.current)
    }
  }
  const lines = sent?.lines ?? []
  const line = lines.find(l => l.id === on) ?? null
  const link = (to: TieLine | null) => {
    const was = lines.find(l => l.id === now.current) ?? null
    const mine = ++going.current
    put(to?.id ?? null)
    void linkMktBill(task.id, to?.id ?? null).catch(() => ({ ok: false as const, reason: UNSAVED })).then(r => {
      if (r.ok) kept.current = to?.id ?? null
      // Another was pressed since: that one is what stands, and what is said.
      if (mine !== going.current) return r.ok ? undefined : say(r.reason)
      going.current = 0
      if (r.ok) return say(to ? `Linked to ${lineCalled(to)}` : `Taken off ${was ? lineCalled(was) : 'the bill'}`, () => link(was))
      put(kept.current)
      say(r.reason)
    })
  }
  const list = (): DropList => ({
    label: 'Link to a bill', find: true, fit: true, has: id => id === on,
    items: sent ? linesFor({ ...sent, on }).map(l => ({ v: l.id, name: lineCalled(l), icon: 'bill' as const, note: lineWhen(l), do: () => link(l.id === on ? null : l) })) : [],
  })
  return {
    /** Its company has something on its bill. */
    any: lines.length > 0,
    line: line && sent ? { id: line.id, name: lineCalled(line), when: lineWhen(line), href: billHref(task.co, line.id, lineMonth(line, sent.now), sent.now) } : null,
    list,
  }
}
