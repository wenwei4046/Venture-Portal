import { isPicked, picked, type Choices } from '@/lib/marketing/choices'
import type { DropList } from '../frame/Drop'

/** What a line is usually answered with, as the one list of this look: one of them, or several ticked while it stays open. `more`: what other products say. */
export function choiceList(label: string, c: Choices, v: string, onPick: (v: string) => void, more: readonly string[] = []): DropList {
  const all = [...c.list, ...more.filter(x => !c.list.some(y => y.toLowerCase() === x.toLowerCase()))]
  const items = all.map((name, i) => ({
    v: name, name, gap: i === c.list.length,
    ...(c.many ? { do: (next: (l: DropList) => void) => { const to = picked(c, v, name); onPick(to); next(choiceList(label, c, to, onPick, more)) } } : {}),
  }))
  return { label, items, has: x => isPicked(c, v, x), pick: x => onPick(picked(c, v, x)) }
}
