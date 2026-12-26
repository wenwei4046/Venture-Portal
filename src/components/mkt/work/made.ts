// A task just made in New Task stands on top of the Work List until one looks elsewhere (Marketing View v2, note 08): which
// ones, on their way from the window to the list — another page, or the one it stood over.

export const WORK_PAGE = '/marketing/projects'
const KEPT = 'mkt-made'
/** Heard by a Work List that is on screen already. */
export const MADE = 'mkt:made'

/** `here`: the list is on screen, under the window. */
export function madeRows(ids: readonly string[], here: boolean) {
  try { sessionStorage.setItem(KEPT, JSON.stringify([...new Set(ids.filter(Boolean))])) } catch { /* a private window: it stands where its day puts it */ }
  if (here) window.dispatchEvent(new Event(MADE))
}
export function madeNow(): string[] {
  try {
    const kept = sessionStorage.getItem(KEPT)
    sessionStorage.removeItem(KEPT)
    const ids: unknown = kept ? JSON.parse(kept) : []
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
