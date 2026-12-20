import Link from 'next/link'
import { shortDay } from '@/lib/marketing/board'
import { cardHref } from '@/lib/marketing/my-space'
import { TASK_SORTS, type TaskRow, type TaskSort } from '@/lib/marketing/task-table'
import s from './task-table.module.css'

// The task table itself: My Space's and All Task's. A row opens its task.

const TONE: Record<TaskRow['tone'], string> = { progress: s.progress, draft: s.draft, waiting: s.waiting, red: s.red, done: s.done }
const COL: Record<TaskSort, string | undefined> = { project: s.cProject, status: s.cStatus, title: undefined, due: s.cDue, assignee: s.cWho }

function Row({ r }: { r: TaskRow }) {
  return (
    <tr>
      <td>
        <span className={s.line}><span aria-hidden="true">{r.emoji}</span><span className={s.cut} title={r.project}>{r.project}</span></span>
      </td>
      <td><span className={`${s.status} ${TONE[r.tone]}`} title={r.status}><span className={s.dot} aria-hidden="true" /><span className={s.cut}>{r.status}</span></span></td>
      <td>
        <Link href={cardHref(r)} className={s.title} title={r.title}>{r.title}</Link>
        <span className={s.detail}>{r.detail}</span>
      </td>
      <td className={r.late ? s.late : undefined}>
        {r.due ? shortDay(r.due) : '—'}
        {r.late ? <span className={s.lateBy}>{r.late}d overdue</span> : null}
      </td>
      <td>
        {r.assignee ? (
          <span className={s.line}>
            <span className={s.face} style={{ background: r.assignee.bg }} aria-hidden="true">{r.assignee.name.charAt(0).toUpperCase()}</span>
            <span className={s.cut} title={r.assignee.name}>{r.assignee.name}</span>
          </span>
        ) : 'Not assigned'}
      </td>
    </tr>
  )
}

export default function TaskRows({ rows, sort, done = false, grouped = false }: {
  rows: readonly TaskRow[]
  sort: TaskSort
  /** Finished tasks: the date is the day each was finished, the person whoever opened it. */
  done?: boolean
  /** Under a heading a project. */
  grouped?: boolean
}) {
  const groups = grouped
    ? [...new Set(rows.map(r => r.project))].sort((a, b) => a.localeCompare(b)).map(name => ({ name, rows: rows.filter(r => r.project === name) }))
    : [{ name: '', rows }]
  return (
    <table className={s.table}>
      <thead>
        <tr>
          {TASK_SORTS.map(c => (
            <th key={c.key} scope="col" className={COL[c.key]} aria-sort={sort !== c.key ? undefined : done && c.key === 'due' ? 'descending' : 'ascending'}>
              {done && c.key === 'due' ? 'Done On' : done && c.key === 'assignee' ? 'Opened By' : c.label}
            </th>
          ))}
        </tr>
      </thead>
      {groups.map(g => (
        <tbody key={g.name}>
          {grouped ? (
            <tr className={s.group}>
              <th scope="rowgroup" colSpan={TASK_SORTS.length}>{g.rows[0].emoji} {g.name} <span className={s.count}>{g.rows.length}</span></th>
            </tr>
          ) : null}
          {g.rows.map(r => <Row key={r.key} r={r} />)}
        </tbody>
      ))}
    </table>
  )
}
