/** A task, a campaign or minutes just deleted on its own page: the Work List says so, and gives it back for six seconds. */
export const GONE = 'mkt-gone'
export type Gone = { name: string } & ({ batch: string } | { campaign: string } | { minutes: string })

export function goneNow(): Gone | null {
  try {
    const kept = sessionStorage.getItem(GONE)
    sessionStorage.removeItem(GONE)
    return kept ? (JSON.parse(kept) as Gone) : null
  } catch {
    return null
  }
}
