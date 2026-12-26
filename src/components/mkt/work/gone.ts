/** A task just deleted on its own page: the Work List says so, and gives it back for six seconds. */
export const GONE = 'mkt-gone'

export function goneNow(): { batch: string; name: string } | null {
  try {
    const kept = sessionStorage.getItem(GONE)
    sessionStorage.removeItem(GONE)
    return kept ? (JSON.parse(kept) as { batch: string; name: string }) : null
  } catch {
    return null
  }
}
