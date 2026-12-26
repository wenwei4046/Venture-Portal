'use client'

import { useMemo, useRef, useState } from 'react'
import { linkMktMinutes } from '@/lib/marketing/minutes-actions'
import type { MinutesPick } from '@/lib/marketing/minutes-list'
import type { DropItem, DropList } from '../frame/Drop'
import { shortDay } from '@/lib/marketing/board'

// Which tasks minutes are linked to, as a press leaves it — from a task's page, or the Work List (notes 05 and 09): drawn at once and
// kept behind it — the page drawn again says the same —, taken back where it is refused, and Undo stands with what was done.

export const NO_MINUTES: readonly MinutesPick[] = []
const UNSAVED = 'It could not be saved. Please try again.'

export function useMinLinks(sent: readonly MinutesPick[], say: (words: string, undo?: () => void) => void) {
  const [made, setMade] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [seen, setSeen] = useState(sent)
  const going = useRef(new Set<string>())
  // Read again since: what it brings stands, but for what is on its way yet.
  if (seen !== sent) {
    setSeen(sent)
    if (made.size) setMade(new Map([...made].filter(([key]) => going.current.has(key))))
  }
  const minutes = useMemo(() => {
    if (!made.size) return sent
    return sent.map(m => {
      const own = [...made].flatMap(([key, on]) => { const [id, task] = key.split('|'); return id === m.id ? [{ task, on }] : [] })
      return own.length ? { ...m, tasks: own.reduce<readonly string[]>((l, x) => (x.on === l.includes(x.task) ? l : x.on ? [...l, x.task] : l.filter(t => t !== x.task)), m.tasks) } : m
    })
  }, [sent, made])
  const link = (m: Pick<MinutesPick, 'id' | 'title'>, task: { id: string; name: string }, on: boolean, says: 'task' | 'minutes' = 'minutes') => {
    const key = `${m.id}|${task.id}`
    const other = says === 'task' ? task.name : m.title
    going.current.add(key)
    setMade(x => new Map(x).set(key, on))
    void linkMktMinutes(m.id, task.id, on).catch(() => ({ ok: false as const, reason: UNSAVED })).then(r => {
      going.current.delete(key)
      if (r.ok) return say(on ? `Linked to ${other}` : `Taken off ${other}`, () => link(m, task, !on, says))
      setMade(x => new Map(x).set(key, !on))
      say(r.reason)
    })
  }
  return { minutes, link }
}

/** Link minutes: what is linked on top, then the ones still being written by their day, then the finished, the latest first. */
export function minList({ minutes, task = '', has = m => m.tasks.includes(task), link, make }: {
  minutes: readonly MinutesPick[]
  /** The task whose minutes they are to be… */
  task?: string
  /** …or what says that they are linked already: a campaign's. */
  has?: (m: MinutesPick) => boolean
  link: (m: MinutesPick, on: boolean) => void
  /** Makes new ones, for whoever may. */
  make: (() => void) | null
}): DropList {
  const all = [...minutes].sort((a, b) => Number(has(b)) - Number(has(a)) || Number(a.written) - Number(b.written) || (a.written ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day)))
  return {
    label: 'Link minutes', find: true, has: id => all.some(m => m.id === id && has(m)),
    items: [
      // The minutes a task starts from stay with it.
      ...all.map((m): DropItem => ({ v: m.id, name: m.title, icon: 'note', note: m.day ? shortDay(m.day) : undefined, words: m.find, off: !!task && m.of === task, do: () => link(m, !has(m)) })),
      ...(make ? [{ name: 'New Minutes', icon: 'plus' as const, gap: true, always: true, do: make }] : []),
    ],
  }
}
