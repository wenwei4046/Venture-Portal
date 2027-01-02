// A showroom's Google Sheet, read straight from its link (2026-12-10 — the owner chose "B 开放链接": each outlet's sheet
// is shared "Anyone with the link can view", and the report downloads it as CSV; no Google account, no key).
//
// Only a docs.google.com/spreadsheets link is ever fetched, and the address fetched is BUILT here from the sheet's id
// and tab (gid) — never the pasted text itself — so a link cannot point the server anywhere else.

import { visitPayload } from '@/lib/leads/visits'
import { parseSheet, type ParsedSheet } from './sales-sheet'

export interface SheetLink { id: string; gid: string | null }

/** "https://docs.google.com/spreadsheets/d/<id>/edit#gid=<gid>" → its id and tab; anything else → null. */
export function sheetLinkOf(link: string): SheetLink | null {
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,})(?:[/?#]|$)/.exec(link.trim())
  if (!m || m[1] === 'e') return null
  const g = /[#?&]gid=(\d+)/.exec(link)
  return { id: m[1], gid: g ? g[1] : null }
}

/** The sheet's CSV download: its tab when the link names one, else the first tab. */
export function csvUrlOf(s: SheetLink): string {
  return `https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv${s.gid ? '&gid=' + s.gid : ''}`
}

const MAX_BYTES = 5 * 1024 * 1024

export type SheetFetch = { ok: true; bytes: Uint8Array } | { ok: false; reason: string }

const NOT_SHARED =
  'The sheet is not open to the link. In Google Sheets: Share › General access › "Anyone with the link" (Viewer), then sync again.'

/** Downloads the sheet's CSV. A sheet not shared by link comes back as Google's sign-in page — answered as such. */
export async function fetchSheetCsv(link: string | SheetLink, fetcher: typeof fetch = fetch): Promise<SheetFetch> {
  const s = typeof link === 'string' ? sheetLinkOf(link) : link
  if (!s) return { ok: false, reason: 'A Google Sheet link, please (https://docs.google.com/spreadsheets/d/…).' }
  let res: Response
  try {
    res = await fetcher(csvUrlOf(s), { redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(20000) })
  } catch {
    return { ok: false, reason: 'Google Sheets did not answer. Try Sync now again in a minute.' }
  }
  if (res.status === 404) return { ok: false, reason: 'No sheet at that link — check the link (Change link).' }
  if (res.status === 400) return { ok: false, reason: 'The tab in that link was not found — open the sheet on the right tab and copy the link again.' }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: NOT_SHARED }
  if (!res.ok) return { ok: false, reason: 'Google Sheets answered ' + res.status + '. Try Sync now again in a minute.' }
  const type = res.headers.get('content-type') ?? ''
  const host = (() => { try { return new URL(res.url).host } catch { return '' } })()
  if (!/text\/csv/i.test(type) || host === 'accounts.google.com') return { ok: false, reason: NOT_SHARED }
  const len = Number(res.headers.get('content-length') ?? 0)
  if (len > MAX_BYTES) return { ok: false, reason: 'The sheet is too big to read (over 5 MB) — move older rows to another tab.' }
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.byteLength > MAX_BYTES) return { ok: false, reason: 'The sheet is too big to read (over 5 MB) — move older rows to another tab.' }
  return { ok: true, bytes }
}

/**
 * The sheet's tabs (their gids), from its public page. The outlets' sheets open on a dashboard tab, the rows living in
 * another ("Lead & Sales Tracker"), so a link with no tab of its own has every tab tried.
 */
export async function sheetTabs(s: SheetLink, fetcher: typeof fetch = fetch): Promise<string[]> {
  try {
    const res = await fetcher(`https://docs.google.com/spreadsheets/d/${s.id}/htmlview`, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
    if (!res.ok) return []
    const html = await res.text()
    return [...new Set([...html.matchAll(/[?&#]gid=(\d{1,12})/g)].map((m) => m[1]))].slice(0, 30)
  } catch {
    return []
  }
}

/** The sheet's tabs by name, from the same page (a hidden tab is not on it). */
export async function namedTabs(s: SheetLink, fetcher: typeof fetch = fetch): Promise<{ gid: string; name: string }[]> {
  const res = await fetcher(`https://docs.google.com/spreadsheets/d/${s.id}/htmlview`, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error('the sheet did not open')
  return tabsIn(await res.text())
}
export const tabsIn = (html: string) => [...html.matchAll(/name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*?gid=(\d{1,12})/g)].map((m) => ({
  gid: m[2], name: m[1].replace(/\\x([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1').trim(),
}))

export type SheetRead =
  | { ok: true; parsed: ParsedSheet; gid: string | null }
  /** `empty`: a new one — its headings are there, and nobody under them yet. */
  | { ok: false; reason: string; empty?: true }

/**
 * The link's rows: its own tab when the link names one; else, of every tab, the one that gives the most rows (a tab
 * with a Date column and a Name or Phone column).
 */
export async function readSheet(link: string, outlets: { id: string; name: string }[], fetcher: typeof fetch = fetch): Promise<SheetRead> {
  const s = sheetLinkOf(link)
  if (!s) return { ok: false, reason: 'A Google Sheet link, please (https://docs.google.com/spreadsheets/d/…).' }
  const gids = s.gid ? [s.gid] : await sheetTabs(s, fetcher)
  const tries = gids.length ? gids.map((gid) => ({ ...s, gid })) : [{ ...s, gid: null }]
  const got = await Promise.all(tries.map(async (t) => ({ gid: t.gid, r: await fetchSheetCsv(t, fetcher) })))
  const bad = got.find((g) => !g.r.ok)
  let best: SheetRead | null = null
  let empty = false
  for (const g of got) {
    if (!g.r.ok) continue
    const parsed = parseSheet(g.r.bytes, outlets)
    if (parsed.sheet && !parsed.rows.length && !parsed.skipped.length) empty = true
    if (parsed.rows.length && (!best || !best.ok || parsed.rows.length > best.parsed.rows.length)) best = { ok: true, parsed, gid: g.gid }
  }
  if (best) return best
  if (bad && !bad.r.ok) return { ok: false, reason: bad.r.reason }
  return { ok: false, reason: 'No tab of the sheet has a Date column and a Name or Phone column with rows under it.', ...(empty ? { empty } : {}) }
}

/** The rows as report_sheet_save takes them: the sheet's line and the visit as Lead View's writer takes it. */
export function sheetRowsPayload(rows: ParsedSheet['rows']): { line: number; p: Record<string, unknown> }[] {
  return rows.map((r) => ({ line: r.line, p: visitPayload(r.draft) }))
}
