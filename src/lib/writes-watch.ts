import { isWriteAnswer } from './app-update'

/**
 * What the browser is still sending (2026-12-25): a page is not loaded again for a new release while a write is on its
 * way, and is once one has landed. One wrapper round `window.fetch`, put on by `components/pwa/UpdatePrompt`; it changes
 * neither the request nor the answer.
 */

let sending = 0
let watching = false
const landed = new Set<() => void>()

export function sendingNow(): boolean {
  return sending > 0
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
    if (method === 'GET' || method === 'HEAD') return send.call(window, input, init)
    sending += 1
    const answer = send.call(window, input, init)
    answer.then(
      (res) => {
        sending -= 1
        if (isWriteAnswer(res.headers)) for (const listener of landed) listener()
      },
      () => {
        sending -= 1
      },
    )
    return answer
  }
}
