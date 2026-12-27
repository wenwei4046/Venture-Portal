/** A refusal in the database's own words carries a SQLSTATE, five signs. Anything else — the line to it broke, PostgREST had no
 * connection for it — is no answer: what was asked may have been done all the same. */
export const isAnswer = (error: { code?: string }) => /^[0-9A-Z]{5}$/.test(error.code ?? '')
/** It answered that it could not just now — it took too long, somebody held the row, two waited for each other, it was full or going
 * down: nothing was done, and asked again it may be. A refusal of what was asked is none of these. */
export const isBusy = (error: { code?: string }) => isAnswer(error) && /^(08|40|53|55|57|58|XX)/.test(error.code ?? '')

/** Where asking again is safe — a save has its key, a task what it is made from —, no answer is thrown as none, and the page asks
 * again. */
export function heard(error: { message?: string; code?: string } | null) {
  if (error && !isAnswer(error)) throw new Error(`No answer: ${error.message ?? ''}`)
}
/** …and one that it could not just now is thrown too, where whoever asked goes on asking until it could (the minutes'). */
export function heardNow(error: { message?: string; code?: string } | null) {
  heard(error)
  if (error && isBusy(error)) throw new Error(`Not now: ${error.message ?? ''}`)
}
