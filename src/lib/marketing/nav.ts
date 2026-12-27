// Marketing's menu and its bar's titles — Marketing View v2 (docs/design_handoff_marketing_view_v2, note 01): My Space,
// Work List, Calendar, Claim, Performance with its pages under it, Library, Product; a gap; Tracking Dashboard, Builder (one page
// with three tabs), Billing, Pool. Settings and the person's name stand at its foot (components/mkt/shell/MktMenu.tsx).
// Each row is a page of Marketing's view and shows where its page opens for the viewer (its tab, lib/page-tabs.ts); a page
// the design does not draw has no row and stays at its address (the user's answer 3).
//
// Pure: the shell draws it, the tests read it.

import type { IconName } from '@/components/mkt/frame/icons'
import { opensPath } from '@/lib/page-tabs'

export type MktNavKey =
  | 'myspace' | 'work' | 'calendar' | 'claims' | 'performance' | 'over' | 'ads' | 'goods' | 'social' | 'library' | 'product'
  | 'tracking' | 'builder' | 'billing' | 'pool'

/** A row's own colour (`--mv-h-*`, globals.css). */
export type MktHue = 'space' | 'work' | 'cal' | 'claim' | 'perf' | 'over' | 'ads' | 'goods' | 'social' | 'library' | 'product' | 'tracking' | 'builder' | 'billing' | 'pool'

/** Which of `mkt_shell`'s counts a row carries. */
export type MktCountKey = 'myspace' | 'calendar' | 'projects' | 'tracking' | 'claims'

export interface MktNavRow {
  key: MktNavKey
  icon: IconName
  label: string
  hue: MktHue
  /** Its page; Performance has none of its own and opens the pages under it. */
  href?: string
  /** The page whose tab decides, when the address alone does not say whose it is. */
  opens?: string
  /** The number it carries, and what waits there. */
  count?: { key: MktCountKey; word: string }
  /** First after the gap. */
  gap?: boolean
  /** The pages under it. */
  subs?: readonly MktNavRow[]
}

export const MKT_NAV: readonly MktNavRow[] = [
  { key: 'myspace', icon: 'home', label: 'My Space', hue: 'space', href: '/marketing', count: { key: 'myspace', word: 'to accept' } },
  { key: 'work', icon: 'task', label: 'Work List', hue: 'work', href: '/marketing/projects' },
  { key: 'calendar', icon: 'cal', label: 'Calendar', hue: 'cal', href: '/marketing/calendar' },
  { key: 'claims', icon: 'claim', label: 'Claim', hue: 'claim', href: '/claims' },
  {
    key: 'performance', icon: 'perf', label: 'Performance', hue: 'perf',
    subs: [
      // The money is the managers' (their three pages ask Marketing · Manage; the Overview leads anybody else to the posts);
      // the posts are everybody's.
      { key: 'over', icon: 'over', label: 'Overview', hue: 'over', href: '/marketing/performance', opens: '/marketing/performance/ads' },
      { key: 'ads', icon: 'ads', label: 'Ads', hue: 'ads', href: '/marketing/performance/ads' },
      { key: 'goods', icon: 'pie', label: 'Products', hue: 'goods', href: '/marketing/performance/products' },
      { key: 'social', icon: 'share', label: 'Social Media', hue: 'social', href: '/marketing/performance/social' },
    ],
  },
  { key: 'library', icon: 'lib', label: 'Library', hue: 'library', href: '/marketing/library' },
  { key: 'product', icon: 'sofa', label: 'Product', hue: 'product', href: '/marketing/product' },
  { key: 'tracking', icon: 'track', label: 'Tracking Dashboard', hue: 'tracking', href: '/marketing/tracking', gap: true },
  { key: 'builder', icon: 'blocks', label: 'Builder', hue: 'builder', href: '/marketing/workflows' },
  { key: 'billing', icon: 'bill', label: 'Billing', hue: 'billing', href: '/marketing/billing' },
  { key: 'pool', icon: 'pool', label: 'Pool', hue: 'pool', href: '/marketing/pool' },
]

