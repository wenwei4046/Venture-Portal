import { dayOf } from './sales-sheet'

/** One account's ad spend on one day, as `report_read` gives it. */
export type SpendRow = { a: string; day: string; amt: number }

/**
 * One account's day from Meta: what counts (`amt`, PNG left out), of it the branding campaigns' share (`ba`), and the
 * private messages its ads started (`pm`, Meta's messaging_conversation_started_7d — what a showroom sheet's PM column is).
 */
export type MetaDay = SpendRow & { ba: number; pm?: number }

/** What Meta gave for one account over [since, until]; `rows: null` = not read in time, or refused. */
export interface SpendRead { a: string; since: string; until: string; rows: MetaDay[] | null }

/**
 * A showroom's branding spend a day, as its own Google Sheet keeps it (the owner, 2026-12-10: "branding的 你能就直接抓
 * sheet里面的数字", then "A，只读 Branding"); `days: null` = the sheet was not read.
 */
export interface SheetBranding { branch: string; accounts: string[]; days: SheetDay[] | null }

/** A day of a showroom sheet's Performance Tracker: its branding spend and its PM (inquiries; null = left blank). */
export interface SheetDay { day: string; amt: number; pm?: number | null }

/** The account a branch's sheet branding is kept under in the report's spend rows. */
export const sheetAccount = (branch: string) => `sheet:${branch}`

/**
 * A campaign the report leaves out of a branch's spend: one named PNG (the owner, 2026-12-10: "png 不算在内" — those
 * campaigns are not the showroom's; its own sheet leaves them out too).
 */
export const leftOut = (campaign: string | undefined) => /(^|[^a-z0-9])png([^a-z0-9]|$)/i.test(String(campaign ?? ''))

/** A branding campaign, as the showrooms' sheets count one: its name starts "[BA]". */
export const isBrandingCampaign = (campaign: string | undefined) => /^\s*\[BA\]/i.test(String(campaign ?? ''))

const cents = (n: number) => Math.round(n * 100) / 100

/** Meta's campaign rows a day → the account's spend a day, PNG left out, the branding campaigns' share noted. */
export function daysOf(account: string, rows: { campaign_name?: string; spend?: string; date_start?: string; actions?: { action_type?: string; value?: string }[] }[]): MetaDay[] {
  const byDay = new Map<string, { amt: number; ba: number; pm: number }>()
  for (const r of rows) {
    const amt = Number(r.spend)
    const pm = Number((r.actions ?? []).find((x) => x.action_type === 'onsite_conversion.messaging_conversation_started_7d')?.value ?? 0) || 0
    if (typeof r.date_start !== 'string' || !Number.isFinite(amt) || (amt <= 0 && pm <= 0) || leftOut(r.campaign_name)) continue
    const d = byDay.get(r.date_start) ?? { amt: 0, ba: 0, pm: 0 }
    d.amt += Math.max(0, amt)
    d.pm += pm
    if (isBrandingCampaign(r.campaign_name)) d.ba += Math.max(0, amt)
    byDay.set(r.date_start, d)
  }
  return [...byDay].map(([day, v]) => ({ a: account, day, amt: cents(v.amt), ba: cents(v.ba), pm: v.pm }))
}

/**
 * A branch's inquiries a day as Meta counts them (2026-12-11, the owner: "两项都做" — read the private messages the ads
 * started straight from Meta, so a showroom whose sheet's PM is not filled in yet still reads right): on a day every
 * one of its accounts was read, the sum of their `pm`; on a day one was not, its sheet's PM, if the sheet has that day.
 */
