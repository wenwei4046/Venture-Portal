// Working Buddy, what the portal keeps and hands over (`mkt_buddy()` / `mkt_buddy_save(patch)`, mig 20261224170000): the
// person's choice, their birthday, the snacks eaten, and the work as the buddies see it — a task is one stage of a
// project, its kind read from its name as the Workload reads it. Pure.

import dayjs from 'dayjs'
import { kindOf } from '../plan-weeks'
import { cleanFed, cleanSet, snacks, type BuddySet, type BuddyTask } from './rules'

export interface BuddyData {
  set: BuddySet
  /** One's own birthday, MM-DD; '' — not said. */
  bday: string
  fed: string[]
  /** What to call the person: their first name on the roster. */
  first: string
  tasks: BuddyTask[]
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const BDAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const bdayOf = (set: unknown) => (isObject(set) && BDAY.test(text(set.bday)) ? text(set.bday) : '')

/** "MEI" on the roster is Mei to a buddy; a name written its own way stays as it is. */
export const spoken = (name: string) => (name.length > 2 && name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name)

export function choiceFromRow(row: unknown): Pick<BuddyData, 'set' | 'bday' | 'fed'> {
  const r = isObject(row) ? row : {}
  return { set: cleanSet(r.set), bday: bdayOf(r.set), fed: cleanFed(r.fed) }
}

export function buddyFromRow(row: unknown): BuddyData {
  const r = isObject(row) ? row : {}
  const tasks: BuddyTask[] = []
  for (const t of Array.isArray(r.tasks) ? r.tasks : []) {
    if (!isObject(t) || typeof t.p !== 'string' || typeof t.i !== 'number') continue
    const doneAt = text(t.doneAt) || null
    tasks.push({
      id: `${t.p}:${t.i}`, title: text(t.title), due: text(t.due) || null, done: !!doneAt, doneAt,
      kind: kindOf({ kind: 'due', icon: '', line2: text(t.stage) }), days: Math.max(1, Math.round(Number(t.days)) || 1), mine: t.mine === true,
    })
  }
  return { ...choiceFromRow(r), first: spoken(text(r.first)), tasks }
}

/** A choice as it is kept. */
export const choiceToRow = (set: BuddySet, bday: string) => ({ ...cleanSet(set), ...(BDAY.test(bday) ? { bday } : {}) })

/** Snacks waiting on the plate. */
export const waiting = (d: BuddyData, now = Date.now()) => snacks(d.tasks, { now, fed: d.fed }).length

/** Their birthday is `today`, or was in the last three days (the 29th of February is the 28th in other years). */
export function birthdayOn(bday: string, today: string): 'bday' | 'bdlate' | null {
  if (!BDAY.test(bday)) return null
  const now = dayjs(today)
  for (let back = 0; back <= 3; back++) {
    const d = now.subtract(back, 'day')
    const feb = bday === '02-29' && d.format('MM-DD') === '02-28' && d.add(1, 'day').format('MM') === '03'
    if (d.format('MM-DD') === bday || feb) return back ? 'bdlate' : 'bday'
  }
  return null
}
/** The days of a month, for the birthday's picker. */
export const daysIn = (month: number) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31