/** Builder's three tabs, each a page. */
export const BUILDER_TABS: readonly { name: string; href: string }[] = [
  { name: 'Workflow', href: '/marketing/workflows' },
  { name: 'Product', href: '/marketing/products' },
  { name: 'Minutes', href: '/marketing/minutes' },
]

const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/')
const bare = (path: string) => path.split('?')[0]

/** The rows a viewer's tabs open (an account with no tabs worked out is not asked — opensPath). Claim's number is theirs who approve claims.
 * `all`: every tab of the account, where `tabs` are Marketing's view's alone. Claim is one page for every view, opened by whichever view's tab
 * holds it — the Principal's is its own view's —, so its row asks all of them. */
export function mktNavRows(tabs: readonly string[] | undefined, all: readonly string[] | undefined = tabs): MktNavRow[] {
  const shows = (r: MktNavRow) => opensPath(r.key === 'claims' ? all : tabs, r.opens ?? bare(r.href ?? ''))
  return MKT_NAV.flatMap(r => {
    if (r.subs) {
      const subs = r.subs.filter(shows)
      return subs.length ? [{ ...r, subs }] : []
    }
    if (!shows(r)) return []
    return [r.key === 'claims' && tabs?.includes('mkt.claims_approve.view') ? { ...r, count: { key: 'claims' as const, word: 'to approve' } } : r]
  })
}

/**
 * Finance's own page kept in Marketing's view (2026-10-28 — the Pool, Finance's Marketing P&L and Cash Flow, the user:
 * "我要exactly 给他们看这个part"): drawn on Finance's sheet, exactly as Dept Pool draws it, not on Marketing's card.
 */
export function mktFinancePage(pathname: string): boolean {
  return under(bare(pathname), '/marketing/pool')
}

/** A page drawn on Marketing's own card; every other page on the portal's sheet. */
export function mktOwnPage(pathname: string): boolean {
  return under(bare(pathname), '/marketing') && !mktFinancePage(pathname)
}

/** The pages rebuilt in the new look: each brings its own frame (components/mkt/frame/Page.tsx), bar and all. My Space is
 * asked by its whole address: every other page's begins with it. Claim is every view's page and has that face in Marketing's
 * alone, whose shell is the only one to ask about it here. */
const FRAMED = ['/marketing/projects', '/marketing/campaigns', '/marketing/meeting-minutes', '/marketing/calendar', '/marketing/library', '/marketing/tracking', '/marketing/performance', '/marketing/product', '/marketing/new', '/marketing/workflows', '/marketing/products', '/marketing/minutes', '/marketing/billing', '/claims']
export const mktFramedPage = (pathname: string) => ['/marketing', '/marketing/more'].includes(bare(pathname)) || FRAMED.some(p => under(bare(pathname), p))
/** The windows something new is made in, by their address: over the Work List. */
export const mktNewPage = (pathname: string) => ['/marketing/new', '/marketing/campaigns/new'].includes(bare(pathname))
/** A task's own page, a campaign's, one meeting's minutes: opened from a list, which its ‹ leads back to. */
export const mktTaskPage = (pathname: string) => /^\/marketing\/(projects|campaigns|meeting-minutes)\/[^/]/.test(bare(pathname)) && !mktNewPage(pathname)

/** The pages a row lights beside its own: what is opened from it, and what the design folds into it. */
const LIGHTS: readonly [string, MktNavKey][] = [
  ['/marketing/chat-review', 'myspace'], ['/marketing/tasks', 'work'], ['/marketing/meeting-minutes', 'work'],
  ['/marketing/new', 'work'], ['/marketing/subsidiaries', 'work'], ['/marketing/content', 'work'],
  ['/marketing/projects', 'work'], ['/marketing/campaigns', 'work'], ['/marketing/calendar', 'calendar'], ['/claims', 'claims'],
  ['/marketing/performance/ads', 'ads'], ['/marketing/performance/products', 'goods'], ['/marketing/performance/social', 'social'],
  ['/marketing/performance', 'over'], ['/marketing/library', 'library'], ['/marketing/product', 'product'],
  ['/marketing/tracking', 'tracking'], ['/marketing/team', 'tracking'], ['/marketing/replace', 'tracking'],
  ['/marketing/workflows', 'builder'], ['/marketing/products', 'builder'], ['/marketing/minutes', 'builder'],
  ['/marketing/billing', 'billing'], ['/marketing/pool', 'pool'],
]

