import { useSyncExternalStore } from 'react'

/** What was just made, by its row's key: the Work List shows where it stands, for a moment. */
const MOMENT = 12_000
let now: string | null = null
let timer = 0
const ears = new Set<() => void>()
export function markFresh(key: string | null) {
  window.clearTimeout(timer)
  now = key
  if (key) timer = window.setTimeout(() => markFresh(null), MOMENT)
  ears.forEach(e => e())
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
export const useFresh = () => useSyncExternalStore(hear, () => now, () => null)
