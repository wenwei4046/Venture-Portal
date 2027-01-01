import { pageLabel } from './scope'

/**
 * The pages with no tool of their own, each with why (2026-12-25 — the owner: "去看有什么功能本身是我没有写到、做成 tools").
 * AI Connector lists them under the tools, and toolkit.test.ts holds every page of the portal to a tool or a line here.
 */

/** Where something is written or printed: the page it belongs to has the tool. */
export const isForm = (route: string): boolean => /\/(new|edit|import|print|layout|invite|password)$/.test(route)

/** Addresses that only send on to the page that took their place: nothing of their own to read, so AI Connector leaves them out. */
export const SENDS_ON: ReadonlySet<string> = new Set([
  '/billing', '/marketing/analysis', '/marketing/meeting-minutes', '/marketing/tasks', '/marketing/team', '/payments/claim-requests', '/payments/dept-requests', '/payments/payroll-requests',
  '/revenue', '/revenue/products', '/team/permissions', '/team/roles',
])

/** By route (lib/page-tabs.ts), each by the name it goes by on the portal. */
export const PAGES_WITHOUT: Readonly<Record<string, { page: string; why: string }>> = {
  '/reports': { page: 'Reports', why: 'A menu: each report has a tool of its own.' },
  '/reconciliation/journal': { page: 'Journal', why: 'The older ledger page, the last fifty entries: general_ledger gives them for any days.' },
  '/billing/requests': { page: 'Request Generate Invoice', why: 'Nothing is sent to this queue any more.' },
  '/approvals/payroll-run/[id]': { page: 'Payroll run', why: 'An older page: a payroll no longer comes to Approvals as one run. approval_request and HR’s payroll tools have it.' },
  '/approvals/payroll-run/[id]/director-report': { page: 'Payroll run · Directors', why: 'Reads the payouts of the salary engine before this one: director_salary has the Directors’ month.' },
  '/director-salary/[directorId]': { page: 'Director Salary · One director', why: 'Reads the payouts of the salary engine before this one: director_salary has the Directors’ month.' },
  '/marketing/more': { page: 'More, in the Marketing app', why: 'A menu on a phone: each page in it has a tool of its own.' },
  '/system-health': { page: 'System Health', why: 'What the watch outside Venture sees, read from the watch and not from the database: Claude’s own hourly reading of it has a key of its own.' },
  '/marketing/showroom': { page: 'Showroom Link', why: 'It hands out the salespeople’s link: a manager’s to do, never an AI’s.' },
  '/marketing/chat-review': { page: 'Chat review', why: 'Opening two colleagues’ private chat is written down under the name of whoever opened it: a person’s to do, never an AI’s.' },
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
    { page: 'Every other form and button', where: '', why: 'An AI changes only what is marked Changes or High-risk in the list.' },
    ...Object.entries(PAGES_WITHOUT).map(([where, w]) => ({ ...w, where })),
    ...Object.entries(TABS_WITHOUT).map(([tab, why]) => ({ page: pageLabel(tab), where: '', why })),
  ]
}
