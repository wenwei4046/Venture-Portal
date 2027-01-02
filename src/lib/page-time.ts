import { navigationTimes, subscribeSkeletons, visibleSkeletons } from './nav-progress'

/**
 * How long somebody waited for a page (2027-01-02: System Health, which page is slow): from the press — or, of the first page of a window,
 * from its address being asked for — until nothing of it is on its way and it is drawn. It goes with the row the NEXT page writes of its
 * opening (`lib/page-view.ts`): a page's own row is written as it is opened, before anybody can know how long it takes, and must not wait.
 */
export interface PageTime {
  path: string
  ms: number
  first: boolean
}

/** Nobody waits longer: a computer that slept in between would say an hour. */
const MOST = 60_000
/** Left after this long and still not there, it was as slow as that at the least. */
const GAVE_UP = 3_000
/** In the tab, so that it is there after the F5 a slow page gets. */
const KEPT = 'vp-page-time'
/** What the last page was counted from. The address may change again without a press. */
let counted: number | null = null

const pathOf = (address: string) => new URL(address, window.location.origin).pathname

/**
 * When the wait for this page began: 0, as the window was opened with it, or the press that led to it. Null where nobody waited: a sign-in
 * and a save go on to another page by themselves, and what was typed before that was no waiting.
 */
function beganFor(path: string): number | null {
  const { startedAt, startedFor } = navigationTimes()
  if (startedAt !== null) return startedFor !== null && pathOf(startedFor) === path ? startedAt : null
  const [opened] = performance.getEntriesByType('navigation')
  return opened && pathOf(opened.name) === path ? 0 : null
}

/** What was waited for last, once. */
export function takePageTime(): PageTime | null {
  try {
    const said = window.sessionStorage.getItem(KEPT)
    window.sessionStorage.removeItem(KEPT)
    return said ? (JSON.parse(said) as PageTime) : null
  } catch {
    return null
  }
}

/** Begins to wait for a page that is being opened. Returns what to call once it is left. */
export function timePage(pathname: string): () => void {
  const began = beganFor(pathOf(pathname))
  if (began === null || began === counted || document.visibilityState !== 'visible') return () => undefined
  counted = began
  const since = () => performance.now() - began
  let open = true
  const over = (ms: number) => {
    if (!open) return
    open = false
    stop()
    document.removeEventListener('visibilitychange', leave)
    document.removeEventListener('DOMContentLoaded', look)
    try {
      if (ms <= MOST) window.sessionStorage.setItem(KEPT, JSON.stringify({ path: pathname, ms: Math.round(ms), first: began === 0 } satisfies PageTime))
    } catch {
      // A browser that keeps nothing: then nothing is known of this one.
    }
  }
  const leave = () => over(since() >= GAVE_UP ? since() : Infinity)
  // The first page of a window comes as one long document, and React never sees the skeletons in it: it is there once that has ended.
  const look = () => { requestAnimationFrame(() => { if (visibleSkeletons() === 0 && document.readyState !== 'loading') over(since()) }) }
  const stop = subscribeSkeletons(look)
  document.addEventListener('visibilitychange', leave)
  document.addEventListener('DOMContentLoaded', look)
  look()
  return leave
}
