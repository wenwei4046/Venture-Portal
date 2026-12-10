/** One account's ad spend on one day, as `report_read` gives it. */
export type SpendRow = { a: string; day: string; amt: number }

/** What Meta gave for one account over [since, until]; `rows: null` = not read in time, or refused. */
export interface SpendRead { a: string; since: string; until: string; rows: SpendRow[] | null }

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/**
 * The two stretches the report asks Meta for: the last three days (today still running and Meta still revising —
 * kept 10 minutes) and every day before them back to `from` (kept an hour).
 */
export function spendRanges(from: string, today: string): { kind: 'recent' | 'old'; since: string; until: string }[] {
  const cut = addDays(today, -2)
  if (from >= cut) return [{ kind: 'recent', since: from, until: today }]
  return [{ kind: 'old', since: from, until: addDays(cut, -1) }, { kind: 'recent', since: cut, until: today }]
}

/** The database's rows, with each account's read stretch replaced by Meta's days (a day Meta has no spend for is 0). */
export function mergeSpend(dbRows: SpendRow[], reads: SpendRead[]): SpendRow[] {
  const done = reads.filter((r) => r.rows != null)
  const covered = (s: SpendRow) => done.some((r) => r.a === s.a && s.day >= r.since && s.day <= r.until)
  return dbRows.filter((s) => !covered(s)).concat(done.flatMap((r) => r.rows ?? []))
}
