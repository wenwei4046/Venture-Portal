import 'server-only'
import { after } from 'next/server'
import { unstable_cache } from 'next/cache'
import { read, utils } from 'xlsx'
import { fetchSheetCsv, namedTabs, sheetLinkOf, sheetTabs } from './gsheet'
import { graphRows, metaDays } from './meta-kept'
import { SHEET_ONLY, adDaysOf, brandingDays, combineSpend, daysOf, inquiryGaps, keepFor, metaInquiries, spendGaps, spendRanges, trackerBrand, type AdDay, type InqRow, type InquiryGap, type MetaDay, type SheetDay, type SpendRow } from './spend-merge'

/**
 * The report's ad spend read from Meta when the report opens (2026-12-10, the owner picked "打开报告时直接向 Meta 读" so DC's
 * spend reads as the CRM's Insight does): each branch's ad accounts, day by day, with `META_SYSTEM_USER_TOKEN` (never
 * leaves the server). Kept in Next's data cache like the CRM's figures — the last three days (today still running, Meta still
 * revising) for 10 minutes, the days before them longer the older they are (`keepFor`) — and answered
 * stale-while-revalidate, so only the very first open waits for Meta. A campaign named PNG is left out (`leftOut`: the owner, 2026-12-10, "png 不算在内").
 * Read at campaign level for that; the database's fallback days are per account and still hold them.
 *
 * A showroom with a Google Sheet takes its lead funnel spend, its branding and its inquiries (PM) from the sheet on every day the
 * sheet is filled in (2026-12-14, the owner — filledDay); Meta fills the days it is not. Before that only its BRANDING was the sheet's (the owner, 2026-12-10: "A，只读 Branding"): its
 * tab with a Date and a "Branding Ad Spend" column, kept 5 minutes; Meta's "[BA]" campaigns of its accounts are then not
 * counted (combineSpend). A sheet not read keeps them, so nothing is counted twice or lost.
 *
 * A read that does not come back in time (each is one calendar month — spendRanges — so rarely) is not waited
 * for: those days are as Meta last gave them (meta-kept.ts), else as the database has them (`lead_ad_spend`, Lead View's copy),
 * and the read carries on behind the answer so the next open has it. An account Meta refuses the same.
 */

const WAIT_MS = 4000
/** The last three days' spend, let go when somebody asks for it again (lib/marketing/performance-actions.ts); and the days before. */
export const SPEND_TAGS = { recent: 'meta-spend-now', old: 'meta-spend-past' } as const
const SHEET_WAIT_MS = 5000
/** A branch read from its sheet alone: five reads, and nothing else stands for them. Only the very first open waits. */
const SHEET_ONLY_WAIT_MS = 15000
const SHEET_KEEP_S = 300

/** One account's spend a day over [since, until], its PNG campaigns left out (`leftOut`). Throws when Meta refuses. */
async function accountDays(account: string, since: string, until: string, token: string): Promise<MetaDay[]> {
  const range = encodeURIComponent(JSON.stringify({ since, until }))
  return daysOf(account, await graphRows<{ campaign_name?: string; spend?: string; date_start?: string; actions?: { action_type?: string; value?: string }[] }>(
    `act_${account}/insights?level=campaign&fields=campaign_name,spend,actions&time_increment=1&limit=500&time_range=${range}`, token))
}

function keepGoing(p: Promise<unknown>) {
  try { after(p) } catch { /* outside a request: it just runs */ }
}

/** `null` when the read did not finish in `ms` (it carries on behind the answer) or Meta refused. */
function inTime<T>(p: Promise<T>, ms: number): Promise<T | null> {
  keepGoing(p.catch(() => undefined))
  return Promise.race([p.catch(() => null), new Promise<null>((res) => setTimeout(() => res(null), ms))])
}

/** A sheet's branding a day: of its tabs, the one with a Branding Ad Spend column and the most days. Throws when none. */
async function sheetBranding(link: string): Promise<SheetDay[]> {
  const s = sheetLinkOf(link)
  if (!s) throw new Error('not a sheet link')
  const gids = await sheetTabs(s)
  const got = await Promise.all(gids.map(async (gid) => {
    const csv = await fetchSheetCsv({ ...s, gid })
    if (!csv.ok) return null
    const wb = read(csv.bytes, { type: 'array', cellDates: false, raw: true })
    const first = wb.SheetNames[0]
    return first ? brandingDays(utils.sheet_to_json<unknown[]>(wb.Sheets[first], { header: 1, raw: true, defval: '' })) : null
  }))
  const best = got.reduce<SheetDay[] | null>((b, d) => (d && (!b || d.length > b.length) ? d : b), null)
  if (!best) throw new Error('no Branding Ad Spend column')
  return best
}

/**
 * Every brand's own "Performance Tracker@<brand>" tab, each day marked with its brand. Throws unless each of the branch's
 * brands has one that reads: a tab hidden again would otherwise leave its brand out of the figures without a word.
 */
async function sheetBrandTrackers(link: string, brands: string[]): Promise<SheetDay[]> {
  const s = sheetLinkOf(link)
  if (!s) throw new Error('not a sheet link')
  const tabs = (await namedTabs(s)).flatMap((t) => { const brand = trackerBrand(t.name); return brand ? [{ gid: t.gid, brand }] : [] })
  const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
  const missing = brands.filter((b) => !tabs.some((t) => key(t.brand) === key(b)))
  if (!tabs.length || missing.length) throw new Error('no Performance Tracker for ' + missing.join(', '))
  return (await Promise.all(tabs.map(async ({ gid, brand }) => {
    const csv = await fetchSheetCsv({ ...s, gid })
    if (!csv.ok) throw new Error('tracker of ' + brand + ' did not open')
    const wb = read(csv.bytes, { type: 'array', cellDates: false, raw: true })
    const days = brandingDays(utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }))
    if (!days) throw new Error('tracker of ' + brand + ' has no spend columns')
    return days.map((d) => ({ ...d, brand }))
  }))).flat()
}

