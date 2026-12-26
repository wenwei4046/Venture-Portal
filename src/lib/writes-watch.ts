import { isWriteAnswer } from './app-update'

/**
 * What the browser is still sending (2026-12-25): a page is not loaded again for a new release while a write is on its
 * way, and is once one has landed. One wrapper round `window.fetch`, put on by `components/pwa/AutoUpdate`; it changes
 * neither the request nor the answer.
 */

let sending = 0
let sent = 0
let reading = 0
let written = 0
let landedAt = -Infinity
let watching = false
const landed = new Set<() => void>()

export function sendingNow(): boolean {
  return sending > 0
}

/** How many have been sent since the page loaded: did a click send anything? */
export function sentCount(): number {
  return sent
}

/** How many of them have come back saying they changed something. */
export function writtenCount(): number {
  return written
}

/** Milliseconds since the last of them came back: its answer may still be on the screen. */
export function sinceWrite(): number {
  return Date.now() - landedAt
}

/** Anything at all on its way, a file being fetched included. */
export function busyNow(): boolean {
  return sending > 0 || reading > 0
}

/** Called when a Server Action has changed something. */
export function onWriteLanded(listener: () => void): () => void {
  landed.add(listener)
  return () => {
    landed.delete(listener)
  }
}

function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  return (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
}

export function watchWrites(): void {
  if (watching || typeof window === 'undefined') return
  watching = true
  const send = window.fetch
  window.fetch = function watched(input: RequestInfo | URL, init?: RequestInit) {
    const method = methodOf(input, init)
    if (method === 'GET' || method === 'HEAD') {
      const got = send.call(window, input, init)
      reading += 1
      const end = () => {
        reading -= 1
      }
      got.then(end, end)
      return got
    }
    sending += 1
    sent += 1
    const answer = send.call(window, input, init)
    answer.then(
      (res) => {
        sending -= 1
        if (!isWriteAnswer(res.headers)) return
        written += 1
        landedAt = Date.now()
        for (const listener of landed) listener()
      },
      () => {
        sending -= 1
      },
    )
    return answer
  }
}
