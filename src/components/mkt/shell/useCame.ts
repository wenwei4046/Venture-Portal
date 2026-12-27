'use client'

import { useEffect, useMemo, useState } from 'react'
import { backIn, HELP, helpIn } from '@/lib/marketing/help'
import { mktNavActive, mktNewPage, mktTaskPage, mktTitle, type MktNavKey } from '@/lib/marketing/nav'
import { WORK_LIST, type Frame } from '../frame/Bar'

type Came = Frame['came'] & { key: MktNavKey | null }
const FROM_WORK: Came = { ...WORK_LIST, key: 'work' }

/** Where the page that is open leads back to (its ‹), in Marketing's own shell and in any other view's. The list a task is opened from: that
 * list's row stays lit (`key`) — New Task is no list: one just made there leads back to where New Task was opened. And a task opened from
 * another, a campaign from a task: ‹ leads back through them, one by one. A manager who works for somebody goes on doing so there (help.ts). */
export function useCame(pathname: string, query: string): { task: boolean; key: MktNavKey | null; came: Frame['came'] } {
  const [list, setList] = useState<Came>(FROM_WORK)
  const [trail, setTrail] = useState<readonly string[]>([])
  const task = mktTaskPage(pathname)
  useEffect(() => {
    setTrail(l => {
      if (!task) return l.length ? [] : l
      const i = l.indexOf(pathname)
      return i < 0 ? [...l, pathname] : l.slice(0, i + 1)
    })
  }, [task, pathname])
  useEffect(() => {
    if (task || mktNewPage(pathname)) return
    const asked = new URLSearchParams(query)
    setList({ href: `${pathname}${query ? `?${query}` : ''}`, label: mktTitle(pathname, asked).title, key: mktNavActive(pathname, asked) })
  }, [task, pathname, query])
  const before = task ? trail.at(-2) : undefined
  const who = task ? helpIn(new URLSearchParams(query).get(HELP)) : null
  const came = useMemo<Frame['came']>(() => {
    const { href, label } = list
    return before ? { href: backIn(before, who), label, says: 'Back' } : { href: task ? backIn(href, who) : href, label }
  }, [list, before, task, who])
  return { task, key: list.key, came }
}
