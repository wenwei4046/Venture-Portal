'use client'

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { LOOK_ZOOM, type Look } from '@/lib/marketing/look'
import { NEW_TASK, taskLinks, type TaskLinks } from '@/lib/marketing/new-task-links'
import { DropHost, useDrop } from '../frame/Drop'
import { GroundProvider } from '../frame/Layer'
import { useSay } from '../frame/Say'
import { groundStyle, MKT_GROUND } from '../shell/MktPage'
import { madeRows, WORK_PAGE } from '../work/made'
import { NewTaskProvider, type MadeTask, type OpenHow, type OpenTask } from './open'

// Holds New Task over every page of Marketing's (note 08): `useNewTask()` opens it, and so does a plain press on any link to its
// address — in place, over the page one is on. It is read as soon as one is about to press. Once a task is made the Work List
// opens with it on top, unless the page that opened it asked to hear of it. No page may import this file: the writes in it are
// New Task's alone (src/lib/write-pages.test.ts). The frame carries none of the window until then: what this file names of it,
// it names through `load`.

const load = () => import('./NewTaskWindow')
const Window = lazy(load)

interface Open { n: number; links: TaskLinks; how: OpenHow; back: HTMLElement | null }

/** The link to New Task a press was on; none for another window's. */
function linkOf(t: EventTarget | null): HTMLAnchorElement | null {
  const a = t instanceof Element ? t.closest<HTMLAnchorElement>('a[href]') : null
  return a && !a.target && a.origin === window.location.origin && a.pathname === NEW_TASK ? a : null
}

export default function NewTaskHost({ who, may, look, children }: {
  /** The login. */
  who: string
  /** Whoever may make a task, and is not viewing as somebody. */
  may: boolean
  look: Look
  children: ReactNode
}) {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const { by } = useDrop()
  const { say, said } = useSay()
  const [open, setOpen] = useState<Open | null>(null)
  // Another page: it goes with the one it stood over, and what was typed is kept.
  const [page, setPage] = useState(pathname)
  if (page !== pathname) {
    setPage(pathname)
    setOpen(null)
  }
  const times = useRef(0)
  /** What opened the list a press is in: the keys go back there. */
  const opener = useRef(by)
  opener.current = by

  const warm = useCallback(() => void load().then(m => m.warm(who)).catch(() => undefined), [who])
  const start = useCallback<OpenTask>((links = {}, how = {}) => {
    const on = document.activeElement
    const from = opener.current ?? (on instanceof HTMLElement && on !== document.body ? on : null)
    // A line of a list goes with its list.
    setOpen({ n: ++times.current, links, how, back: from?.closest('[data-opt]') ? document.querySelector<HTMLElement>('[data-new]') : from })
  }, [])

  useEffect(() => {
    if (!may) return
    const press = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = linkOf(e.target)
      if (!a) return
      e.preventDefault()
      start(taskLinks(new URLSearchParams(a.search)), e.clientX || e.clientY ? { clientX: e.clientX, clientY: e.clientY } : {})
    }
    const near = (e: Event) => { if (linkOf(e.target) || (e.target instanceof Element && e.target.closest('[data-new]'))) warm() }
    document.addEventListener('click', press, true)
    document.addEventListener('pointerover', near, { passive: true })
    document.addEventListener('focusin', near)
    // Its code, once there is nothing better to do.
    const idle = window.setTimeout(() => void load().catch(() => undefined), 3000)
    return () => {
      document.removeEventListener('click', press, true)
      document.removeEventListener('pointerover', near)
      document.removeEventListener('focusin', near)
      window.clearTimeout(idle)
    }
  }, [may, start, warm])

  const shut = useCallback(() => {
    setOpen(null)
    open?.how.onClose?.()
  }, [open])
  const made = useCallback((list: MadeTask[]) => {
    setOpen(null)
    if (open?.how.onMade) return open.how.onMade(list)
    // A recurring task's first run, then the task itself.
    madeRows(list.flatMap(m => [m.open, m.id]), pathname === WORK_PAGE)
    if (pathname === NEW_TASK) router.replace(WORK_PAGE)
    else if (pathname !== WORK_PAGE) router.push(WORK_PAGE)
  }, [open, pathname, router])

  const ground = useMemo(() => ({ className: MKT_GROUND, style: groundStyle(look) }), [look])
  return (
    <NewTaskProvider value={may ? start : null}>
      {children}
      <GroundProvider value={ground}>
        {open ? (
          <DropHost at={pathname}>
            <Suspense fallback={null}>
              <Window key={open.n} who={who} zoom={LOOK_ZOOM[look.size]} links={open.links} how={open.how} back={open.back} say={say} onShut={shut} onMade={made} />
            </Suspense>
          </DropHost>
        ) : null}
        {said}
      </GroundProvider>
    </NewTaskProvider>
  )
}
