// What New Task is opened with (Marketing View v2, 2026-12-27 — note 08): the contract of `/marketing/new?…` and of
// `useNewTask()` (components/mkt/newtask/open.ts), which is all a page needs to know of it. Pure.

/** What a page hands to New Task, as its address or as an object. */
export interface TaskLinks {
  /** A company's code. */
  sub?: string
  /** The day it is due. */
  day?: string
  /** The Track ID it is opened from. */
  from?: string
  campaign?: string
  minutes?: string
  /** A line of the billing: a product sold, whose workflows are its tasks. */
  sold?: string
  /** A product by itself: its workflows are the tasks (Builder › Product, *Provide to a brand*). */
  product?: string
  /** A saved workflow, picked. */
  flow?: string
  /** An idea of the Ideation Bank, its words to begin with. */
  idea?: string
  /** One of one's own drafts, by its id. */
  draft?: string
}
/** What the task is made for: linked to it by the one function that runs once it is made (task-for.ts). */
export type TaskFor = Pick<TaskLinks, 'campaign' | 'minutes' | 'sold'>

const KEYS = ['sub', 'day', 'from', 'campaign', 'minutes', 'sold', 'product', 'flow', 'idea', 'draft'] as const
const DAY = /^\d{4}-\d{2}-\d{2}$/
export const NEW_TASK = '/marketing/new'

export function newTaskHref(links: TaskLinks = {}): string {
  const q = new URLSearchParams(KEYS.flatMap(k => (links[k] ? [[k, links[k]]] : [])))
  return q.size ? `${NEW_TASK}?${q}` : NEW_TASK
}
/** …read back. `minutes=1` was the older page's word for "written as minutes": it names none. */
export function taskLinks(q: URLSearchParams | Readonly<Record<string, string | string[] | undefined>>): TaskLinks {
  const get = (k: string) => { const v = q instanceof URLSearchParams ? q.get(k) : q[k]; return typeof v === 'string' ? v.trim() : '' }
  const links: TaskLinks = Object.fromEntries(KEYS.flatMap(k => (get(k) ? [[k, get(k)]] : [])))
  if (links.minutes === '1') delete links.minutes
  if (links.day && !DAY.test(links.day)) delete links.day
  return links
}
