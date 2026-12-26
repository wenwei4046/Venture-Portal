'use client'

import { useMemo, type RefObject } from 'react'
import type { MktTaskPage, TaskViewer } from '@/lib/marketing/task'
import type { MktMate } from '@/lib/marketing/work-list'
import { useBeside } from '../campaign/useOpened'
import TaskPage, { type TaskInside } from '../task/TaskPage'
import s from './minutes.module.css'

/** One of the tasks the minutes are linked to, at work beside them (note 09, picture 09b): the task's own page, scrolling by itself —
 * under them, and with the page, where there is no room. One that is not there any more leaves the place empty. */
export default function Beside({ task, can, mates, box, page, onPage }: {
  task: string
  can: TaskViewer
  mates: readonly MktMate[]
  /** Where it stands. */
  box: RefObject<HTMLDivElement | null>
  /** The page, which scrolls it where it stands under them. */
  page: RefObject<HTMLDivElement | null>
  onPage: (next: MktTaskPage) => void
}) {
  const { read, keep, again } = useBeside(task)
  const inside = useMemo<TaskInside>(() => ({
    whole: true, again, onPage: next => { keep(next); onPage(next) },
    scroller: { get current() { const el = box.current; return el && el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible' ? el : page.current } },
  }), [box, page, keep, again, onPage])
  return (
    <div className={s.task} ref={box} role="region" aria-label="Task" data-task={task} tabIndex={-1}>
      {read ? <TaskPage key={task} initial={read.page} at={read.at} can={can} mates={mates} files={read.files} lists={read.lists} inside={inside} /> : <div className={s.wait} aria-busy={read === undefined} />}
    </div>
  )
}
