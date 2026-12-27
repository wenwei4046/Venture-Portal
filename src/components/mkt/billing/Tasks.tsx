'use client'

import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import { shortDay } from '@/lib/marketing/board'
import { leftOf, type BookLine } from '@/lib/marketing/bill-book'
import { tasksFor, tieTasksFromRow, type TieTask } from '@/lib/marketing/bill-ties'
import { createClient } from '@/lib/supabase/client'
import { useDrop, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import b from './billing.module.css'

type Tie = (line: BookLine, task: TieTask, on: boolean) => void

/** Its company's tasks (mkt_sold_tasks), on one's own session: a Server Action would wait in line behind a save. null: it could not be read. */
async function readTasks(line: string): Promise<TieTask[] | null> {
  const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_sold_tasks', { p_sold: line })
  return error ? null : tieTasksFromRow(data)
}

/** Its company's tasks to pick from — those of this line ticked, those of another by its name —, read as the list opens. Pressed, one is this line's, or no longer. */
function tieList(line: BookLine, tie: Tie): DropList {
  const list: DropList = { label: 'Link a task', find: true, fit: true, end: true }
  const only = (name: string): DropList => ({ ...list, items: [{ name, off: true }] })
  const mine = (id: string) => line.tasks.some(t => t.id === id)
  return {
    ...only('Reading the tasks…'),
    read: async () => {
      const all = await readTasks(line.id).catch(() => null)
      if (!all) return only('They could not be read')
      if (!all.length) return only('No tasks')
      return {
        ...list, has: mine,
        items: tasksFor(all).map((t): DropItem => ({
          v: t.id, name: t.name, icon: 'task', words: `${t.code} ${t.of ?? ''}`, note: !mine(t.id) && t.of ? t.of : t.done ? 'Done' : t.due ? shortDay(t.due) : undefined, do: () => tie(line, t, !mine(t.id)),
        })),
      }
    },
  }
}

/** A line's tasks, in words (2026-12-27 — the user: "Start the tasks 只有 icon，加字"). None yet: New Task with the product's workflows, for this company, or one that exists already. Those it
 * has are listed; what none of them covers yet is started after them. */
export default function Tasks({ line, co, tie }: { line: BookLine; co: string; tie: Tie }) {
  const { choose } = useDrop()
  const flows = line.items.filter(i => i.flow)
  const href = `/marketing/new?sub=${encodeURIComponent(co)}&sold=${line.id}`
  const pill = `${f.btn} ${b.tasks}`
  if (!line.tasks.length) {
    return (
      <>
        {!flows.length ? null : flows.some(i => i.saved) ? <Link className={pill} href={href} prefetch={false}><Icon name="task" />Start the tasks</Link> : (
          // Nothing can be started from a workflow nobody saved: the way to where it is.
          <Link className={pill} href={`/marketing/workflows${flows.length > 1 ? '' : `?w=${flows[0].flow}`}`} prefetch={false}><Icon name="flow" />Save {flows.length > 1 ? 'its workflows' : flows[0].name} first</Link>
        )}
        <button type="button" className={pill} aria-haspopup="menu" onClick={e => choose(e, tieList(line, tie))}><Icon name="link" />Link a task</button>
      </>
    )
  }
  const some = line.tasks.some(t => t.covers && flows.some(i => i.flow === t.flow))
  return (
    <button
      type="button" className={pill} aria-haspopup="menu"
      onClick={e => choose(e, {
        label: 'Tasks', end: true,
        items: [
          ...line.tasks.map(t => ({ name: t.name, note: t.done ? 'Done' : t.code, icon: 'task' as const, href: `/marketing/projects/${encodeURIComponent(t.code)}`, v: t.id })),
          ...(leftOf(line) ? [{ name: some ? 'Start the rest' : 'Start again', icon: 'plus' as const, gap: true, href }] : []),
          { name: 'Link a task', icon: 'link' as const, gap: !leftOf(line), way: 'next' as const, do: (next: (l: DropList) => void) => next(tieList(line, tie)) },
        ],
      })}
    >
      <Icon name="task" />{line.tasks.length > 1 ? `${line.tasks.length} tasks` : '1 task'}
    </button>
  )
}
