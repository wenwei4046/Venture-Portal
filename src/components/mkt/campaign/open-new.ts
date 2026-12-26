import { useSyncExternalStore } from 'react'
import type { CampDoc } from '@/lib/marketing/campaigns'

// New Campaign opens over the page one is on, from anywhere in the view: +, a task, a right click, days pulled over on the
// Calendar. Its window stands in the shell (NewCampaign.tsx), once.

/** What it starts with: whose it is, its first day or its days, the task or the minutes it is made for. */
export interface NewCampPreset {
  /** A company, by its database id or its code. */
  sub?: string
  from?: string
  until?: string
  task?: string
  minutes?: string
  /** Told once it is made, by whoever has something to do then; otherwise its own page opens. */
  onMade?: (doc: CampDoc) => void
  /** Told as the window goes, made or not. */
  onClose?: () => void
}

let now: NewCampPreset | null = null
const ears = new Set<() => void>()
const tell = () => ears.forEach(e => e())

export function openNewCampaign(preset: NewCampPreset = {}) {
  now = preset
  tell()
}
export function closeNewCampaign() {
  const was = now
  now = null
  tell()
  was?.onClose?.()
}
/** Another page was opened from the menu: the window goes, and tells nobody — the way is taken already. */
export function leaveNewCampaign() {
  now = null
  tell()
}
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
export const useNewCampaign = () => useSyncExternalStore(hear, () => now, () => null)
