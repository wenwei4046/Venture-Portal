'use client'

import { createContext, useCallback, useContext } from 'react'
import { useRouter } from 'next/navigation'
import { newTaskHref, type TaskLinks } from '@/lib/marketing/new-task-links'

// New Task from anywhere (Marketing View v2, 2026-12-27 — note 08): `const newTask = useNewTask()`, then
// `newTask({ sub: 'CAR', day: '2026-12-28' }, e)` over the page one is on. A plain link to `/marketing/new?…` does the same: the
// view opens it in place. Outside Marketing's frame it goes to that address. This file carries none of the window, so a page
// that opens it is no page of the writes it makes (src/lib/write-pages.test.ts).

export interface MadeTask {
  id: string
  track: string
  /** What its page is opened by: a recurring task's first run, else the task. */
  open: string
}
export interface OpenHow {
  /** Where it was pressed: the window opens out of there. */
  clientX?: number
  clientY?: number
  /** The page stays, and hears what was made. Without it the Work List opens, the new ones on top. */
  onMade?: (made: MadeTask[]) => void
  /** Closed, with nothing made. */
  onClose?: () => void
}
export type OpenTask = (links?: TaskLinks, how?: OpenHow) => void

const NewTaskContext = createContext<OpenTask | null>(null)
export const NewTaskProvider = NewTaskContext.Provider

export function useNewTask(): OpenTask {
  const open = useContext(NewTaskContext)
  const router = useRouter()
  return useCallback((links = {}, how = {}) => (open ? open(links, how) : router.push(newTaskHref(links))), [open, router])
}
/** Marketing's frame around it, or none. */
export const useNewTaskHere = () => useContext(NewTaskContext)
