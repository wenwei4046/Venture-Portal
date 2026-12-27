// Marketing's own view (2026-10-23 — the user, handing over the Claude Design handoff "HOUZS Marketing Module Setup",
// `.design/marketing`: "这个东西是当做 Marketing Department 的 marketing view（一个单独的 department view）… 这里其实就是
// 他们的 desktop view"): the department's own shell — since Marketing View v2 (2026-12-26) a white menu of the pages, each
// in its own colour, and the page under a floating bar (its title, +, the bell) — over the account's own power.
//
// Who wears it:
// - the Principal's Marketing lens (`vp-view-as` = marketing — the account as `role: 'marketing'`, lib/view-as.ts);
// - an account wholly on its title's template (`staff`) whose tabs open Marketing's view — *Marketing · Manager* and
//   *Marketing · Staff* (mig 20261023214000). Decided by its tabs, never by a kind of its own (permissions.md › THE
//   DEPT MANAGER IS GONE: "A department's own view, when it is built, starts from a template and its cells").
// HR's and Finance's accounts and the Principal's own view keep their shells. On a phone the shell is the Marketing app
// (components/mkt-app, lib/one-app.ts › wearsMktShell): the same pages, five tabs in the menu's place.

import type { UserRole } from '@/types'

export type MarketingViewer = { role: UserRole | string; tabs?: readonly string[] } | null | undefined

/** Marketing's shell for this viewer: the Principal's lens, or a template that opens Marketing's view. */
export function isMarketingView(viewer: MarketingViewer): boolean {
  if (!viewer) return false
  if (viewer.role === 'marketing') return true
  return viewer.role === 'staff' && (viewer.tabs ?? []).includes('mkt.overview.view')
}

/** `collapsed` while Marketing's menu is folded to its icons. */
export const MKT_NAV_COOKIE = 'vp-mkt-nav'

/** The Appearance panel's choices — font size, face and density (lib/marketing/look.ts). */
export const MKT_LOOK_COOKIE = 'vp-mkt-look'

/** `1` on a phone while the Marketing app stands on it (components/mkt/shell/MktShell.tsx). */
export const MKT_APP_COOKIE = 'vp-mkt-app'

/** What a page was last seen by, the usual one first. The server reads the same cookie; the page the router kept from a moment ago
 * does not know what was chosen since, so the browser asks it again. */
export function viewKept<V extends string>(cookie: string, views: readonly V[], first: V): V {
  if (typeof document === 'undefined') return first
  const was = new RegExp(`(?:^|; )${cookie}=([^;]*)`).exec(document.cookie)?.[1]
  return views.find(v => v === was) ?? views[0]
}

/** `card` while the Work List is seen as cards. */
export const MKT_WORK_COOKIE = 'vp-mkt-work'

/** `full` or `co` while the Calendar is seen as a full month or by company, not day by day. */
export const MKT_CAL_COOKIE = 'vp-mkt-cal'
/** `list` while the Library is seen as a list. */
export const MKT_LIB_COOKIE = 'vp-mkt-lib'
/** `week` while My Space is seen by week. */
export const MKT_SPACE_COOKIE = 'vp-mkt-space'
/** The days chosen on a page of Performance, kept for the next one until the day is over (lib/marketing/range.ts). */
export const MKT_DAYS_COOKIE = 'vp-mkt-days'
/** The columns of the Ads table somebody keeps on this computer. */
export const MKT_ADS_COLS_COOKIE = 'vp-mkt-ads-cols'
