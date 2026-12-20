'use client'

import Link from 'next/link'
import { useState } from 'react'
import { shortDay } from '@/lib/marketing/board'
import type { PersonCard, TrackTask } from '@/lib/marketing/tracking'
import t from '../myspace/task-table.module.css'
import m from '../meeting-minutes/meeting-minutes.module.css'
import s from './team.module.css'

// Team Workload (2026-12-20 — the user: "Senior 看不到 Junior / exec 的 Task（要去看他们的时间和工作量）"): each person's tasks
// now, how long each has been on its stage, and how full they are. Read only; a row opens its task.

const TONE: Record<TrackTask['tone'], string> = { red: t.red, waiting: t.waiting, risk: t.waiting, ok: t.progress }
const LOAD: Record<PersonCard['loadTone'], string> = { over: s.over, full: s.full, free: s.free, some: s.some }
export type WorkPerson = Pick<PersonCard, 'id' | 'name' | 'role' | 'capacity' | 'load' | 'loadLabel' | 'loadTone'>

const days = (n: number) => (n < 1 ? '< 1 day' : `${Math.floor(n)} day${Math.floor(n) === 1 ? '' : 's'}`)

export default function TeamWorkload({ people }: { people: WorkPerson[] }) {
  const [q, setQ] = useState('')
  const word = q.trim().toLowerCase()
  const shown = people.filter(p => !word || `${p.name} ${p.role}`.toLowerCase().includes(word))
  return (
    <div className={m.page}>
      <div className={s.bar}>
        <input type="search" className={m.search} value={q} onChange={e => setQ(e.target.value)} placeholder="Search person" aria-label="Search person" />
      </div>
      {shown.map(p => (
        <section key={p.id} className={t.box} aria-label={p.name}>
          <div className={t.head}>
            <div className={s.who}><span className={s.name}>{p.name}</span>{p.role ? <span className={s.role}>{p.role}</span> : null}</div>
            <div className={s.load}>
              <span className={`${s.track} ${LOAD[p.loadTone]}`} aria-hidden="true">
                <span style={{ width: `${Math.min(100, (p.load.length / Math.max(1, p.capacity)) * 100)}%` }} />
              </span>
              <span>{p.load.length} / {p.capacity} · {p.loadTone === 'some' ? 'Has room' : p.loadLabel}</span>
            </div>
          </div>
          {p.load.length ? (
            <table className={t.table}>
              <thead>
                <tr>
                  <th scope="col" className={s.cProject}>Project</th>
                  <th scope="col" className={s.cStatus}>Status</th>
                  <th scope="col">Task Name</th>
                  <th scope="col" className={s.cDay}>Due Date</th>
                  <th scope="col" className={s.cDay}>Time on Stage</th>
                </tr>
              </thead>
              <tbody>
                {p.load.map(x => (
                  <tr key={x.projectId}>
                    <td><span className={t.line}><span aria-hidden="true">{x.sub?.emoji ?? '🏢'}</span><span className={t.cut}>{x.sub?.name ?? '—'}</span></span></td>
                    <td><span className={`${t.status} ${TONE[x.tone]}`} title={x.why}><span className={t.dot} aria-hidden="true" /><span className={t.cut}>{x.why}</span></span></td>
                    <td>
                      <Link href={`/marketing/projects/${encodeURIComponent(x.trackId)}`} className={t.title} title={x.title}>{x.title}</Link>
                      <span className={t.detail}>Stage {x.cur + 1}/{x.stages.length} · {x.stageName}</span>
                    </td>
                    <td>{x.due ? shortDay(x.due) : '—'}</td>
                    <td>{days(x.days)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      ))}
      {shown.length ? null : <div className={t.none}>{people.length ? 'Nobody matches' : 'Nobody on the team yet'}</div>}
    </div>
  )
}
