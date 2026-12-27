/** The moment a page that has just loaded is left alone: its own pictures and reads, somebody's first press. */
const QUIET_MS = 1500

/**
 * Something heavy that nobody waits for: a moment after the page has loaded, once the browser has nothing better to do — at the
 * latest `most` after that; Safari cannot say, and is asked nothing. Gives back a way to call it off.
 */
export function whenIdle(then: () => void, most = 4000): () => void {
  let off = () => {}
  const ask = () => {
    if (typeof window.requestIdleCallback !== 'function') return then()
    const id = window.requestIdleCallback(then, { timeout: most })
    off = () => window.cancelIdleCallback(id)
  }
  const wait = () => {
    const id = window.setTimeout(ask, QUIET_MS)
    off = () => window.clearTimeout(id)
  }
  if (document.readyState === 'complete') wait()
  else {
    window.addEventListener('load', wait, { once: true })
    off = () => window.removeEventListener('load', wait)
  }
  return () => off()
}
