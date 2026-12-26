import { useSyncExternalStore } from 'react'

// Words whose save was refused, or cut off: they stand in their box again as they were typed, until they are saved or left
// with Esc. They are kept beside the pages, not in one (as what is on its way up is, sending.ts): a window closed over them,
// or another page looked at meanwhile, finds them again. Leaving the portal with them asks first.

export interface Unsaved {
  text: string
  /** What they were written over: something else there by now is somebody's, to be looked at. */
  was: string
}
type All = Readonly<Record<string, Unsaved>>

const NONE: All = {}
let all: All = NONE
const ears = new Set<() => void>()
const guard = (e: BeforeUnloadEvent) => e.preventDefault()
function put(next: All) {
  all = next
  if (Object.keys(next).length) window.addEventListener('beforeunload', guard)
  else window.removeEventListener('beforeunload', guard)
  ears.forEach(f => f())
}
const listen = (f: () => void) => {
  ears.add(f)
  return () => { ears.delete(f) }
}

/** One part of one thing: a file's script, a company's vision. */
export const wordsKey = (id: string, part: string) => `${id} ${part}`
export const useUnsaved = () => useSyncExternalStore(listen, () => all, () => NONE)
export const keepWords = (key: string, words: Unsaved) => put({ ...all, [key]: words })
export const leaveWords = (key: string) => { if (all[key]) put(Object.fromEntries(Object.entries(all).filter(([k]) => k !== key))) }
