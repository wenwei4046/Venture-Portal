// The Finance view's sidebar (2026-10-14, the Finance revamp v2 — the Claude
// Design handoff `.design/fin-r2/handoff`, `Finance Desktop.dc.html`): HR's
// sidebar, drawn with Finance's categories —
//
//   Overview
//   I.   DAILY        Payments (Payment voucher · Payment request) · Receipt · Invoice · Billing Allocator · Daily Bank ·
//                     Reconciliation · Journal Entries
//   II.  FUND         Fund IN · Fund OUT · Invoice Financing · Repayment · Statements
//   III. REPORT       General Ledger · P&L · Cash Flow · Receipt & Payment · Balance Sheet · Trial Balance ·
//                     Debtor Aging · Loan Aging · Company Statement · Chart of Account · Base Rate History
//   IV.  DEPARTMENT   Dept Pool · each department · Venture Pool
//
// and Admin is no category: Audit Log, Departments and Meeting Rooms sit in the
// footer's account menu with Edit profile and Change password (finAccountMenu)
// — and Claim, one's own requests to Finance, under Account (2026-10-29).
// The user's calls (2026-10-14): Approvals, which the design leaves out, shows
// to whoever holds it — first in Daily; Overdue, which the design lists under
// Fund, stays gone (its page went the same day). Claims stood last in
// Department until the user took it out (2026-10-15: "delete the claim tab") —
// its page stays.
//
// The Principal's own view wears this sidebar too (2026-10-17 — the user:
// "take the same totally view with finance. no need show hr, cause can switch
// view to hr"), with the few rows of its own the user placed (`principal`):
// OPEX at Department's foot, and Access log and Settings in the account menu's
// Admin. HR's pages are not here — HR's view is one switch away.

import { opensPath } from '@/lib/page-tabs'
import { canDo } from '@/lib/permission-actions'
import { statementDepts, statementPath } from '@/lib/dept-statements'
import {
  canAccessAuditLog,
  canAccessCategories,
  canSendOwnClaims,
  canAccessDeptPool,
  canAccessDeptReports,
  canAccessMeetingRooms,
  canAccessOpex,
  canAccessReports,
  canAccessSettings,
  canAccessSystemHealth,
  canAccessTreasury,
  canAccessVenturePool,
  canApprove,
  canChangePassword,
  canSeeAuditChanges,
} from '@/lib/roles'
import type { HrIconName } from '@/components/hrv/icons'
import { readsDeptStatements, type NavData, type NavViewer } from './nav-config'
import type { HrNavItem, HrNavSection } from './hr-nav'

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(prefix + '/')
const receiptForm = (pathname: string, search?: URLSearchParams | null) =>
  under(pathname, '/payments/new') && search?.get('mode') === 'receipt'

/** The departments' glyphs, as the design draws its five; one added since takes the pool's. */
const DEPT_ICON: Readonly<Record<string, HrIconName>> = {
  venture: 'director',
  marketing: 'people',
  finance: 'payroll',
  hr: 'staff',
  'director-office': 'director',
  director: 'director',
}

const link = (
  key: string,
  label: string,
  icon: HrIconName,
  href: string,
  visible: (v: NavViewer) => boolean,
  match: HrNavItem['match'] = (p) => under(p, href.split('?')[0]),
  more: Partial<HrNavItem> = {},
): HrNavItem => ({ key, label, icon, href, visible, match, ...more })

/** Payments' heading over Payment voucher and Payment request. */
const PAYMENTS_GROUP: NonNullable<HrNavItem['group']> = { key: 'payments', label: 'Payments', icon: 'out' }

/** Whose sidebar it is: Finance's view, or the Principal's own view on a computer (its own rows added). */
export interface FinNavOptions {
  /** The Principal's own view (2026-10-17): OPEX at Department's foot; Access log and Settings in Admin. */
  principal?: boolean
}

