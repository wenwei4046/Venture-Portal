import { PAGE_TABS } from '@/lib/page-tabs'
import { pageLabel } from './scope'

/**
 * The pages with no tool of their own, each with why (2026-12-25 — the owner: "去看有什么功能本身是我没有写到、做成 tools").
 * AI Connector lists them under the tools, and toolkit.test.ts holds every page of the portal to a tool or a line here.
 */

/** Where something is written or printed: the page it belongs to has the tool. */
export const isForm = (route: string): boolean => /\/(new|edit|import|print|layout|invite|password)$/.test(route)

/** Addresses that only send on to the page that took their place: nothing of their own to read, so AI Connector leaves them out. */
export const SENDS_ON: ReadonlySet<string> = new Set([
  '/billing', '/payments/claim-requests', '/payments/dept-requests', '/payments/payroll-requests',
  '/revenue', '/revenue/products', '/team/permissions', '/team/roles',
])

/** By route (lib/page-tabs.ts). */
export const PAGES_WITHOUT: Readonly<Record<string, string>> = {
  '/reports': 'A menu: each report has a tool of its own.',
  '/reconciliation/journal': 'The older ledger page, the last fifty entries: general_ledger gives them for any days.',
  '/billing/requests': 'Nothing is sent to this queue any more.',
  '/approvals/payroll-run/[id]': 'An older page: a payroll no longer comes to Approvals as one run. approval_request and HR’s payroll tools have it.',
  '/approvals/payroll-run/[id]/director-report': 'Reads the payouts of the salary engine before this one: director_salary has the Directors’ month.',
  '/director-salary/[directorId]': 'Reads the payouts of the salary engine before this one: director_salary has the Directors’ month.',
  '/marketing/chat-review': 'Opening two colleagues’ private chat is written down under the name of whoever opened it: a person’s to do, never an AI’s.',
}

/** By tab, for one with no page of the portal's: the Revenue app's, and what is no page at all. */
export const TABS_WITHOUT: Readonly<Record<string, string>> = {
  'pri.switch_views': 'No page: the right to look at the portal as somebody else.',
  'dept.overview': 'Draws nothing of its own: the pages it opens have the tools.',
  'rev.today': 'Its cards are Insight’s and the Arena’s: my_sales and arena.',
  'rev.income': 'Worked out by the portal itself, out of every account’s reach: my_pay has the commission of a paid month.',
  'rev.honours': 'Worked out by the portal itself, out of every account’s reach: arena has the places and the points.',
  'rev.documentation': 'A person’s own papers are my_files.',
  'rev.comm_ratio': 'A button on a bill: the bill shows the ratio it set.',
}

export interface WithoutTool { page: string; where: string; why: string }

export function withoutTool(): WithoutTool[] {
  return [
    { page: 'Every form and button', where: '', why: 'An AI only reads here: it creates, changes, approves and sends nothing.' },
    ...Object.entries(PAGES_WITHOUT).map(([route, why]) => ({ page: pageLabel((PAGE_TABS as Readonly<Record<string, readonly string[]>>)[route]?.[0] ?? route), where: route, why })),
    ...Object.entries(TABS_WITHOUT).map(([tab, why]) => ({ page: pageLabel(tab), where: '', why })),
  ]
}
