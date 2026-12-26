// A task just made in New Task stands on top of the Work List until one looks elsewhere (Marketing View v2, note 08): which
// ones, on their way from the window to the list — another page, or the one it stood over.

export const WORK_PAGE = '/marketing/projects'
const FRESH = 'mkt-fresh'
/** Heard by a Work List that is on screen already. */
export const MADE = 'mkt:made'

export function freshRows(ids: readonly string[]) {
  try { sessionStorage.setItem(FRESH, JSON.stringify([...new Set(ids.filter(Boolean))])) } catch { /* a private window: it stands where its day puts it */ }
  window.dispatchEvent(new Event(MADE))
}
export function freshNow(): string[] {
  try {
    const kept = sessionStorage.getItem(FRESH)
    sessionStorage.removeItem(FRESH)
    const ids: unknown = kept ? JSON.parse(kept) : []
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
