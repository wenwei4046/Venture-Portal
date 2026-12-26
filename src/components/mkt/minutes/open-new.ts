import { useSyncExternalStore } from 'react'

// New Minutes opens over the page one is on, from anywhere in the view: +, a task, a campaign, a day of the Calendar. Its window
// stands in the shell (NewMinutes.tsx), once. This file carries none of the window: a page that opens it is no page of its writes.

export interface NewMinPreset {
  /** The task they are for: linked to it, and its page is where Done leads back to. */
  task?: { id: string; name: string }
  campaign?: { id: string; name: string }
  /** The day of the meeting. */
  day?: string
}

let now: NewMinPreset | null = null
const ears = new Set<() => void>()
const tell = () => ears.forEach(e => e())

export function openNewMinutes(preset: NewMinPreset = {}) {
  now = preset
  tell()
}
export function closeNewMinutes() {
  now = null
  tell()
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
export const useNewMinutes = () => useSyncExternalStore(hear, () => now, () => null)
