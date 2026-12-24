import Link from 'next/link'
import { shortDay } from '@/lib/marketing/board'
import type { TaskContent } from '@/lib/marketing/contents'
import { linkPlace } from '@/lib/marketing/posts'
import s from './task.module.css'
import p from './posts.module.css'

// The contents made for a task (2026-12-24): each by its code, where it stands, its day and its link. They are kept in the
// Content Tracker, which goes on following them after the task is done; every step they take is on this task's trail.

export default function TaskContents({ contents }: { contents: TaskContent[] }) {
  if (!contents.length) return null
  return (
    <div>
      <div className={s.secHead}>
        <span className={s.secIcon} aria-hidden="true">🎯</span>
        <span className={s.secTitle}>Contents</span>
      </div>
      <div className={p.list} aria-label="Contents">
        {contents.map(c => (
          <div key={c.id} className={p.row}>
            <span className={p.day}>{c.code}</span>
            <Link href="/marketing/content" className={p.field}>{c.title}</Link>
            <span className={`${p.pill} ${p.draft}`}>{c.overall}</span>
            {c.day ? <span className={p.day}>{shortDay(c.day)}</span> : null}
            {c.postLink ? <span className={p.posted}><a href={c.postLink} target="_blank" rel="noopener noreferrer" className={p.link}>{linkPlace(c.postLink)} ↗</a></span> : null}
          </div>
        ))}
      </div>
    </div>
  )
}
