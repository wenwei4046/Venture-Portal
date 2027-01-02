import { navigationTimes, subscribeSkeletons, visibleSkeletons } from './nav-progress'
import { logPageView } from './page-view'

/** Nobody waits longer: a computer that slept in between would say an hour. */
const MOST = 60_000
/** Left after this long and still not there, it was as slow as that at the least. */
const GAVE_UP = 3_000
/** What the last page was counted from: a press, or the window's own beginning. The address may change again without either. */
let counted: number | null = null
/** Whether the window was opened with this page. Signed in, one goes on to another without a press, and it did not take as long as the typing. */
function openedWith(pathname: string): boolean {
  const [entry] = performance.getEntriesByType('navigation')
  return entry !== undefined && new URL(entry.name).pathname === pathname.split('?')[0]
}

/**
 * Writes that somebody opened a page, and how long it took (2027-01-02: System Health, which page is slow): from the press — or, of the first
 * page of a window, from its address being asked for — until nothing of it is on its way (RouteSkeleton). One row, as before, only a moment
 * later. What nobody looked at says no time. Returns what to call once the page is left.
 */
export function logPageOpened(pathname: string): () => void {
  const { startedAt } = navigationTimes()
  const began = startedAt ?? (openedWith(pathname) ? 0 : null)
  if (began === null || began === counted || document.visibilityState !== 'visible') {
    logPageView(pathname)
    return () => undefined
  }
  counted = began
  const since = () => performance.now() - began
  let open = true
  const say = (ms: number | null) => {
    if (!open) return
    open = false
    stop()
    document.removeEventListener('visibilitychange', away)
    logPageView(pathname, ms === null || ms > MOST ? null : { ms: Math.round(ms), first: startedAt === null })
  }
  const away = () => say(null)
  // Drawn, and not only there: a frame later.
  const look = () => { requestAnimationFrame(() => { if (visibleSkeletons() === 0) say(since()) }) }
  const stop = subscribeSkeletons(look)
  document.addEventListener('visibilitychange', away)
  look()
  return () => say(since() >= GAVE_UP ? since() : null)
}
