'use client'

import { useMemo, useState } from 'react'
import { Select } from '@/components/hrv/select'
import { findTasks, sortTasks, TASK_SORTS, TASK_VIEWS, type DoneRow, type TaskRow, type TaskSort, type TaskTableData, type TaskView } from '@/lib/marketing/task-table'
import TaskRows from '../myspace/TaskRows'
import t from '../myspace/task-table.module.css'
import m from '../meeting-minutes/meeting-minutes.module.css'
import s from './all-tasks.module.css'

// All Task (2026-12-20 — the user: "要看 Task by Project 的方式比较不直接", "希望可以有一个地方可以看 Done Task"): every task
// running, by project; the viewer's three views; every finished one. Searched, by project, sorted. A row opens its task.

export type AllTaskView = 'project' | TaskView | 'done'

export default function AllTasks({ running, data, done, first = 'project' }: { running: TaskRow[]; data: TaskTableData; done: DoneRow[]; first?: AllTaskView }) {
  const [view, setView] = useState<AllTaskView>(first)
  const [q, setQ] = useState('')
  const [project, setProject] = useState('')
  const [sort, setSort] = useState<TaskSort>('due')
  const [mine, setMine] = useState(false)
  const isDone = view === 'done'
  const all: TaskRow[] = view === 'project' ? running : view === 'done' ? done : data[view]
  const rows = useMemo(() => {
    const from: readonly TaskRow[] = view === 'done' && mine ? done.filter(r => r.mine) : all
    return sortTasks(findTasks(from, q, project), sort, view === 'done')
  }, [view, mine, done, all, q, project, sort])
  const projects = useMemo(() => [...new Set([...running, ...done, ...data.mine, ...data.assigned, ...data.pending].map(r => r.project))].sort((a, b) => a.localeCompare(b)), [running, done, data])
  const none = all.length ? 'No task matches' : isDone ? 'No finished task yet' : view === 'project' ? 'No task running' : TASK_VIEWS.find(v => v.key === view)?.none
  return (
    <div className={m.page}>
      <section className={t.box} aria-label="All Task">
        <div className={t.head}>
          <div className={t.views} role="group" aria-label="View">
            <button type="button" className={t.view} aria-pressed={view === 'project'} onClick={() => setView('project')}>
              Project<span className={t.count}>{running.length}</span>
            </button>
            {TASK_VIEWS.map(v => (
              <button key={v.key} type="button" className={t.view} aria-pressed={view === v.key} onClick={() => setView(v.key)}>
                {v.label}<span className={`${t.count}${data[v.key].some(r => r.late > 0) ? ` ${t.countRed}` : ''}`}>{data[v.key].length}</span>
              </button>
            ))}
            <button type="button" className={t.view} aria-pressed={isDone} onClick={() => setView('done')}>
              Done<span className={t.count}>{done.length}</span>
            </button>
          </div>
        </div>
        <div className={t.head}>
          <input type="search" className={m.search} value={q} onChange={e => setQ(e.target.value)} placeholder="Search task, Track ID or person" aria-label="Search tasks" />
          <div className={m.picks}>
            {isDone ? <label className={s.mine}><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> Only mine</label> : null}
            <label className={t.sort}>
              Project
              <Select plain className={t.sortPick} value={project} onChange={e => setProject(e.target.value)}>
                <option value="">All</option>
                {projects.map(x => <option key={x} value={x}>{x}</option>)}
              </Select>
            </label>
            <label className={t.sort}>
              Sort by
              <Select plain className={t.sortPick} value={sort} onChange={e => setSort(e.target.value as TaskSort)}>
                {TASK_SORTS.map(o => <option key={o.key} value={o.key}>{isDone && o.key === 'due' ? 'Done On' : isDone && o.key === 'assignee' ? 'Opened By' : o.label}</option>)}
              </Select>
            </label>
          </div>
        </div>
        {rows.length ? <TaskRows rows={rows} sort={sort} done={isDone} grouped={view === 'project'} /> : <div className={t.none}>{none}</div>}
      </section>
    </div>
  )
}
