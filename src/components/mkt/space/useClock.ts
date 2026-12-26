'use client'

import { useEffect, useMemo, useState } from 'react'

// The server's clock, going on here: a page says "45m" by when it was read and how long ago that is, so a wrong clock on this
// computer counts for nothing. Beats once a minute, and when the window comes back into view.

const MINUTE = 60_000
/** When each reading came: a page kept by the router and shown again is as old as it is. */
const came = new Map<string, number>()

export function useClock(at: string): Date {
  const [now, setNow] = useState(() => Date.parse(at))
  useEffect(() => {
    if (!came.has(at)) {
      if (came.size > 40) came.clear()
      came.set(at, Date.now())
    }
    const beat = () => setNow(Date.parse(at) + Math.max(0, Date.now() - (came.get(at) ?? Date.now())))
    const back = () => { if (document.visibilityState === 'visible') beat() }
    beat()
    const id = window.setInterval(beat, MINUTE)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', back)
    }
  }, [at])
  return useMemo(() => new Date(now), [now])
}
