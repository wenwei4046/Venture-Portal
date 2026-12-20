'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Select } from '@/components/hrv/select'
import { shortDay } from '@/lib/marketing/board'
import { findMinutes, MINUTES_SORTS, sortMinutes, type MinutesList, type MinutesRow, type MinutesSort } from '@/lib/marketing/minutes-list'
import t from '../myspace/task-table.module.css'
import s from './meeting-minutes.module.css'

// Every meeting minutes in one list, drawn as My Space's task table. A row opens its project; + New Task opens one
// written with meeting minutes.

const TONE: Record<MinutesRow['tone'], string> = { draft: t.draft, waiting: t.waiting, red: t.red, done: s.done }
const COL: Record<MinutesSort, string> = { day: s.cDay, title: s.cTitle, project: s.cProject, task: s.cTask, attendees: s.cWho, status: s.cStatus }

export default function MeetingMinutes({ data, canOpen = false }: { data: MinutesList; canOpen?: boolean }) {
  const [q, setQ] = useState('')
  const [sub, setSub] = useState('')
  const [sort, setSort] = useState<MinutesSort>('day')
  const rows = useMemo(() => sortMinutes(findMinutes(data.rows, q, sub), sort), [data.rows, q, sub, sort])
  return (
    <div className={s.page}>
      <section className={t.box} aria-label="Meeting Minutes">
        <div className={t.head}>
          <input type="search" className={s.search} value={q} onChange={e => setQ(e.target.value)} placeholder="Search title, content or person" aria-label="Search minutes" />
          <div className={s.picks}>
            <label className={t.sort}>
              Subsidiary
              <Select plain className={t.sortPick} value={sub} onChange={e => setSub(e.target.value)}>
                <option value="">All</option>
                {data.subs.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </label>
            <label className={t.sort}>
              Sort by
              <Select plain className={t.sortPick} value={sort} onChange={e => setSort(e.target.value as MinutesSort)}>
                {MINUTES_SORTS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </Select>
            </label>
            {canOpen ? <Link href="/marketing/new?minutes=1" className={s.open}>+ New Task</Link> : null}
          </div>
        </div>
        {rows.length ? (
          <table className={`${t.table} ${s.table}`}>
            <thead>
              <tr>
                {MINUTES_SORTS.map(c => (
                  <th key={c.key} scope="col" className={COL[c.key]} aria-sort={sort !== c.key ? undefined : c.key === 'day' ? 'descending' : 'ascending'}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td>{shortDay(r.day)} {r.day.slice(0, 4)}</td>
                  <td><Link href={r.href} className={t.title} title={r.title}>{r.title}</Link></td>
                  <td><span className={t.line}><span aria-hidden="true">{r.emoji}</span><span className={t.cut} title={r.project}>{r.project}</span></span></td>
                  <td>
                    <span className={`${t.cut} ${s.block}`} title={r.task}>{r.task}</span>
                    <span className={t.detail}>{r.trackId}</span>
                  </td>
                  <td><span className={`${t.cut} ${s.block}`} title={r.attendees.join(', ')}>{r.attendees.join(', ') || '—'}</span></td>
                  <td><span className={`${t.status} ${TONE[r.tone]}`} title={r.status}><span className={t.dot} aria-hidden="true" /><span className={t.cut}>{r.status}</span></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className={t.none}>{data.rows.length ? 'No minutes match' : 'No meeting minutes yet'}</div>
        )}
      </section>
    </div>
  )
}
