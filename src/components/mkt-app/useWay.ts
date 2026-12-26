'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { openLayers } from '@/components/hrv/overlay'
import { Way, type WayEntry } from '@/lib/mkt-app/way'

// The Marketing app's way back (lib/mkt-app/way.ts) on the browser's own history. What pushes and rewrites an entry — the
// router, a page that keeps its place in its address — is watched, never changed but for one thing: a page opened from a sheet
// takes the place of the sheet's step.

const KEPT = 'mkt-app-way'
const kept = (): WayEntry[] => {
  try {
    const list: unknown = JSON.parse(sessionStorage.getItem(KEPT) ?? '[]')
    return Array.isArray(list) ? list.filter((e): e is WayEntry => typeof e?.href === 'string' && typeof e?.step === 'number') : []
  } catch {
    return []
  }
}
const keep = (list: readonly WayEntry[]) => {
  try { sessionStorage.setItem(KEPT, JSON.stringify(list)) } catch { /* a private window: what lies under a page is not known after a reload */ }
}
const hrefNow = () => `${location.pathname}${location.search}${location.hash}`
const hrefOf = (url: string | URL | null | undefined) => {
  if (url === null || url === undefined) return undefined
  const to = new URL(url, location.href)
  return `${to.pathname}${to.search}${to.hash}`
}

export interface AppWay {
  /** The address of the page under this one; null: nothing of the app's. */
  under: () => string | null
  /** Back to it; false where there is none. */
  back: () => boolean
  /** Another page in this one's place. */
  swap: (href: string) => void
}
/** Said once the browser's move is over: the router answers that move too, and drops what it was asked before it. */
const after = (then: () => void) => void window.setTimeout(then)

/** `on`: the app's frame stands (never on a computer). */
export function useWay(on: boolean): AppWay {
  const router = useRouter()
  const go = useRef(router)
  go.current = router
  const [ref] = useState<{ way: Way | null }>(() => ({ way: null }))
  useEffect(() => {
    if (!on) return
    const h = window.history
    const push = h.pushState
    const replace = h.replaceState
    const swap = (href: string) => after(() => go.current.replace(href))
    const way = new Way(
      {
        state: () => h.state,
        href: hrefNow,
        push: (state, url) => push.call(h, state, '', url),
        replace: (state, url) => replace.call(h, state, '', url),
        go: n => h.go(n),
      },
      {
        count: openLayers.count,
        // One that asked something first, or went back a step within itself, stands on: it has its step again.
        closeTop: () => { openLayers.closeTop(); later() },
      },
      kept(), keep, swap,
    )
    ref.way = way
    let timer = 0
    // One closed as another opens is no move at all.
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => way.layersMoved(), 0)
    }
    const ours = {
      push: (state: unknown, _: string, url?: string | URL | null) => (ref.way === way ? way.pushed(state, hrefOf(url)) : push.call(h, state, '', url)),
      replace: (state: unknown, _: string, url?: string | URL | null) => (ref.way === way ? way.replaced(state, hrefOf(url)) : replace.call(h, state, '', url)),
    }
    h.pushState = ours.push
    h.replaceState = ours.replace
    const popped = () => way.popped()
    window.addEventListener('popstate', popped, true)
    const quiet = openLayers.watch(later)
    later()
    return () => {
      quiet()
      window.clearTimeout(timer)
      window.removeEventListener('popstate', popped, true)
      ref.way = null
      // Whoever wrapped them meanwhile keeps its own; ours then only passes on.
      if (h.pushState === ours.push) h.pushState = push
      if (h.replaceState === ours.replace) h.replaceState = replace
    }
  }, [on, ref])
  return useMemo<AppWay>(() => ({
    under: () => ref.way?.under() ?? null,
    back: () => ref.way?.back() ?? false,
    swap: href => (ref.way ? ref.way.settle(() => after(() => go.current.replace(href))) : go.current.replace(href)),
  }), [ref])
}