export interface SpendBranch { id: string; adAccounts: string[]; sheetUrl: string; brands: string[] }

/**
 * The report's spend rows (combineSpend): Meta's, as it gives them now or gave them last, else the database's; a showroom sheet's
 * branding under `sheet:<branch>`. `to`: the last day that is wanted, when it is not today — the months after it are not asked.
 */
export async function liveSpend(dbRows: SpendRow[], branches: SpendBranch[], from: string, today: string, to: string = today): Promise<{
  rows: SpendRow[]
  inq: InqRow[]
  /** the branches whose sheet was read */
  read: string[]
  /** the days nobody counted a branch's inquiries of */
  gaps: InquiryGap[]
  /** the days a branch's ad spend is not known of */
  unspent: InquiryGap[]
  /** the branches whose last days Meta did not say just now: from when they are */
  late: { b: string; at: number }[]
  /** when Meta was asked for the newest of these days, the earliest of its accounts; null when it gave none of them */
  readAt: number | null
}> {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const ids = [...new Set(branches.flatMap((b) => b.adAccounts ?? []))].filter((a) => /^\d{1,24}$/.test(a)).sort()
  const ranges = spendRanges(from, today).filter((r) => r.since <= to)
  const reads = token ? ids.map(async (a) => (await metaDays<MetaDay>('report-spend-v6', a, ranges, {
    keep: (until) => keepFor(until, today), tags: SPEND_TAGS, wait: WAIT_MS, read: (since, until) => accountDays(a, since, until, token),
  })).days.map((d) => ({ a, ...d, rows: d.rows?.filter((r) => r.day >= from) ?? null }))) : []
  const sheets = branches.filter((b) => b.sheetUrl && sheetLinkOf(b.sheetUrl)).map(async (b) => {
    const cached = SHEET_ONLY.has(b.id)
      ? unstable_cache(() => sheetBrandTrackers(b.sheetUrl, b.brands ?? []), ['report-sheet-trackers-v1', b.sheetUrl, ...(b.brands ?? [])], { revalidate: SHEET_KEEP_S })
      : unstable_cache(() => sheetBranding(b.sheetUrl), ['report-sheet-branding-v3', b.sheetUrl], { revalidate: SHEET_KEEP_S })
    return { branch: b.id, accounts: (b.adAccounts ?? []).filter((a) => ids.includes(a)), days: await inTime(cached(), SHEET_ONLY.has(b.id) ? SHEET_ONLY_WAIT_MS : SHEET_WAIT_MS), ...(SHEET_ONLY.has(b.id) ? { only: true } : {}) }
  })
  const [metaReads, sheetReads] = await Promise.all([Promise.all(reads).then((l) => l.flat()), Promise.all(sheets)])
  const mine = branches.map((b) => ({ id: b.id, accounts: (b.adAccounts ?? []).filter((a) => ids.includes(a)) }))
  const newest = ranges.at(-1)
  const { gaps: unspent, late } = spendGaps(metaReads, mine, sheetReads, dbRows, from, to, newest?.kind === 'recent' ? newest.since : '9999')
  const at = [...metaReads.flatMap((r) => (newest && r.since >= newest.since ? r.at ?? [] : [])), ...late.map((x) => x.at)]
  return {
    read: sheetReads.filter((s) => s.days).map((s) => s.branch), rows: combineSpend(dbRows, metaReads, sheetReads, from), inq: metaInquiries(metaReads, mine, sheetReads, from),
    gaps: inquiryGaps(metaReads, mine, sheetReads, from, to), unspent, late, readAt: at.length ? Math.min(...at) : null,
  }
}

/** One account's spend a day, ad by ad. Throws when Meta refuses. */
async function accountAdDays(account: string, since: string, until: string, token: string): Promise<AdDay[]> {
  const range = encodeURIComponent(JSON.stringify({ since, until }))
  return adDaysOf(account, await graphRows<{ ad_id?: string; ad_name?: string; campaign_name?: string; spend?: string; date_start?: string }>(
    `act_${account}/insights?level=ad&fields=ad_id,ad_name,campaign_name,spend&time_increment=1&limit=500&time_range=${range}`, token))
}

/**
 * Every ad's spend a day for IR and DC (2026-12-16, the owner: "DC & IR 能不能帮我做一个广告成效"), kept and waited for like the
 * branches' spend above. `missing`: the ranges Meta did not answer in time — the screen says so over those days instead of
 * showing a spend that is too small.
 */
export async function liveAds(accounts: string[], from: string, today: string): Promise<{ rows: AdDay[]; missing: { a: string; since: string; until: string }[] }> {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim()
  const ids = [...new Set(accounts)].filter((a) => /^\d{1,24}$/.test(a)).sort()
  const ranges = spendRanges(from, today)
  const got = await Promise.all(ranges.flatMap((r) => ids.map(async (a) => {
    const cached = unstable_cache(() => accountAdDays(a, r.since, r.until, token ?? ''), ['report-ads-v1', a, r.since, r.until], { revalidate: keepFor(r.until, today) })
    return { a, since: r.since, until: r.until, rows: token ? await inTime(cached(), WAIT_MS) : null }
  })))
  return { rows: got.flatMap((g) => g.rows ?? []).filter((r) => r.day >= from), missing: got.filter((g) => !g.rows).map(({ a, since, until }) => ({ a, since: since < from ? from : since, until })) }
}