/** Finance's sections, with Dept Pool's departments from the registry (the six when none is handed in). */
export function finNavSections(data: NavData, opts: FinNavOptions = {}): HrNavSection[] {
  const depts = data.deptPoolDepts ?? statementDepts([])
  return [
    {
      label: null,
      tone: 'walnut',
      items: [link('overview', 'Overview', 'home', '/dashboard', () => true)],
    },
    {
      label: 'Daily',
      tone: 'clay',
      items: [
        link('approvals', 'Approvals', 'approve', '/approvals', canApprove),
        // Claim (2026-11-05 — the user: "可以做在显眼一点的位置吗？" → under Approvals): one's own claims and direct
        // payments to Finance, a login of one's own only; Claim & approve for whoever holds it. It was in the account menu.
        link('claim', 'Claim', 'receipt', '/claims', canSendOwnClaims, undefined, {
          labelFor: (v) => (v.tabs?.includes('fin.claims_approve.view') ? 'Claim & approve' : 'Claim'),
        }),
        // Payments (2026-10-29 — the user: "payment side bar 会有两个子account，一个是pv，一个是Payment request";
        // "pv 改成payment voucher"): the vouchers and the requests waiting for one. A receipt's form is Receipt's; a
        // receipt's own page names Receipt itself (NavOwner).
        link('payments', 'Payment voucher', 'out', '/payments', canAccessTreasury, (p, q) => under(p, '/payments') && !under(p, '/payments/requests') && !receiptForm(p, q), {
          group: PAYMENTS_GROUP,
        }),
        link('payment-requests', 'Payment request', 'inbox', '/payments/requests', canAccessTreasury, (p) => under(p, '/payments/requests'), {
          group: PAYMENTS_GROUP,
        }),
        link('receipts', 'Receipt', 'in', '/receipts', canAccessTreasury, (p, q) => under(p, '/receipts') || receiptForm(p, q)),
        // /statements is the Invoices landing; an invoice's own page and the billing forms are Invoice's.
        link('invoices', 'Invoice', 'invoice', '/statements', canAccessTreasury, (p) => p === '/statements' || under(p, '/invoices') || under(p, '/billing')),
        link('billing', 'Billing Allocator', 'people', '/billing-allocator', canAccessTreasury),
        link('daily-bank', 'Daily Bank', 'calendar', '/daily-bank', canAccessTreasury),
        link('recon', 'Reconciliation', 'approve', '/reconciliation', canAccessTreasury, (p) => under(p, '/reconciliation') && !under(p, '/reconciliation/journal-entries') && !under(p, '/reconciliation/fixed-assets')),
        link('journal', 'Journal Entries', 'doc', '/reconciliation/journal-entries', canAccessTreasury),
        link('fixed-assets', 'Fixed Assets', 'tree', '/reconciliation/fixed-assets', canAccessTreasury),
      ],
    },
    {
      label: 'Fund',
      tone: 'olive',
      items: [
        link('fund-in', 'Fund IN', 'in', '/fund-in', canAccessTreasury),
        link('fund-out', 'Fund OUT', 'out', '/fund-out', canAccessTreasury),
        link('ba', 'Invoice Financing', 'percent', '/ba', canAccessTreasury),
        link('repayment', 'Repayment', 'calendar', '/repayment-schedule', canAccessTreasury),
        // The month's statements and a statement's own page (/statements/<id>).
        link('statements', 'Statements', 'receipt', '/statements/monthly', canAccessTreasury, (p) => p.startsWith('/statements/') && !under(p, '/statements/export')),
      ],
    },
    {
      label: 'Report',
      tone: 'slate',
      items: [
        link('ledger', 'General Ledger', 'doc', '/reports/ledger', canAccessReports),
        // Month by month (the single month is its toggle).
        link('pnl', 'P&L', 'report', '/reports/monthly-pnl', canAccessReports, (p) => under(p, '/reports/monthly-pnl') || under(p, '/reports/income-statement')),
        link('cf', 'Cash Flow', 'in', '/reports/cash-flow', canAccessDeptReports, (p) => under(p, '/reports/cash-flow') || under(p, '/reports/monthly-cash-flow')),
        link('rp', 'Receipt & Payment', 'receipt', '/reports/receipt-payment', canAccessDeptReports, (p) => under(p, '/reports/receipt-payment') || under(p, '/reports/monthly-receipt-payment')),
        link('bs', 'Balance Sheet', 'tree', '/reports/balance-sheet', canAccessReports),
        link('tb', 'Trial Balance', 'approve', '/reports/trial-balance', canAccessReports),
        link('debtor', 'Debtor Aging', 'people', '/reports/debtor-aging', canAccessDeptReports),
        link('loan', 'Loan Aging', 'percent', '/reports/loan-aging', canAccessReports),
        link('stmt', 'Company Statement', 'invoice', '/reports/company-statement', canAccessReports),
        link('coa', 'Chart of Account', 'tree', '/settings?tab=accounts', canAccessCategories, (p, q) => p === '/settings' && q?.get('tab') === 'accounts', {
          permissionTabs: ['fin.chart_of_account'],
        }),
        link('base-rate', 'Base Rate History', 'percent', '/reports/base-rate', canAccessReports),
      ],
    },
    {
      label: 'Department',
      tone: 'gold',
      items: [
        link('dp', 'Dept Pool', 'org', '/dept-pool', canAccessDeptPool, (p) => p === '/dept-pool' || under(p, '/dept-pool/submissions') || under(p, '/dept-pool/contracts')),
        ...depts.map((d) =>
          link(`dp-${d.slug}`, d.label, DEPT_ICON[d.slug] ?? 'org', statementPath(d.slug), readsDeptStatements, (p) =>
            under(p, `/dept-pool/statements/${d.slug}`) || (d.poolPath !== undefined && under(p, d.poolPath)),
          ),
        ),
        link('venture-pool', 'Venture Pool', 'in', '/venture-pool', canAccessVenturePool),
        // The Principal's own (2026-10-17, the user's pick): a department's payroll, any department.
        ...(opts.principal ? [link('opex', 'OPEX', 'people', '/opex', canAccessOpex)] : []),
      ],
    },
    ...(opts.principal ? [{
      label: 'IT support',
      tone: 'slate',
      items: [link('it-requests', 'IT requests', 'buoy', '/it-requests', viewer => !viewer.viewingAs && canDo(viewer, 'it_requests', 'view'))],
    } satisfies HrNavSection, {
      // Whose AI reads the portal (2026-12-24 — the user: "Principal 有多一个 Setting View 是 AI Connector，可以加在左边的 Sidebar").
      label: 'Setting',
      tone: 'gold',
      items: [
        link('ai-connector', 'AI Connector', 'link', '/ai-connector', viewer => !viewer.viewingAs && canAccessSettings(viewer)),
        // Is Venture up, as the watch outside it sees it (2027-01-02).
        link('system-health', 'System Health', 'pulse', '/system-health', viewer => !viewer.viewingAs && canAccessSystemHealth(viewer)),
      ],
    } satisfies HrNavSection] : []),
  ]
}

