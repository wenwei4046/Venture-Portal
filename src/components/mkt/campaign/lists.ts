import { campDays, campFinds, type CampRow, type TaskPick } from '@/lib/marketing/campaigns'
import type { DropItem, DropList } from '../frame/Drop'

// The two lists a link is made with (note 10), one seen from each side: a task's campaigns, a campaign's tasks. What is
// linked stands on top with its tick, then its own company's; what makes a new one stays at the foot whatever is searched.

const yes = (a: boolean, b: boolean) => Number(b) - Number(a)
const foot = (name: string, make: (() => void) | null): DropItem[] => (make ? [{ name, icon: 'plus', gap: true, always: true, do: make }] : [])

/** Link a campaign: planned and running ones by their first day, then the ones that are over, the latest first. */
export function campList({ camps, co, today, has, link, make }: {
  camps: readonly CampRow[]
  /** The company of what it is linked to. */
  co: string | null
  today: string
  has: (campaign: string) => boolean
  link: (c: CampRow, on: boolean) => void
  /** Makes a new one, for whoever may. */
  make: (() => void) | null
}): DropList {
  const over = (c: CampRow) => c.until < today
  const all = [...camps].sort((a, b) => yes(has(a.id), has(b.id)) || yes(a.co.code === co, b.co.code === co) || Number(over(a)) - Number(over(b)) || (over(a) ? b.from.localeCompare(a.from) : a.from.localeCompare(b.from)))
  return {
    label: 'Link a campaign', find: true, has,
    items: [...all.map((c): DropItem => ({ v: c.id, name: c.name, icon: 'ads', note: campDays(c), words: `${c.co.name} ${campFinds(c)}`, do: () => link(c, !has(c.id)) })), ...foot('New Campaign', make)],
  }
}

/** Link a task: the open ones by their day, then the finished. */
export function taskList({ tasks, co, has, link, make }: {
  tasks: readonly TaskPick[]
  co: string
  has: (task: string) => boolean
  link: (t: TaskPick, on: boolean) => void
  make: (() => void) | null
}): DropList {
  const all = [...tasks].sort((a, b) => yes(has(a.id), has(b.id)) || yes(a.co?.code === co, b.co?.code === co) || Number(a.done) - Number(b.done) || (a.done ? b.due.localeCompare(a.due) : (a.due || '9999').localeCompare(b.due || '9999')))
  return {
    label: 'Link a task', find: true, has,
    items: [...all.map((t): DropItem => ({ v: t.id, name: t.name, note: t.co?.name, words: t.find, do: () => link(t, !has(t.id)) })), ...foot('New Task', make)],
  }
}
