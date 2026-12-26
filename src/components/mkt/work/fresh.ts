import { useSyncExternalStore } from 'react'

/** What was just made, by its row's key: the Work List shows where it stands. */
let now: string | null = null
const ears = new Set<() => void>()
export function markFresh(key: string | null) {
  now = key
  ears.forEach(e => e())
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
export const useFresh = () => useSyncExternalStore(hear, () => now, () => null)
