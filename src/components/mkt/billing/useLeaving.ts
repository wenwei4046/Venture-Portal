'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { NEW_TASK } from '@/lib/marketing/new-task-links'
import { useDrop } from '../frame/Drop'
import { listOf } from '../frame/Layer'

/** A link to another page pressed while something here is not saved: asked about first, where it was pressed. `what`: whose it is; '': nothing. The
 * browser's own way back is not asked — what was not saved stands here when the page is opened next (useBook.ts). */
export function useLeaving(what: string) {
  const { open } = useDrop()
  const router = useRouter()
  useEffect(() => {
    if (!what) return
    const press = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null
      // New Task opens over the page; another window leaves nothing here, and another site is asked about by the browser.
      if (!a || a.target || a.origin !== window.location.origin || a.pathname === window.location.pathname || a.pathname === NEW_TASK) return
      e.preventDefault()
      e.stopPropagation()
      const to = a.pathname + a.search + a.hash
      // A line of a list goes with its list: the question stands where that list was opened.
      const list = a.closest('[data-drop]')
      open((list && listOf.get(list)?.parentElement) || a, {
        label: 'Leave with it not saved?', title: `Not saved: ${what}`,
        items: [{ name: 'Stay', icon: 'back', do: () => undefined }, { name: 'Leave', icon: 'out', do: () => router.push(to) }],
      })
    }
    window.addEventListener('click', press, true)
    return () => window.removeEventListener('click', press, true)
  }, [what, open, router])
}
