/**
 * A new release waiting for its moment (2026-12-25): `components/pwa/UpdatePrompt` puts the way to load it here, for an app
 * that keeps its own place and says itself when it changes — the CRM (components/member/crm/shared/update-place.ts).
 */

const KEY = 'vp-update-tab'
/** A tab kept for the reload that never came is nobody's tab a minute later. */
const KEPT_MS = 60_000

/** `wordsOnly`: an app that knows its own drafts is held by words still in a field, not by a field once edited. */
type Take = (wordsOnly?: boolean) => boolean
let take: Take | null = null

/** The way to load the waiting release — it answers false when the page holds something unsaved. `null`: none waits. */
export function setWaitingUpdate(next: Take | null): void {
  take = next
}

/** Load the waiting release where the app stands — it finds its own place again. False when none waits or something is held. */
export function updateHere(): boolean {
  return take?.(true) ?? false
}

/** Standing at `tab` (the app's own words for its place): true when the new release is being loaded, and the app will open there. */
export function updateOnPlace(app: string, tab: string): boolean {
  if (!take) return false
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ app, tab, at: Date.now() }))
  } catch {
    return false // The tab could not be kept: the app would open somewhere else.
  }
  if (take(true)) return true
  sessionStorage.removeItem(KEY)
  return false
}

/** The place `app` stood at when it was loaded again — once. */
export function placeAfterUpdate(app: string): string | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const kept = JSON.parse(raw) as { app?: unknown; tab?: unknown; at?: unknown }
    if (kept.app !== app) return null
    sessionStorage.removeItem(KEY)
    return typeof kept.tab === 'string' && typeof kept.at === 'number' && Date.now() - kept.at < KEPT_MS ? kept.tab : null
  } catch {
    return null
  }
}
