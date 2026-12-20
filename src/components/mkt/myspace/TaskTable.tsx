'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Select } from '@/components/hrv/select'
import { sortTasks, TASK_SORTS, TASK_VIEWS, type TaskRow, type TaskSort, type TaskTableData, type TaskView } from '@/lib/marketing/task-table'
import TaskRows from './TaskRows'
import s from './task-table.module.css'

// My Space's task table (2026-12-20), over the board: one view at a time — My Task, Task Assigned, Task Pending and the
// viewer's own finished ones, Done — by the column picked. Nothing is changed here: a row opens its task, All Task the page.

export default function TaskTable({ data, done }: { data: TaskTableData; done?: TaskRow[] }) {
  const [view, setView] = useState<TaskView | 'done'>('mine')
  const [sort, setSort] = useState<TaskSort>('due')
  const isDone = view === 'done'
  const rows = useMemo(() => sortTasks(view === 'done' ? done ?? [] : data[view], sort, view === 'done'), [data, done, view, sort])
  const none = isDone ? 'No finished task yet' : TASK_VIEWS.find(v => v.key === view)?.none
  return (
    <section className={s.box} aria-label="Tasks">
      <div className={s.head}>
        <div className={s.views} role="group" aria-label="View">
          {TASK_VIEWS.map(v => (
            <button key={v.key} type="button" className={s.view} aria-pressed={view === v.key} onClick={() => setView(v.key)}>
              {v.label}
              <span className={`${s.count}${data[v.key].some(r => r.late > 0) ? ` ${s.countRed}` : ''}`}>{data[v.key].length}</span>
            </button>
          ))}
          {done ? <button type="button" className={s.view} aria-pressed={isDone} onClick={() => setView('done')}>Done</button> : null}
        </div>
        <div className={s.side}>
          <label className={s.sort}>
            Sort by
            <Select plain className={s.sortPick} value={sort} onChange={e => setSort(e.target.value as TaskSort)}>
              {TASK_SORTS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
            </Select>
          </label>
          <Link href="/marketing/tasks" className={s.all}>All Task</Link>
        </div>
      </div>
      {rows.length ? <div className={s.scroll}><TaskRows rows={rows} sort={sort} done={isDone} /></div> : <div className={s.none}>{none}</div>}
    </section>
  )
}
