'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { officeDayStart, officeToday } from '@/lib/office-time'
import { GOOD_FOR, type Reading } from '@/lib/system-health/reading'

/** When this browser first drew each reading: by its clock, and by one that nobody can set. */
const drawn = new Map<number, { clock: number; run: number }>()

/**
 * How old what a reading says is, by whichever of three makes it oldest: since the watch last looked (the router may have kept one
 * that was never drawn), and since it was first drawn here, by both clocks (this computer's may be behind, or be set back).
 */
function ageOf(at: number, looked: number): number {
  const first = drawn.get(at) ?? { clock: Date.now(), run: performance.now() }
  drawn.set(at, first)
  return Math.max(Date.now() - looked, Date.now() - first.clock, performance.now() - first.run)
}

function everyWhile(look: () => void) {
  const timer = setInterval(look, 10_000)
  // A computer that slept wakes to it at once.
  document.addEventListener('visibilitychange', look)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', look)
  }
}

/**
 * Null while a reading is good. Once it has had its time, the start of the day it is by now: what it told by the hour alone is then
 * told with its day, for 11:18 may be yesterday's. Nothing is asked for it: the page only stops saying by it that something is well.
 */
export function useOld(at: number, looked: number): number | null {
  return useSyncExternalStore(everyWhile, () => (ageOf(at, looked) > GOOD_FOR ? Date.parse(officeDayStart(officeToday())) : null), () => null)
}

const KEPT = 'vp-watch-answered'

/** When the watch last answered this browser. The portal keeps no record of it, so this is all a page without an answer can say. */
export function useLastAnswer(reading: Reading): number | null {
  const [last, setLast] = useState<number | null>(null)
  useEffect(() => {
    try {
      // An older reading, shown again by Back, does not take it back.
      const kept = Math.max(Number(window.localStorage.getItem(KEPT)) || 0, reading.state === 'said' ? reading.at : 0)
      if (kept) window.localStorage.setItem(KEPT, String(kept))
      setLast(kept || null)
    } catch {
      // A browser that keeps nothing: then it says none is known.
    }
  }, [reading])
  return last
}
