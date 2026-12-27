import { shortDay } from '@/lib/marketing/board'
import { campDays, campFinds, type CampRow, type TaskPick } from '@/lib/marketing/campaigns'
import type { DropItem, DropList } from '../frame/Drop'

// The two lists a link is made with (note 10), one seen from each side: a task's campaigns, a campaign's tasks. What is
// linked stands on top with its tick; what makes a new one stays at the foot whatever is searched. A task and a campaign are
// one company's (`own`; mig 20261227235000): another company's is there only while it is linked already, by whose it is.
// Minutes are about whatever was talked over: every company's, its own first.

const yes = (a: boolean, b: boolean) => Number(b) - Number(a)
const foot = (name: string, make: (() => void) | null): DropItem[] => (make ? [{ name, icon: 'plus', gap: true, always: true, do: make }] : [])
/** Nothing to choose from: said, or the list would stand empty. */
const none = (n: number, words: string): DropItem[] => (n ? [] : [{ name: words, off: true }])

/** Link a campaign: planned and running ones by their first day, then the ones that are over, the latest first. */
export function campList({ camps, co, own = false, today, has, link, make }: {
  camps: readonly CampRow[]
  /** The company of what it is linked to. */
  co: string | null
  /** That company's alone: a task's. */
  own?: boolean
  today: string
  has: (campaign: string) => boolean
  link: (c: CampRow, on: boolean) => void
  /** Makes a new one, for whoever may. */
  make: (() => void) | null
}): DropList {
  const over = (c: CampRow) => c.until < today
  const all = camps.filter(c => !own || c.co.code === co || has(c.id)).sort((a, b) => yes(has(a.id), has(b.id)) || yes(a.co.code === co, b.co.code === co) || Number(over(a)) - Number(over(b)) || (over(a) ? b.from.localeCompare(a.from) : a.from.localeCompare(b.from)))
  return {
    label: 'Link a campaign', find: true, has,
    items: [
      ...none(all.length, 'No campaigns'),
      ...all.map((c): DropItem => ({ v: c.id, name: c.name, icon: 'ads', note: own && c.co.code !== co ? c.co.name : campDays(c), words: `${c.co.name} ${campFinds(c)}`, do: () => link(c, !has(c.id)) })),
      ...foot('New Campaign', make),
    ],
  }
}

/** Link a task: the open ones by their day, then the finished. */
export function taskList({ tasks, co, own = false, has, link, make }: {
  tasks: readonly TaskPick[]
  co: string
  /** That company's alone: a campaign's. */
  own?: boolean
  has: (task: string) => boolean
  link: (t: TaskPick, on: boolean) => void
  make: (() => void) | null
}): DropList {
  /** Its day says which one it is, where whose it is says nothing. */
  const note = (t: TaskPick) => (!own || t.co?.code !== co ? t.co?.name : t.done ? 'Done' : t.due ? shortDay(t.due) : undefined)
  const all = tasks.filter(t => !own || t.co?.code === co || has(t.id)).sort((a, b) => yes(has(a.id), has(b.id)) || yes(a.co?.code === co, b.co?.code === co) || Number(a.done) - Number(b.done) || (a.done ? b.due.localeCompare(a.due) : (a.due || '9999').localeCompare(b.due || '9999')))
  return {
    label: 'Link a task', find: true, has,
    items: [...none(all.length, 'No tasks'), ...all.map((t): DropItem => ({ v: t.id, name: t.name, note: note(t), words: t.find, do: () => link(t, !has(t.id)) })), ...foot('New Task', make)],
  }
}