/** A row of the footer's account menu: a page to open, or its window (Change password). */
export interface AccountMenuItem {
  key: string
  label: string
  icon: HrIconName
  href?: string
  window?: 'password'
  permissionTabs?: readonly string[]
  visible: (viewer: NavViewer) => boolean
  /** Its name for this viewer, where it is not always the same (Claim, or Claim & approve for its holder — 2026-10-29). */
  labelFor?: (viewer: NavViewer) => string
}

export interface AccountMenuGroup {
  title: string
  items: AccountMenuItem[]
}

/**
 * The footer's menu (the design's D13): Account — password for a personal login, IT support for every account, Claim for
 * whoever sends their own (2026-10-29) —, then Admin.
 * The Principal's own view adds Access log and Settings to Admin (2026-10-17, the user's pick: "Audit Log ·
 * Access log · Departments · Meeting Rooms · Settings") — Settings opens on Treasury, its strip reaching the rest.
 * No Edit profile (2026-10-17 — the user: one's record is changed through Me › Profile, which HR approves).
 */
export function finAccountMenu(opts: FinNavOptions = {}): AccountMenuGroup[] {
  return [
    {
      title: 'Account',
      items: [
        { key: 'password', label: 'Change password', icon: 'lock', window: 'password', visible: canChangePassword },
        { key: 'it-support', label: 'IT support', icon: 'buoy', href: '/it-support', visible: viewer => !viewer.viewingAs },
      ],
    },
    {
      title: 'Admin',
      items: [
        { key: 'audit', label: 'Audit Log', icon: 'report', href: '/audit-log', visible: canSeeAuditChanges },
        ...(opts.principal
          ? [{ key: 'access', label: 'Access log', icon: 'shield', href: '/audit-log/access', visible: canAccessAuditLog } satisfies AccountMenuItem]
          : []),
        // Settings › Departments is Finance's (the Chart of Account's tab).
        { key: 'depts', label: 'Departments', icon: 'org', href: '/settings?tab=departments', permissionTabs: ['fin.chart_of_account'], visible: canAccessCategories },
        { key: 'rooms', label: 'Meeting Rooms', icon: 'room', href: '/admin/rooms', visible: canAccessMeetingRooms },
        ...(opts.principal
          ? [{ key: 'settings', label: 'Settings', icon: 'bank', href: '/settings', permissionTabs: ['pri.settings'], visible: canAccessSettings } satisfies AccountMenuItem]
          : []),
      ],
    },
  ]
}

/** The menu this viewer sees: a group with nothing left drops out. */
export function visibleAccountMenu(groups: AccountMenuGroup[], viewer: NavViewer): AccountMenuGroup[] {
  return groups
    .map((g) => ({
      ...g,
      items: g.items
        .filter((i) => i.visible(viewer) && (i.href === undefined || opensPath(viewer.tabs, i.href, i.permissionTabs)))
        .map((i) => (i.labelFor ? { ...i, label: i.labelFor(viewer) } : i)),
    }))
    .filter((g) => g.items.length > 0)
}

/**
 * The page a menu row opens is the page being read (Departments on /settings?tab=departments). The closest
 * row wins: Access log on /audit-log/access, Departments over the Principal's Settings on its own tab.
 */
export function accountMenuActive(groups: AccountMenuGroup[], pathname: string, search?: URLSearchParams | null): string | null {
  let best: { key: string; score: number } | null = null
  for (const g of groups) {
    for (const i of g.items) {
      if (!i.href) continue
      const [path, query] = i.href.split('?')
      if (!under(pathname, path)) continue
      const tab = query ? new URLSearchParams(query).get('tab') : null
      if (tab !== null && search?.get('tab') !== tab) continue
      const score = path.length * 2 + (tab === null ? 0 : 1)
      if (!best || score > best.score) best = { key: i.key, score }
    }
  }
  return best?.key ?? null
}