export function metaInquiries(reads: SpendRead[], branches: { id: string; accounts: string[] }[], sheets: SheetBranding[], from: string): { b: string; day: string; n: number }[] {
  const done = reads.filter((r) => r.rows != null)
  const read = (a: string, day: string) => done.some((r) => r.a === a && day >= r.since && day <= r.until)
  const out: { b: string; day: string; n: number }[] = []
  for (const b of branches) {
    if (!b.accounts.length) continue
    const byDay = new Map<string, number>()
    for (const r of done) if (b.accounts.includes(r.a)) for (const d of r.rows ?? []) if (d.day >= from) byDay.set(d.day, (byDay.get(d.day) ?? 0) + (d.pm ?? 0))
    for (const [day, n] of byDay) if (b.accounts.every((a) => read(a, day))) out.push({ b: b.id, day, n })
    for (const s of sheets) if (s.branch === b.id) for (const d of s.days ?? []) {
      if (d.day >= from && d.pm != null && !b.accounts.every((a) => read(a, d.day))) out.push({ b: b.id, day: d.day, n: d.pm })
    }
  }
  return out
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/**
 * The stretches the report asks Meta for: the last three days (today still running and Meta still revising — kept 10
 * minutes) and the days before them back to `from`, ONE CALENDAR MONTH A READ (kept an hour). A whole year in one read
 * took a busy account ~6 s, past the wait, so those days fell back to the database's copy, which is per account and
 * still holds the PNG campaigns (2026-12-11, the owner: "不要计算PNG"); a month is one page, well inside it.
 */
export function spendRanges(from: string, today: string): { kind: 'recent' | 'old'; since: string; until: string }[] {
  const cut = addDays(today, -2)
  if (from >= cut) return [{ kind: 'recent', since: from, until: today }]
  const out: { kind: 'recent' | 'old'; since: string; until: string }[] = []
  const last = addDays(cut, -1)
  for (let s = from; s <= last;) {
    const monthEnd = addDays(addDays(s.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1)
    const u = monthEnd < last ? monthEnd : last
    out.push({ kind: 'old', since: s, until: u })
    s = addDays(u, 1)
  }
  return [...out, { kind: 'recent', since: cut, until: today }]
}

/**
 * The report's spend rows:
 *  - the database's, for every account and day Meta did not answer in time;
 *  - Meta's, for the rest — less the "[BA]" campaigns of an account whose branch's sheet gave its branding;
 *  - each sheet's branding a day, under `sheet:<branch>`, on a day all the branch's accounts were read from Meta (on a day
 *    one was not, the database's figure already holds the [BA] campaigns, and the sheet's is not added on top).
 */
export function combineSpend(dbRows: SpendRow[], reads: SpendRead[], sheets: SheetBranding[], from: string): SpendRow[] {
  const done = reads.filter((r) => r.rows != null)
  const read = (a: string, day: string) => done.some((r) => r.a === a && day >= r.since && day <= r.until)
  const fromSheet = new Set(sheets.filter((s) => s.days != null).flatMap((s) => s.accounts))
  const meta = done.flatMap((r) => (r.rows ?? []).map((d) => ({ a: d.a, day: d.day, amt: cents(fromSheet.has(d.a) ? d.amt - d.ba : d.amt) })))
  const sheet = sheets.flatMap((s) => (s.days ?? [])
    .filter((d) => d.day >= from && d.amt > 0 && s.accounts.every((a) => read(a, d.day)))
    .map((d) => ({ a: sheetAccount(s.branch), day: d.day, amt: cents(d.amt) })))
  return dbRows.filter((s) => !read(s.a, s.day)).concat(meta.filter((d) => d.amt > 0), sheet)
}

/**
 * A showroom sheet's tab with a Date column and a "Branding Ad Spend" column (the outlets' "Performance Tracker" tab)
 * → its branding a day, and its PM column (the private messages the ads started, as Meta's export counts them); null
 * when the grid has no such columns. "RM1,234.50" reads 1234.5; a blank reads nothing.
 */
export function brandingDays(grid: unknown[][]): SheetDay[] | null {
  const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  for (let h = 0; h < Math.min(grid.length, 10); h++) {
    const cells = grid[h].map(clean)
    const at = cells.findIndex((c) => c.includes('branding') && c.includes('spend'))
    const date = cells.findIndex((c) => c === 'date'), pmAt = cells.findIndex((c) => c === 'pm')
    if (at < 0 || date < 0) continue
    const num = (v: unknown) => {
      const n = Number(String(v ?? '').replace(/[^0-9.-]/g, ''))
      return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null
    }
    const out: SheetDay[] = []
    for (const r of grid.slice(h + 1)) {
      const day = dayOf(r[date]), amt = num(r[at]), pm = pmAt < 0 ? null : num(r[pmAt])
      if (day && (amt != null || pm != null)) out.push({ day, amt: amt ?? 0, ...(pmAt < 0 ? {} : { pm }) })
    }
    return out
  }
  return null
}

/**
 * A showroom's inquiries a day as its sheet counts them — the PM column (the owner, 2026-12-10: "那先照着sheet": Lead View
 * receives no Instagram messages yet, so the sheet's count, from Meta's export, is the fuller one for now).
 */
export function sheetInquiries(sheets: SheetBranding[], from: string): { b: string; day: string; n: number }[] {
  return sheets.flatMap((s) => (s.days ?? []).filter((d) => d.day >= from && d.pm != null).map((d) => ({ b: s.branch, day: d.day, n: d.pm as number })))
}
