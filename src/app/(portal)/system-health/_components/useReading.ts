'use client'

import { useEffect, useState } from 'react'
import { GOOD_FOR, type Reading } from '@/lib/system-health/reading'

/** When this browser first had each reading, by its own clock: a page shown again from memory is as old as it is. */
const had = new Map<number, number>()

function ageOf(at: number): number {
  if (typeof window === 'undefined') return 0
  const since = had.get(at) ?? Date.now()
  had.set(at, since)
  return Date.now() - since
}

/** Has this reading had its time? Nothing is asked for it: the page only stops saying by it that something is well. */
export function useOld(at: number): boolean {
  const [old, setOld] = useState(() => ageOf(at) > GOOD_FOR)
  useEffect(() => {
    const look = () => setOld(ageOf(at) > GOOD_FOR)
    look()
    const timer = setInterval(look, 10_000)
    // A computer that slept wakes to it at once.
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [at])
  return old
}

const KEPT = 'vp-watch-answered'

/** When the watch last answered this browser. The portal keeps no record of it, so this is all a page without an answer can say. */
export function useLastAnswer(reading: Reading): number | null {
  const [last, setLast] = useState<number | null>(null)
  useEffect(() => {
    try {
      if (reading.state === 'said') window.localStorage.setItem(KEPT, String(reading.at))
      const kept = Number(window.localStorage.getItem(KEPT))
      setLast(kept > 0 ? kept : null)
    } catch {
      // A browser that keeps nothing: then it says none is known.
    }
  }, [reading])
  return last
}
