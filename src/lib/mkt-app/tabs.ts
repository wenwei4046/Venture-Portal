// The Marketing app's five tabs (2026-12-27, Marketing View v2's PR 15 — note 18; the user's answer to note 20's question 4:
// its frame stays, the new pages stand in it): My Space in Tasks, the Work List in Projects, + in the middle, the buddies' Home
// in Space, everything else under More. A tab is the page it stands for, at that page's own address; every other page is opened
// over them, without them, and its ‹ leads back.
//
// Pure: components/mkt-app draws it, components/mkt/shell/MktShell.tsx holds it.

import type { IconName } from '@/components/mkt/frame/icons'
import { mktNavRows, SPACE_HOME, type MktHue, type MktNavRow } from '@/lib/marketing/nav'
import type { TodayCard } from '@/lib/me/today'
import { opensPath } from '@/lib/page-tabs'
import type { WayUnder } from './way'

export type AppTab = 'tasks' | 'projects' | 'space' | 'more'
/** The one page the app has and a computer has not: what the menu lists there, and the account. */
export const MKT_MORE = '/marketing/more'

export interface AppTabRow { key: AppTab; label: string; icon: IconName; hue: MktHue; href: string }
const TABS: readonly AppTabRow[] = [
  { key: 'tasks', label: 'Tasks', icon: 'lanes', hue: 'space', href: '/marketing' },
  { key: 'projects', label: 'Projects', icon: 'task', hue: 'work', href: '/marketing/projects' },
  { key: 'space', label: 'Space', icon: 'paw', hue: 'space', href: SPACE_HOME },
  { key: 'more', label: 'More', icon: 'menu', hue: 'tracking', href: MKT_MORE },
]
/** The tabs whose page opens for the viewer. */
export const appTabs = (tabs: readonly string[] | undefined) => TABS.filter(t => opensPath(tabs, t.href))

/** What is asked of My Space's address: its Home, a teammate's, a chat there — or, with none of them, one's work. */
const HOME = ['home', 'visit', 'chat']
/** The windows something new is made in, by their address: they stand over the Work List. */
const OVER_WORK = ['/marketing/new', '/marketing/campaigns/new']

/** The tab a page is; null for a page opened over them. */
export function appTabOf(pathname: string, search: URLSearchParams | null): AppTab | null {
  if (pathname === '/marketing') return HOME.some(k => search?.has(k)) ? 'space' : 'tasks'
  if (pathname === '/marketing/projects' || OVER_WORK.includes(pathname)) return 'projects'
  return pathname === MKT_MORE ? 'more' : null
}
/** …of an address as the history has it. */
export function appTabAt(href: string | null): AppTab | null {
  if (!href) return null
  const [path, q = ''] = href.split('#')[0].split('?')
  return appTabOf(path, new URLSearchParams(q))
}

/** What a page keeps in its address of what is open on it: a step of its own, as the page goes there itself. `tab=sold`: that one alone — Product's price
 * list and quotations stand at `tab` too, and are pages of their own. */
const OPEN_ON: Readonly<Record<string, readonly string[]>> = {
  '/claims': ['open', 'write'], '/marketing/tracking': ['who', 'show', 'only', 'side'], '/marketing/library': ['folder', 'co', 'bin'], '/marketing/product': ['brand', 'model', 'deliveries'],
  '/marketing/performance/products': ['brand', 'tab'], '/marketing/performance/ads': ['outlet'], '/marketing/workflows': ['w'], '/marketing/products': ['p', 'tab=sold', 'm', 'co', 'of'], '/marketing/minutes': ['t'], '/marketing/billing': ['co', 'line'],
}
/** What lies under a page the app was opened on, by a notice or a link: Tasks, as under every tab, and the page itself without what is open on it. */
export function underOf(href: string): WayUnder[] {
  const [path, q = ''] = href.split('#')[0].split('?')
  const was = new URLSearchParams(q)
  if (appTabOf(path, was) === 'tasks') return []
  const open = (OPEN_ON[path] ?? []).map(k => k.split('=')).filter(([k, only]) => (only ? was.get(k) === only : was.has(k)))
  const under: WayUnder[] = [{ href: '/marketing', same: false }]
  if (!open.length) return under
  open.forEach(([k]) => was.delete(k))
  return [...under, { href: was.size ? `${path}?${was}` : path, same: true }]
}

/** What stands under More: the menu's rows but for those a tab is (`all`: as mktNavRows has it). */
export const moreRows = (tabs: readonly string[] | undefined, all: readonly string[] | undefined = tabs): MktNavRow[] => mktNavRows(tabs, all).filter(r => r.key !== 'myspace' && r.key !== 'work')

/** Today in a word, for the chip beside My Space: what a press does, else when they came or went. None on a day without a punch. */
export function punchWord(card: TodayCard | null): string | null {
  if (!card) return null
  if (card.out) return `Out ${card.out}`
  if (card.in) return `In ${card.in}`
  return card.punch === 'in' ? 'Clock in' : null
}
