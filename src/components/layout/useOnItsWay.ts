'use client'

import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react'
import { onNavigationStart } from '@/lib/nav-progress'
import { heldInMemory } from '@/lib/route-freshen'

// The page that was pressed for, from the press until the router has it on the screen (2026-12-27). Until then a page's skeleton stood
// at once only where Next had fetched it ahead: two requests for every link in view, and all of them again after each write. Nobody need
// ask the server what a skeleton looks like: the shell draws it itself (components/mkt/shell/Coming.tsx), for a link, a push and Back
// alike, and no link of Marketing's is fetched ahead any more — .claude/rules/portal-wide/speed.md.

/** A page the router still holds is on the screen by then: a skeleton before it would only flash. */
export const DRAWN_MS = 120
/** Nothing is on its way this long: what was left stands there again (as the progress line stands down, NavProgress.tsx). */
export const STALL_MS = 15_000

interface Aim { href: string; held: boolean }

/** The address one is on the way to, while there is nothing of it to be seen yet; else null.
 * `here`: the page on the screen, its path and query — on Back the browser's address is the next one's already.
 * `another`: whether an address is another page than that one — a page that changes its own address is not left. */
export function useOnItsWay(here: string, another: (from: URL, to: URL) => boolean): string | null {
  // Set in a transition begun inside the router's own, so React keeps it until that one is on the screen (as NavProgress does).
  const [aim, setAim] = useOptimistic<Aim | null>(null)
  /** How long this one has been on its way, where that says something of it. */
  const [late, setLate] = useState<{ aim: Aim; how: 'slow' | 'never' } | null>(null)
  const now = useRef({ here, another })
  now.current = { here, another }
  useEffect(() => onNavigationStart(nav => {
    if (!nav) return
    const from = new URL(now.current.here, window.location.origin)
    const to = new URL(nav.url, window.location.href)
    const left = to.origin === from.origin && now.current.another(from, to)
    const next = left ? { href: `${to.pathname}${to.search}`, held: heldInMemory(to.pathname, performance.now(), nav.how === 'traverse') } : null
    startTransition(() => setAim(next))
  }), [setAim])
  useEffect(() => {
    if (!aim) return
    const come = aim.held ? setTimeout(() => setLate({ aim, how: 'slow' }), DRAWN_MS) : null
    const stall = setTimeout(() => setLate({ aim, how: 'never' }), STALL_MS)
    return () => {
      if (come) clearTimeout(come)
      clearTimeout(stall)
    }
  }, [aim])
  const how = late?.aim === aim ? late?.how : undefined
  if (!aim || how === 'never') return null
  return !aim.held || how ? aim.href : null
}
