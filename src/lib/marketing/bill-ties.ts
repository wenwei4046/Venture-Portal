// A task and the line of the billing it is for (Marketing View v2, 2026-12-27 — the user, on his own live test: "Task page 要有 bill 的 link，已有的
// task 也能连去 bill line"; mig 20261227234000): what a task's page knows of its bill (mkt_task_bill), what a line picks from
// (mkt_sold_tasks), and the way to a line on Billing. The managers', as Billing is, and each its own company's alone. Pure.

import { monthName, monthsSay, type BillKind, type BookLine } from './bill-book'

/** A line a task may be for. `end`: the last month it is billed in; null: until somebody stops it. */
export interface TieLine { id: string; name: string; note: string; kind: BillKind; first: string; end: string | null }
/** What a task's page knows: this month, the line it is for, and those of its company it may be for. */
export interface TaskBill { now: string; on: string | null; lines: TieLine[] }
/** A task a line may have. `on`: it has it; `of`: the other line it is for. */
export interface TieTask { id: string; code: string; name: string; due: string | null; done: boolean; flow: string | null; on: boolean; of: string | null }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const month = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) : null)

/** mkt_task_bill()'s answer; null where there is none: another's than a manager's, or a task billed with its product project. */
export function taskBillFromRow(v: unknown): TaskBill | null {
  const now = isObj(v) ? month(v.now) : null
  if (!isObj(v) || !now) return null
  return {
    now, on: str(v.on) || null,
    lines: rows(v.lines).flatMap(l => {
      const first = month(l.first)
      return str(l.id) && first ? [{ id: str(l.id), name: str(l.name), note: str(l.note), kind: l.kind === 'recurring' ? 'recurring' as const : 'one' as const, first, end: month(l.last) }] : []
    }),
  }
}
/** mkt_sold_tasks()'s answer. */
export const tieTasksFromRow = (v: unknown): TieTask[] => rows(v).flatMap(t => (str(t.id) ? [{
  id: str(t.id), code: str(t.code), name: str(t.name), due: str(t.due) || null, done: t.done === true, flow: str(t.flow) || null, on: t.on === true, of: str(t.of) || null,
}] : []))

/** Monthly ads, Dealers */
export const lineCalled = (l: Pick<BookLine, 'name' | 'note'>) => (l.note.trim() ? `${l.name}, ${l.note.trim()}` : l.name)
/** Which months it is billed in, in short: since Oct 2026 · Oct – Nov 2026 · Dec 2026. */
export const lineWhen = (l: TieLine) => (l.end ? monthsSay(l.first, l.end) : `since ${monthName(l.first)}`)
/** The month a line is looked at in: this one, or the one nearest to it that it is billed in. */
export const lineMonth = (l: Pick<TieLine, 'first' | 'end'>, now: string) => (now < l.first ? l.first : l.end && l.end < now ? l.end : now)
/** Its company's bill of that month, the line open on it. */
export const billHref = (code: string, line: string, at: string, now: string) => `/marketing/billing?co=${encodeURIComponent(code)}${at === now ? '' : `&m=${at}`}&line=${encodeURIComponent(line)}`

/** The lines a task may be for: the one it is for, those billed this month, those to come, then what is over, the latest first. */
export function linesFor(b: TaskBill): TieLine[] {
  const rank = (l: TieLine) => (l.id === b.on ? 0 : l.first <= b.now && (!l.end || l.end >= b.now) ? 1 : l.first > b.now ? 2 : 3)
  return [...b.lines].sort((x, y) => rank(x) - rank(y) || (rank(x) === 2 ? x.first.localeCompare(y.first) : (y.end ?? '9').localeCompare(x.end ?? '9') || y.first.localeCompare(x.first)))
}
/** The tasks a line may have: its own, those of no line, those of another; the open ones first, by their day. */
export const tasksFor = (list: readonly TieTask[]): TieTask[] =>
  [...list].sort((a, b) => Number(b.on) - Number(a.on) || Number(!!a.of) - Number(!!b.of) || Number(a.done) - Number(b.done) || (a.due ?? '9').localeCompare(b.due ?? '9'))
