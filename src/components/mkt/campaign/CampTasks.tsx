'use client'

import type { RefObject } from 'react'
import type { CampLine } from '@/lib/marketing/campaigns'
import type { MktTaskPage, TaskViewer } from '@/lib/marketing/task'
import { taskHref, type MktMate } from '@/lib/marketing/work-list'
import { useMenu } from '../frame/Drop'
import { useTalk, useTalkOn } from '../talk'
import Talk from '../talk/Talk'
import CampTask from './CampTask'
import type { TaskRead } from './useOpened'

// The tasks made for a campaign (note 10), a line each, opened right under it. A right click on a line is about that task: a
// comment on it, its own page, taking it off the campaign; the task open under its line has its own.

interface Lines {
  lines: readonly CampLine[]
  open: readonly string[]
  readOf: (task: string) => TaskRead | undefined
  can: TaskViewer
  mates: readonly MktMate[]
  scroller: RefObject<HTMLDivElement | null>
  onFlip: (task: string) => void
  onWarm: (task: string) => void
  onPage: (page: MktTaskPage) => void
  /** What its page shows is not so any more: it is read again. */
  onAgain: (task: string) => void
  /** Takes a task off the campaign; none for whoever may not link. */
  onOff: ((task: string) => void) | null
}

export default function CampTasks(props: Lines) {
  return <Talk><Rows {...props} /></Talk>
}

function Rows({ lines, open, readOf, can, mates, scroller, onFlip, onWarm, onPage, onAgain, onOff }: Lines) {
  const talk = useTalk()
  const talking = useTalkOn()
  const hands = useMenu((el, at) => {
    const box = el.closest<HTMLElement>('[data-task]')
    const l = box && lines.find(x => x.id === box.dataset.task)
    if (!box || !l || box.querySelector('article')?.contains(el)) return null
    const row = (box.firstElementChild ?? box) as HTMLElement
    const say = talk.row(row, at, { code: l.code, name: l.name })
    return {
      el: row, list: {
        label: l.name,
        items: [...say, { name: 'Full page', icon: 'right', gap: say.length > 0, href: taskHref(l.code) }, ...(onOff ? [{ name: 'Take off the campaign', icon: 'x' as const, gap: true, do: () => onOff(l.id) }] : [])],
      },
    }
  })
  return (
    <div {...hands}>
      {lines.map(l => (
        <CampTask
          key={l.id} line={l} on={l.code === talking} open={open.includes(l.id)} read={readOf(l.id)} can={can} mates={mates} scroller={scroller}
          onFlip={() => onFlip(l.id)} onWarm={() => onWarm(l.id)} onPage={onPage} onAgain={() => onAgain(l.id)}
        />
      ))}
    </div>
  )
}
