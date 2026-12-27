import { onNavigationStart } from './nav-progress'
import { staleInMemory } from './route-freshen'

// What a page reads again by itself (2026-12-27): with another page, as the window is looked at again, after a write. Each of them asked
// at each of these, and often twice for one — the window came back, and the page it had drawn again asked once more. Now one rule, the one
// a page from the router's memory has (route-freshen.ts): what is less than a minute old is shown as it is. After a write it is read
// whatever its age.

export const FRESH_MS = 60_000

/** When the window was last left, by the day's clock: performance.now(), which dates the pages, stands still while a phone sleeps. */
let left = Infinity
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') left = Date.now() })
/** Asked as the window comes back: the page on the screen was read a minute ago or longer, and is worth reading again. */
export const pageIsOld = () => Date.now() - left >= FRESH_MS || staleInMemory(window.location.pathname, performance.now())

// ── Was the shell drawn again by a write, or by itself ──
// The layout hands the shell another object each time the server draws it again. Nobody says why: whoever asks the router for a refresh
// that no write stands behind says so first.
let asked = -Infinity
/** A refresh that never came says nothing of the write after it. */
const COMES_MS = 20_000
const kinds = new WeakMap<object, boolean>()
/** The page is about to be read again by itself. */
export const readingAgain = () => { asked = Date.now() }
// The router drops a refresh for a page that is pressed for meanwhile.
onNavigationStart(() => { asked = -Infinity })
/** This drawing of the shell came with a write; the same answer for whoever asks. */
export function drawnByWrite(drawn: object): boolean {
  if (!kinds.has(drawn)) {
    kinds.set(drawn, Date.now() - asked > COMES_MS)
    asked = -Infinity
  }
  return kinds.get(drawn) === true
}
