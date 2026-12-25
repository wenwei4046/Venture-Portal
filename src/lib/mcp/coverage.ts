import { PAGE_TABS } from '@/lib/page-tabs'
import { pageLabel } from './scope'

/**
 * The pages with no tool of their own, each with why (2026-12-25 — the owner: "去看有什么功能本身是我没有写到、做成 tools").
 * AI Connector lists them under the tools, and toolkit.test.ts holds every page of the portal to a tool or a line here.
 */

/** Where something is written or printed: the page it belongs to has the tool. */
export const isForm = (route: string): boolean => /\/(new|edit|import|print|layout|invite|password)$/.test(route)

/** By route (lib/page-tabs.ts). */
export const PAGES_WITHOUT: Readonly<Record<string, string>> = {}

/** By tab, for one with no page of the portal's: the Revenue app's, and what is no page at all. */
export const TABS_WITHOUT: Readonly<Record<string, string>> = {}

export interface WithoutTool { page: string; where: string; why: string }

export function withoutTool(): WithoutTool[] {
  return [
    { page: 'Every form and button', where: '', why: 'An AI only reads here: it creates, changes, approves and sends nothing.' },
    ...Object.entries(PAGES_WITHOUT).map(([route, why]) => ({ page: pageLabel((PAGE_TABS as Readonly<Record<string, readonly string[]>>)[route]?.[0] ?? route), where: route, why })),
    ...Object.entries(TABS_WITHOUT).map(([tab, why]) => ({ page: pageLabel(tab), where: '', why })),
  ]
}
