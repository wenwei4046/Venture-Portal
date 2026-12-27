'use client'

import { useCallback, useState } from 'react'

/** Something is under way, and whatever waits for it is greyed: `const [pending, start] = useBusy()`, in `useTransition`'s place wherever
 * an answer is awaited (2026-12-27, speed.md). React holds every transition back until an async one ends, and a navigation is a
 * transition: a press on the menu stood still until a save had its answer. Nothing waits here but what asks `pending`. What is thrown
 * goes to the page's error boundary. An action that answers with a redirect stays in a transition (shell/MktViewName): caught here,
 * the page is drawn anew, empty, before the next one is there. */
export function useBusy(): [boolean, (run: () => Promise<unknown>) => void] {
  const [under, setUnder] = useState(0)
  const start = useCallback((run: () => Promise<unknown>) => {
    setUnder(n => n + 1)
    run().then(() => setUnder(n => n - 1), e => setUnder(() => { throw e }))
  }, [])
  return [under > 0, start]
}
