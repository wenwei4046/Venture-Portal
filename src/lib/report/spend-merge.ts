import { dayOf } from './sales-sheet'

/** One account's ad spend on one day, as `report_read` gives it. */
export type SpendRow = {
  a: string; day: string; amt: number; /** the showroom's sheet says it, not Meta */ sh?: true; /** the brand whose tracker it is (a sheet with one a brand) */ brand?: string
  /** when the database's copy of it was taken, in seconds (mkt_perf_outlets alone says) */ at?: number
}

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
export interface SheetBranding { branch: string; accounts: string[]; days: SheetDay[] | null; /** the branch is read from this sheet alone (SHEET_ONLY) */ only?: boolean }

/** A day of a showroom sheet's Performance Tracker: its branding spend, its lead funnel spend and its PM (inquiries; null = left blank). */
export interface SheetDay { day: string; amt: number; funnel?: number | null; pm?: number | null; /** whose tracker, when the sheet keeps one a brand */ brand?: string }

/**
 * A day the sheet is filled in: its spend and inquiries are then the sheet's (2026-12-14, the owner: "上方lead 和广告费，你就抓google
 * sheet 的，因为现在IG还没有被审核成功，meta数据会不准"). A day still blank, or all zeros (CKJ's tracker since 25 Nov 2026), is not a day
 * with no ads: Meta's figures stand until somebody fills it in.
 */
export const filledDay = (d: SheetDay) => d.funnel != null && (d.funnel > 0 || d.amt > 0 || (d.pm ?? 0) > 0)

/**
 * A showroom read from its Google Sheet alone (2026-12-15, the owner: "carress kelana jaya 的完全抓google sheet的数据；包含carress &
 * 2990's mini, the couch factory akemi sleep studio"): every day's lead funnel spend, branding and PM are the sheet's —
 * a blank day is 0, never Meta's — while its sheet is read. It keeps a "Performance Tracker@<brand>" tab a brand: all of them
 * add up to its Dashboard (checked for December 2026).
 */
export const SHEET_ONLY: ReadonlySet<string> = new Set(['CKJ'])

/** The brand of a "Performance Tracker@<brand>" tab; null for any other (its "Performance Tracker Filter@…" copies too). */
export const trackerBrand = (tab: string) => /^\s*performance tracker\s*@\s*(.+?)\s*$/i.exec(tab)?.[1] ?? null

/** `total` shared over the rows as `weights` are, adding up to it exactly; `unit`: the smallest part (1 = whole inquiries). */
export function shareOut(total: number, weights: number[], unit: number): number[] {
  const W = weights.reduce((t, w) => t + w, 0)
  if (!(W > 0)) return weights.map(() => 0)
  const whole = Math.round(total / unit)
  const raw = weights.map((w) => (whole * w) / W), out = raw.map(Math.floor)
  const left = whole - out.reduce((t, x) => t + x, 0)
  raw.map((r, i) => [r - out[i], i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]).slice(0, left).forEach(([, i]) => { out[i]++ })
  return out.map((x) => Math.round(x * unit * 100) / 100)
}

