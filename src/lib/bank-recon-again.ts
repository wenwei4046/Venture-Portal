// A statement uploaded again for a month that has its reconciliation (2026-12-22 — the user: "我可以upload 两次吗？" →
// "可以，帮我改"): which of its lines are new. A line is the one already saved when its day and amount are the same —
// counted, so two identical lines are two (a statement read part way through the month had one, the full one has
// two: one is new). The description is not compared: a PDF and an Excel of the same statement word it differently.

export interface UploadedLine {
  date: string
  description: string
  amount: number
}

const keyOf = (date: string, amount: number) => `${String(date).slice(0, 10)}|${(Math.round(Number(amount) * 100) / 100).toFixed(2)}`

/** The statement's lines the month does not have yet, in the statement's order. */
export function newStatementLines<L extends UploadedLine>(have: ReadonlyArray<{ txn_date: string; amount: number | string }>, lines: readonly L[]): L[] {
  const left = new Map<string, number>()
  for (const h of have) {
    const k = keyOf(h.txn_date, Number(h.amount))
    left.set(k, (left.get(k) ?? 0) + 1)
  }
  const out: L[] = []
  for (const l of lines) {
    const k = keyOf(l.date, l.amount)
    const n = left.get(k) ?? 0
    if (n > 0) left.set(k, n - 1)
    else out.push(l)
  }
  return out
}

/** What the second upload did, in words. */
export function addedWords(r: { added?: number; skipped?: number; matched?: number; reopened?: boolean }): string {
  const added = r.added ?? 0
  const skipped = r.skipped ?? 0
  if (added === 0) return `Nothing new — all ${skipped} line${skipped === 1 ? ' was' : 's were'} already here.`
  const parts = [`${added} new line${added === 1 ? '' : 's'} added (${r.matched ?? 0} matched automatically)`]
  if (skipped > 0) parts.push(`${skipped} already here, skipped`)
  if (r.reopened) parts.push('the month is open again — Mark done once the new lines are matched')
  return `${parts.join(' · ')}.`
}

/** …and as the month page's query, read back by `addedFromQuery`. */
export const addedQuery = (r: { added?: number; skipped?: number; matched?: number; reopened?: boolean }): string =>
  `added=${r.added ?? 0}&skipped=${r.skipped ?? 0}&matched=${r.matched ?? 0}${r.reopened ? '&reopened=1' : ''}`

export function addedFromQuery(sp: Record<string, string | string[] | undefined>): string | null {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined
  if (one('added') === undefined) return null
  const n = (k: string) => Math.max(0, parseInt(one(k) ?? '0', 10) || 0)
  return addedWords({ added: n('added'), skipped: n('skipped'), matched: n('matched'), reopened: one('reopened') === '1' })
}