/** Which row a page lights. */
export function mktNavActive(pathname: string, search: URLSearchParams | null): MktNavKey | null {
  const path = bare(pathname)
  if (path === '/marketing') return 'myspace'
  // An address of before, on its way to the ads' own page.
  if (path === '/marketing/performance' && search?.get('show') === 'ads') return 'ads'
  return LIGHTS.find(([prefix]) => under(path, prefix))?.[1] ?? null
}

export interface MktTitle {
  /** The bar's title, and the shorter one a narrow window has room for. */
  title: string
  short?: string
  /** The way back, for a page opened from another. */
  back?: { href: string; label: string }
  /** The page's own tabs, in the bar. */
  tabs?: readonly { name: string; href: string }[]
}

/** My Space's third view, the buddies' Home; the team's chat stands there. */
export const SPACE_HOME = '/marketing?home=1'
const SPACE = { href: SPACE_HOME, label: 'My Space' }
const WORK = { href: '/marketing/projects', label: 'Work List' }
const TITLES: readonly [string, MktTitle][] = [
  // Both are the Work List now, and lead there.
  ['/marketing/tasks', { title: 'Work List' }], ['/marketing/meeting-minutes', { title: 'Work List' }],
  ['/marketing/chat-review', { title: 'Chat review', back: SPACE }],
  // New Task is a window: by its address it opens over the Work List.
  ['/marketing/new', { title: 'Work List' }],
  ['/marketing/content', { title: 'Content Tracker', back: WORK }],
  ['/marketing/subsidiaries', { title: 'Subsidiaries', back: WORK }],
  ['/marketing/calendar', { title: 'Calendar' }],
  ['/marketing/performance/ads', { title: 'Ads Performance', short: 'Ads' }],
  ['/marketing/performance/products', { title: 'Products Performance', short: 'Products' }],
  ['/marketing/performance/social', { title: 'Social Media Performance', short: 'Social Media' }],
  ['/marketing/performance', { title: 'Performance Overview', short: 'Overview' }],
  ['/marketing/library', { title: 'Library' }],
  ['/marketing/product', { title: 'Product' }],
  ['/marketing/ideas', { title: 'Ideation Bank' }],
  ['/marketing/tracking', { title: 'Tracking Dashboard', short: 'Tracking' }],
  ['/marketing/team', { title: 'Tracking Dashboard', short: 'Tracking' }],
  ['/marketing/replace', { title: 'Replace Person' }],
  ['/marketing/workflows', { title: 'Builder', tabs: BUILDER_TABS }],
  ['/marketing/products', { title: 'Builder', tabs: BUILDER_TABS }],
  ['/marketing/minutes', { title: 'Builder', tabs: BUILDER_TABS }],
  ['/marketing/billing', { title: 'Billing' }],
  ['/marketing/pool', { title: 'Pool' }],
  // The Marketing app's own (components/mkt-app/More.tsx).
  ['/marketing/more', { title: 'More' }],
  ['/claims', { title: 'Claim' }],
  ['/admin/rooms', { title: 'Meeting Rooms' }],
  ['/admin/password', { title: 'Change password' }],
  ['/admin/documents', { title: 'My documents' }],
  ['/it-support', { title: 'IT support' }],
]

/** The bar's words over a page. */
export function mktTitle(pathname: string, search: URLSearchParams | null): MktTitle {
  const path = bare(pathname)
  if (under(path, '/marketing/projects') || under(path, '/marketing/campaigns')) return { title: 'Work List' }
  return TITLES.find(([prefix]) => under(path, prefix))?.[1] ?? { title: 'My Space' }
}