/** The account a branch's sheet branding is kept under in the report's spend rows. */
export const sheetAccount = (branch: string) => `sheet:${branch}`
/** …and its lead funnel spend, on a day none of its accounts has a figure to share it by. */
export const sheetAdsAccount = (branch: string) => `sheet-ads:${branch}`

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
 * A branch's inquiries a day: its sheet's PM on a day the sheet is filled in (filledDay); else as Meta counts them (2026-12-11, the owner: "两项都做" — read the private messages the ads
 * started straight from Meta, so a showroom whose sheet's PM is not filled in yet still reads right): on a day every
 * one of its accounts was read, each account's `pm` (with the account, whose name says the brand); on a day one was not,
 * its sheet's PM, if the sheet has that day.
 */
export interface InqRow { b: string; day: string; n: number; a?: string; /** the sheet's PM, not Meta's */ sh?: true; brand?: string }
export function metaInquiries(reads: SpendRead[], branches: { id: string; accounts: string[] }[], sheets: SheetBranding[], from: string): InqRow[] {
  const done = reads.filter((r) => r.rows != null)
  const read = (a: string, day: string) => done.some((r) => r.a === a && day >= r.since && day <= r.until)
  const out: InqRow[] = []
  for (const b of branches) {
    const only = sheets.find((s) => s.branch === b.id && s.only && s.days)
    if (only) {
      for (const d of only.days ?? []) if (d.day >= from && (d.pm ?? 0) > 0) out.push({ b: b.id, day: d.day, n: d.pm as number, sh: true, ...(d.brand ? { brand: d.brand } : {}) })
      continue
    }
    // The days the sheet is filled in are the sheet's, each account's part as Meta splits the day (its name says the brand).
    const own = new Map(sheets.filter((s) => s.branch === b.id).flatMap((s) => s.days ?? []).filter((d) => d.day >= from && filledDay(d) && d.pm != null).map((d) => [d.day, d.pm as number]))
    for (const [day, pm] of own) {
      if (!(pm > 0)) continue
      const at = done.filter((r) => b.accounts.includes(r.a)).flatMap((r) => (r.rows ?? []).filter((d) => d.day === day && d.pm))
      const parts = shareOut(pm, at.map((d) => d.pm ?? 0), 1)
      if (at.length) at.forEach((d, i) => { if (parts[i]) out.push({ b: b.id, day, n: parts[i], a: d.a, sh: true }) })
      else out.push({ b: b.id, day, n: pm, sh: true })
    }
    if (!b.accounts.length) continue
    for (const r of done) if (b.accounts.includes(r.a)) for (const d of r.rows ?? []) {
      if (d.day >= from && d.pm && !own.has(d.day) && b.accounts.every((a) => read(a, d.day))) out.push({ b: b.id, day: d.day, n: d.pm, a: r.a })
    }
    for (const s of sheets) if (s.branch === b.id) for (const d of s.days ?? []) {
      if (d.day >= from && d.pm != null && !own.has(d.day) && !b.accounts.every((a) => read(a, d.day))) out.push({ b: b.id, day: d.day, n: d.pm, sh: true })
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
 *
 * A month from its first day and the last three days whole, whichever of their days are wanted (2026-12-27): the last answer
 * Meta gave is kept by the month (meta-kept.ts), and one of half of it would take the whole one's place. Whoever asks leaves
 * out the days before `from`.
 */
export function spendRanges(from: string, today: string): { kind: 'recent' | 'old'; since: string; until: string }[] {
  const cut = addDays(today, -2)
  if (from >= cut) return [{ kind: 'recent', since: cut, until: today }]
  const out: { kind: 'recent' | 'old'; since: string; until: string }[] = []
  const last = addDays(cut, -1)
  for (let s = from.slice(0, 8) + '01'; s <= last;) {
    const monthEnd = addDays(addDays(s.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1)
    const u = monthEnd < last ? monthEnd : last
    out.push({ kind: 'old', since: s, until: u })
    s = addDays(u, 1)
  }
  return [...out, { kind: 'recent', since: cut, until: today }]
}

/**
 * How many seconds what Meta said of the days up to `until` is kept: ten minutes while one of them is still running or of the
 * last two, an hour the week after, then a day; what is over five weeks old Meta changes no more, and is kept a week
 * (2026-12-27: Marketing's Performance asks for the same months as the report, and both asked for the closed ones every hour).
 */
export function keepFor(until: string, today: string): number {
  const ago = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${until}T00:00:00Z`)) / 86_400_000
  return ago < 3 ? 600 : ago <= 7 ? 3600 : ago <= 35 ? 86_400 : 604_800
}

/** Some days of an account as Meta gave them, and when; `rows: null`: it did not. `late`: not just now — it is the last it said. */
export interface DaysRead<R> { since: string; until: string; rows: R[] | null; at: number | null; late: boolean }
/**
 * The days of a stretch Meta did not answer for, out of the last answers there are (27 Dec 2026, the user: Meta busy, and the
 * figures fell): each day by the newest that has it — yesterday's month so far, yesterday's last three days — and what none of
 * them has as not given.
 */
export function daysFrom<R extends { day: string }>({ since, until }: { since: string; until: string }, lasts: readonly { since: string; until: string; at: number; rows: R[] }[]): DaysRead<R>[] {
  const out: DaysRead<R>[] = []
  let open = [{ since, until }]
  for (const l of [...lasts].sort((a, b) => b.at - a.at)) {
    open = open.flatMap((o) => {
      const s = o.since > l.since ? o.since : l.since, u = o.until < l.until ? o.until : l.until
      if (s > u) return [o]
      out.push({ since: s, until: u, rows: l.rows.filter((r) => r.day >= s && r.day <= u), at: l.at, late: true })
      return [...(o.since < s ? [{ since: o.since, until: addDays(s, -1) }] : []), ...(u < o.until ? [{ since: addDays(u, 1), until: o.until }] : [])]
    })
  }
  return [...out, ...open.map((o) => ({ ...o, rows: null, at: null, late: false }))].sort((a, b) => a.since.localeCompare(b.since))
}

/** Days of a branch, from the first to the last of them. */
export interface InquiryGap { b: string; since: string; until: string }
const stretches = (b: string, from: string, to: string, known: (day: string) => boolean): InquiryGap[] => {
  const out: InquiryGap[] = []
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (known(day)) continue
    const last = out.at(-1)
    if (last && addDays(last.until, 1) === day) last.until = day
    else out.push({ b, since: day, until: day })
  }
  return out
}
/**
 * The days nobody counted a branch's inquiries of: Meta refused one of its accounts or did not answer in time, and its sheet
 * has no PM for the day. `metaInquiries` has nothing for them and `combineSpend` keeps the database's spend, so what an
 * inquiry cost would read too dear: Marketing's Overview leaves these days out of it and says which they are (2026-12-27).
 */
export function inquiryGaps(reads: SpendRead[], branches: { id: string; accounts: string[] }[], sheets: SheetBranding[], from: string, to: string): InquiryGap[] {
  const done = reads.filter((r) => r.rows != null)
  const read = (a: string, day: string) => done.some((r) => r.a === a && day >= r.since && day <= r.until)
  return branches.flatMap((b) => {
    const mine = sheets.filter((s) => s.branch === b.id && s.days)
    if (!b.accounts.length || mine.some((s) => s.only)) return []
    const said = new Set(mine.flatMap((s) => s.days ?? []).filter((d) => d.pm != null).map((d) => d.day))
    return stretches(b.id, from, to, (day) => said.has(day) || b.accounts.every((a) => read(a, day)))
  })
}

/**
 * The days a branch's ad spend is not known of: Meta did not say it of one of its accounts, now or before, the database has no
 * copy of that day, and its sheet is not filled in. And where what is shown of the last days is of an earlier hour (`late`).
 */
export function spendGaps(reads: readonly (DaysRead<MetaDay> & { a: string })[], branches: { id: string; accounts: string[] }[], sheets: SheetBranding[], dbRows: readonly SpendRow[], from: string, to: string, recent: string): { gaps: InquiryGap[]; late: { b: string; at: number }[] } {
  const copy = new Map(dbRows.map((s) => [s.a + '|' + s.day, s.at === undefined ? null : s.at * 1000]))
  const gaps: InquiryGap[] = [], late: { b: string; at: number }[] = []
  for (const b of branches) {
    const mine = sheets.filter((s) => s.branch === b.id && s.days)
    if (!b.accounts.length || mine.some((s) => s.only)) continue
    const filled = new Set(mine.flatMap((s) => s.days ?? []).filter(filledDay).map((d) => d.day))
    const by = (a: string, day: string) => reads.find((r) => r.a === a && r.rows && day >= r.since && day <= r.until)
    gaps.push(...stretches(b.id, from, to, (day) => filled.has(day) || b.accounts.every((a) => by(a, day) || copy.has(a + '|' + day))))
    const old: number[] = []
    for (let day = from > recent ? from : recent; day <= to; day = addDays(day, 1)) {
      if (!filled.has(day)) for (const a of b.accounts) { const r = by(a, day), at = r ? (r.late ? r.at : null) : copy.get(a + '|' + day); if (at) old.push(at) }
    }
    if (old.length) late.push({ b: b.id, at: Math.min(...old) })
  }
  return { gaps, late }
}

/**
 * The report's spend rows. A day a showroom's sheet is filled in (filledDay) is the sheet's whole: its lead funnel spend, shared over
 * the branch's accounts as Meta splits that day, and its branding. Any other day:
 *  - the database's, for every account and day Meta did not answer in time;
 *  - Meta's, for the rest — less the "[BA]" campaigns of an account whose branch's sheet gave its branding;
 *  - each sheet's branding a day, under `sheet:<branch>`, on a day all the branch's accounts were read from Meta (on a day
 *    one was not, the database's figure already holds the [BA] campaigns, and the sheet's is not added on top).
 */
export function combineSpend(dbRows: SpendRow[], reads: SpendRead[], sheets: SheetBranding[], from: string): SpendRow[] {
  const done = reads.filter((r) => r.rows != null)
  const read = (a: string, day: string) => done.some((r) => r.a === a && day >= r.since && day <= r.until)
  // A sheet's blank day keeps Meta's [BA] campaigns: the sheet has nothing to put in their place.
  const fromSheet = new Set(sheets.flatMap((s) => (s.days ?? []).filter((d) => d.amt > 0).flatMap((d) => s.accounts.map((a) => a + '|' + d.day))))
  const meta = done.flatMap((r) => (r.rows ?? []).map((d) => ({ a: d.a, day: d.day, amt: cents(fromSheet.has(d.a + '|' + d.day) ? d.amt - d.ba : d.amt) })))
  const sheet = sheets.flatMap((s) => (s.days ?? [])
    .filter((d) => d.day >= from && !filledDay(d) && d.amt > 0 && s.accounts.every((a) => read(a, d.day)))
    .map((d) => ({ a: sheetAccount(s.branch), day: d.day, amt: cents(d.amt) })))
  let rows: SpendRow[] = dbRows.filter((s) => s.amt > 0 && !read(s.a, s.day)).concat(meta.filter((d) => d.amt > 0), sheet)
  for (const s of sheets) {
    if (s.only && s.days) {
      // The sheet's alone: its accounts' Meta and database figures go, each day's funnel and branding as the sheet keeps them.
      const own = new Set([...s.accounts, sheetAccount(s.branch), sheetAdsAccount(s.branch)])
      rows = rows.filter((r) => !own.has(r.a))
      for (const d of s.days) {
        if (d.day < from) continue
        if ((d.funnel ?? 0) > 0) rows.push({ a: sheetAdsAccount(s.branch), day: d.day, amt: cents(d.funnel ?? 0), sh: true, ...(d.brand ? { brand: d.brand } : {}) })
        if (d.amt > 0) rows.push({ a: sheetAccount(s.branch), day: d.day, amt: cents(d.amt), sh: true, ...(d.brand ? { brand: d.brand } : {}) })
      }
      continue
    }
    const days = new Map((s.days ?? []).filter((d) => d.day >= from && filledDay(d)).map((d) => [d.day, d]))
    if (!days.size) continue
    const mine = (r: SpendRow) => s.accounts.includes(r.a) && days.has(r.day)
    const at = new Map<string, SpendRow[]>()
    for (const r of rows) if (mine(r)) at.set(r.day, [...(at.get(r.day) ?? []), r])
    rows = rows.filter((r) => !mine(r))
    for (const [day, d] of days) {
      const was = at.get(day) ?? [], funnel = d.funnel ?? 0
      const parts = shareOut(funnel, was.map((r) => r.amt), 0.01)
      if (was.length) was.forEach((r, i) => { if (parts[i] > 0) rows.push({ a: r.a, day, amt: parts[i], sh: true }) })
      else if (funnel > 0) rows.push({ a: sheetAdsAccount(s.branch), day, amt: cents(funnel), sh: true })
      if (d.amt > 0) rows.push({ a: sheetAccount(s.branch), day, amt: cents(d.amt), sh: true })
    }
  }
  return rows
}

/**
 * A showroom sheet's tab with a Date column and a "Branding Ad Spend" column (the outlets' "Performance Tracker" tab)
 * → its branding a day, its Lead Funnel Ad Spend and its PM column (the private messages the ads started, as Meta's export counts them); null
 * when the grid has no such columns. "RM1,234.50" reads 1234.5; a blank reads nothing.
 */
export function brandingDays(grid: unknown[][]): SheetDay[] | null {
  const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  for (let h = 0; h < Math.min(grid.length, 10); h++) {
    const cells = grid[h].map(clean)
    const at = cells.findIndex((c) => c.includes('branding') && c.includes('spend'))
    const funnelAt = cells.findIndex((c) => c.includes('funnel') && c.includes('spend'))
    const date = cells.findIndex((c) => c === 'date'), pmAt = cells.findIndex((c) => c === 'pm')
    if (at < 0 || date < 0) continue
    const num = (v: unknown) => {
      const n = Number(String(v ?? '').replace(/[^0-9.-]/g, ''))
      return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null
    }
    const out: SheetDay[] = []
    for (const r of grid.slice(h + 1)) {
      const day = dayOf(r[date]), amt = num(r[at]), pm = pmAt < 0 ? null : num(r[pmAt]), funnel = funnelAt < 0 ? null : num(r[funnelAt])
      if (day && (amt != null || pm != null || funnel != null)) out.push({ day, amt: amt ?? 0, ...(funnelAt < 0 ? {} : { funnel }), ...(pmAt < 0 ? {} : { pm }) })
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

/** One ad's spend on one day (a Revenue Team's accounts only), its name as Ads Manager has it. */
export interface AdDay { a: string; id: string; name: string; day: string; amt: number }

/** Meta's ad-level insights as days, the PNG campaigns left out like the branch's spend (`leftOut`), so the two add up. */
export function adDaysOf(account: string, rows: { ad_id?: string; ad_name?: string; campaign_name?: string; spend?: string; date_start?: string }[]): AdDay[] {
  return rows.flatMap((r) => {
    const amt = Number(r.spend)
    if (!r.ad_id || typeof r.date_start !== 'string' || !Number.isFinite(amt) || amt <= 0 || leftOut(r.campaign_name)) return []
    return [{ a: account, id: r.ad_id, name: r.ad_name?.trim() || 'Ad ' + r.ad_id, day: r.date_start, amt: cents(amt) }]
  })
}
