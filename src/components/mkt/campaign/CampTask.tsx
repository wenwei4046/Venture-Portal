'use client'

import { useLayoutEffect, useRef, type RefObject } from 'react'
import { taskHref, type MktMate } from '@/lib/marketing/work-list'
import type { CampLine } from '@/lib/marketing/campaigns'
import type { MktTaskPage, TaskViewer } from '@/lib/marketing/task'
import Link from 'next/link'
import { Icon } from '../frame/icons'
import { Sign } from '../frame/State'
import { TalkCount } from '../talk'
import TaskPage from '../task/TaskPage'
import type { TaskRead } from './useOpened'
import s from './campaign.module.css'

// One task made for a campaign (note 10): its line — where it stands, the stage now, who and by when — and, pressed, the task
// itself right under it, to be worked on there. A product project has a page of its own kind: its line leads to it.

const EASE = 'cubic-bezier(.2, .8, .2, 1)'
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function CampTask({ line, on, open, read, can, mates, scroller, onFlip, onWarm, onPage, onAgain }: {
  line: CampLine
  /** A comment stands open on it. */
  on: boolean
  open: boolean
  read: TaskRead | undefined
  can: TaskViewer
  mates: readonly MktMate[]
  scroller: RefObject<HTMLDivElement | null>
  onFlip: () => void
  onWarm: () => void
  onPage: (page: MktTaskPage) => void
  onAgain: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const was = useRef(0)
  const shows = open && !!read
  // It slides open from the height it had: from nothing, or from the room kept while it was read.
  useLayoutEffect(() => {
    const el = box.current
    if (!open || !el) {
      was.current = 0
      return
    }
    const from = was.current
    was.current = el.offsetHeight
    if (calm() || el.offsetHeight < 40) return
    const slide = el.animate?.([{ height: `${from}px`, opacity: from ? 1 : 0, overflow: 'hidden' }, { height: `${el.offsetHeight}px`, opacity: 1, overflow: 'hidden' }], { duration: 280, easing: EASE })
    return () => slide?.cancel()
  }, [open, shows])
  const flip = () => {
    const el = box.current
    const slide = open && el && !calm() && el.offsetHeight >= 40 ? el.animate?.([{ height: `${el.offsetHeight}px`, opacity: 1, overflow: 'hidden' }, { height: '0px', opacity: 0, overflow: 'hidden' }], { duration: 180, easing: EASE }) : null
    if (slide) slide.onfinish = onFlip
    else onFlip()
  }
  const inner = (
    <>
      <Sign look={line.stand} part={line.stand.part} />
      <span className={s.what}><span>{line.name}</span><TalkCount id={line.id} code={line.code} className={s.talks} /></span>
      <span className={s.stage}>{line.stage}</span>
      <span className={s.who}>{line.who}</span>
      <time className={line.stand.late ? s.late : undefined} title={line.stand.late ? line.stand.says : undefined}>{line.day}</time>
    </>
  )
  if (line.code.startsWith('MKT-') && !/-D\d+$/.test(line.code)) {
    return <div data-task={line.id}><Link href={taskHref(line.code)} prefetch={false} className={s.task} data-on={on || undefined}>{inner}<Icon name="right" className={s.chev} /></Link></div>
  }
  return (
    <div className={open ? s.opened : undefined} data-task={line.id}>
      <button type="button" className={s.task} data-on={on || undefined} aria-expanded={open} onClick={e => { if (!e.defaultPrevented) flip() }} onPointerEnter={onWarm} onFocus={onWarm}>
        {inner}<Icon name="down" className={s.chev} />
      </button>
      {open ? (
        <div ref={box}>
          {read ? (
            <TaskPage key={line.id} initial={read.page} at={read.at} can={can} mates={mates} files={read.files} lists={read.lists} inside={{ scroller, onPage, again: onAgain }} />
          ) : <div className={s.waits} aria-busy="true" />}
        </div>
      ) : null}
    </div>
  )
}
