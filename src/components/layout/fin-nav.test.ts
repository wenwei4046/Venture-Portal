import { describe, expect, it } from 'vitest'
import { PROD_LOGINS } from '@/lib/page-tabs.fixtures'
import { lensNav } from '@/lib/view-as'
import { userTabs } from '@/lib/page-tabs'
import { statementDepts } from '@/lib/dept-statements'
import { accountMenuActive, finAccountMenu, finNavSections, visibleAccountMenu } from './fin-nav'
import { activeHrNavKey, visibleHrNav } from './hr-nav'
import type { NavData, NavViewer } from './nav-config'

// Finance's sidebar (2026-10-14, the Finance revamp v2 — `Finance Desktop.dc.html`):
// Overview, then Daily · Fund · Report · Department in that order, Admin in the
// footer's account menu; Approvals only for whoever holds it (the user's call);
// no Overdue (its page is gone); no Claims (the user took it out, 2026-10-15).

const login = (email: string, extra: Partial<NavViewer> = {}): NavViewer => {
  const f = PROD_LOGINS.find((l) => l.email === email)!
  return { id: email, role: f.role, permissions: f.keys, actions: f.actions, ...extra } as unknown as NavViewer
}
const finance = login('finance@venture.my')
const carrie = login('carrieong1218@gmail.com', { personalLogin: true })
const data: NavData = { revenueSubDepts: [], deptPoolDepts: statementDepts([]) }

const labels = (v: NavViewer) => visibleHrNav(finNavSections(data), v).map((s) => [s.roman, s.label, s.items.map((i) => i.label)])

describe("Finance's sidebar", () => {
  it('lists finance@’s rows in the design’s order', () => {
    expect(labels(finance)).toEqual([
      [null, null, ['Overview']],
      ['I.', 'Daily', ['Payment voucher', 'Payment request', 'Receipt', 'Invoice', 'Billing Allocator', 'Daily Bank', 'Reconciliation', 'Journal Entries', 'Fixed Assets']],
      ['II.', 'Fund', ['Fund IN', 'Fund OUT', 'Invoice Financing', 'Repayment', 'Statements']],
      ['III.', 'Report', ['General Ledger', 'P&L', 'Cash Flow', 'Receipt & Payment', 'Balance Sheet', 'Trial Balance', 'Debtor Aging', 'Loan Aging', 'Company Statement', 'Chart of Account', 'Base Rate History']],
      ['IV.', 'Department', ['Dept Pool', 'Venture', 'Marketing', 'Finance', 'HR', 'Director Office', 'Director', 'Venture Pool']],
    ])
  })

  it('has no Overdue — its page went on 2026-10-14', () => {
    const all = finNavSections(data).flatMap((s) => s.items)
    expect(all.map((i) => i.label)).not.toContain('Overdue')
    expect(all.map((i) => i.href)).not.toContain('/overdue')
  })

  // The old pool Claims went on 2026-10-15; one's own Claim stands under Approvals since 2026-11-05 (the user: "可以做在显眼一点
  // 的位置吗？") — a login of one's own only, never a shared one nor while viewing as.
  it('lists one’s own Claim under Approvals in Daily, for a login of one’s own', () => {
    const principal = login('principal@venture.my')
    const daily = (v: NavViewer) => visibleHrNav(finNavSections(data), v).find((s) => s.label === 'Daily')!.items.map((i) => i.label)
    expect(daily({ ...principal, personalLogin: true } as NavViewer).slice(0, 2)).toEqual(['Approvals', 'Claim'])
    expect(daily(principal)).not.toContain('Claim')
    expect(daily({ ...principal, personalLogin: true, viewingAs: { id: 'x', name: 'X' } } as NavViewer)).not.toContain('Claim')
    expect(daily({ ...carrie, tabs: [...(carrie.tabs ?? []), 'fin.my_claims.view', 'fin.claims_approve.view'] } as NavViewer)).toContain('Claim & approve')
    expect(finNavSections(data).flatMap((s) => s.items).map((i) => i.label)).not.toContain('Claims')
    expect(activeHrNavKey(finNavSections(data), '/claims', null)).toBe('claim')
  })

  it('puts Approvals first in Daily for whoever may decide (the Principal’s Finance lens)', () => {
    const principal = login('principal@venture.my')
    const daily = visibleHrNav(finNavSections(data), principal).find((s) => s.label === 'Daily')!
    expect(daily.items[0].label).toBe('Approvals')
  })

  it('drops what the account cannot open, and the numerals count what is left (Carrie, Finance · Maker)', () => {
    const sections = visibleHrNav(finNavSections(data), carrie)
    expect(sections.map((s) => s.label)).toEqual([null, 'Daily', 'Fund', 'Department'])
    expect(sections.find((s) => s.label === 'Department')?.roman).toBe('III.')
    expect(sections.find((s) => s.label === 'Department')?.items.map((i) => i.label)).toEqual(['Venture Pool'])
  })

  it('lists the departments the registry hands in (IT, Revenue Department …)', () => {
    const more: NavData = {
      revenueSubDepts: [],
      deptPoolDepts: statementDepts([
        { id: 'it', name: 'IT', segmentKey: 'it', poolGlCode: '1100', billingModeKey: 'it_attribution', isInternal: false },
      ] as never),
    }
    const dept = visibleHrNav(finNavSections(more), finance).find((s) => s.label === 'Department')!
    expect(dept.items.map((i) => i.label)).toContain('IT')
  })

  it('follows the lens: the Principal on Finance’s view lists only Finance’s tabs', () => {
    const principal = login('principal@venture.my')
    const tabs = userTabs(null, principal.actions, principal.permissions as string[])
    const lens = lensNav({ ...principal, role: 'finance', actualRole: 'principal', tabs } as never) as NavViewer
    const rows = visibleHrNav(finNavSections(data), lens).flatMap((s) => s.items.map((i) => i.label))
    expect(rows).toContain('Payment voucher')
    expect(rows).toContain('Chart of Account')
  })

  it('draws Payment voucher and Payment request under one Payments heading (2026-10-29)', () => {
    const daily = finNavSections(data).find((s) => s.label === 'Daily')!
    const grouped = daily.items.filter((i) => i.group?.key === 'payments')
    expect(grouped.map((i) => [i.key, i.label, i.href])).toEqual([
      ['payments', 'Payment voucher', '/payments'],
      ['payment-requests', 'Payment request', '/payments/requests'],
    ])
    expect(grouped[0].group?.label).toBe('Payments')
    // The two stand together: nothing of another group between them.
    const at = daily.items.findIndex((i) => i.key === 'payments')
    expect(daily.items[at + 1].key).toBe('payment-requests')
  })

  it.each([
    ['/dashboard', null, 'overview'],
    ['/payments', null, 'payments'],
    ['/payments/payroll-requests', null, 'payments'],
    ['/payments/requests', null, 'payment-requests'],
    ['/payments/requests', 'tab=payroll', 'payment-requests'],
    ['/payments/new', null, 'payments'],
    ['/payments/new', 'mode=receipt', 'receipts'],
    ['/receipts', null, 'receipts'],
    ['/statements', null, 'invoices'],
    ['/invoices/abc', null, 'invoices'],
    ['/billing/requests', null, 'invoices'],
    ['/billing-allocator/abc', null, 'billing'],
    ['/reconciliation', null, 'recon'],
    ['/reconciliation/journal', null, 'recon'],
    ['/reconciliation/journal-entries/abc', null, 'journal'],
    ['/statements/monthly', 'period=2026-09', 'statements'],
    ['/statements/abc', null, 'statements'],
    ['/repayment-schedule', null, 'repayment'],
    ['/reports/income-statement', null, 'pnl'],
    ['/reports/monthly-cash-flow', null, 'cf'],
    ['/settings', 'tab=accounts', 'coa'],
    ['/settings', 'tab=departments', null],
    ['/dept-pool', null, 'dp'],
    ['/dept-pool/statements/marketing', 'view=pnl', 'dp-marketing'],
    ['/dept-pool/marketing', null, 'dp-marketing'],
    ['/venture-pool', null, 'venture-pool'],
    ['/admin/rooms', null, null],
  ])('%s?%s lights %s', (path, query, key) => {
    expect(activeHrNavKey(finNavSections(data), path, query ? new URLSearchParams(query) : null)).toBe(key)
  })
})

describe("Finance's account menu", () => {
  it('opens Account and Admin for Carrie', () => {
    const groups = visibleAccountMenu(finAccountMenu(), carrie)
    expect(groups.map((g) => [g.title, g.items.map((i) => i.label)])).toEqual([
      // No Edit profile (2026-10-17): one's record changes through Me › Profile, which HR approves. Claim left for the
      // sidebar's Daily on 2026-11-05.
      ['Account', ['Change password', 'IT support']],
      ['Admin', ['Audit Log', 'Meeting Rooms']],
    ])
  })

  it('lets a shared login ask IT for help, with no password control', () => {
    const groups = visibleAccountMenu(finAccountMenu(), finance)
    expect(groups.map((g) => [g.title, g.items.map((i) => i.label)])).toEqual([
      ['Account', ['IT support']],
      ['Admin', ['Audit Log', 'Departments', 'Meeting Rooms']],
    ])
    expect(groups[0].items[0].href).toBe('/it-support')
  })

  it('keeps Account away while viewing as somebody', () => {
    const groups = visibleAccountMenu(finAccountMenu(), { ...carrie, viewingAs: { id: 'x', name: 'X' } })
    expect(groups.map((g) => g.title)).toEqual(['Admin'])
  })

  it('knows the page a row opens', () => {
    expect(accountMenuActive(finAccountMenu(), '/settings', new URLSearchParams('tab=departments'))).toBe('depts')
    expect(accountMenuActive(finAccountMenu(), '/audit-log/access', null)).toBe('audit')
    expect(accountMenuActive(finAccountMenu(), '/payments', null)).toBeNull()
    expect(accountMenuActive(finAccountMenu(), '/it-support', null)).toBe('it-support')
  })
})

// 2026-10-17 — the Principal's own view wears this sidebar (the user: "take the same totally view with finance.
// no need show hr, cause can switch view to hr"), with the rows of its own the user placed: OPEX at Department's
// foot; Access log and Settings in the account menu's Admin ("Audit Log · Access log · Departments · Meeting
// Rooms · Settings"). No HR page, no Claims.
describe("the Principal's own view", () => {
  const principal = login('principal@venture.my')
  const tabs = userTabs(null, principal.actions, principal.permissions as string[])
  const own = { ...principal, tabs } as NavViewer

  it('lists Finance’s sidebar with OPEX at Department’s foot — and none of HR’s pages', () => {
    const sections = visibleHrNav(finNavSections(data, { principal: true }), own)
    // Setting › AI Connector (2026-12-24).
    expect(sections.map((s) => s.label)).toEqual([null, 'Daily', 'Fund', 'Report', 'Department', 'Setting'])
    expect(sections.at(-1)!.items.map((i) => i.href)).toEqual(['/ai-connector'])
    expect(sections.find((s) => s.label === 'Daily')!.items[0].label).toBe('Approvals')
    const dept = sections.find((s) => s.label === 'Department')!.items.map((i) => i.label)
    expect(dept.slice(-2)).toEqual(['Venture Pool', 'OPEX'])
    const hrefs = sections.flatMap((s) => s.items.map((i) => i.href))
    for (const hr of ['/hr-costing', '/director-salary', '/director-pool', '/team/people', '/hiring/requests', '/attendance/today', '/claims']) {
      expect(hrefs.some((h) => h.startsWith(hr))).toBe(false)
    }
  })

  it('puts Access log and Settings in Admin, in the user’s order', () => {
    const groups = visibleAccountMenu(finAccountMenu({ principal: true }), own)
    expect(groups.map((g) => [g.title, g.items.map((i) => i.label)])).toEqual([
      ['Account', ['IT support']],
      ['Admin', ['Audit Log', 'Access log', 'Departments', 'Meeting Rooms', 'Settings']],
    ])
    const settings = groups.find(g => g.title === 'Admin')!.items.find((i) => i.key === 'settings')!
    expect(settings.href).toBe('/settings')
  })

  it('adds nothing to Finance’s own view — finance@ and the Principal’s Finance lens', () => {
    expect(finNavSections(data).flatMap((s) => s.items).map((i) => i.key)).not.toContain('opex')
    expect(finNavSections(data).flatMap((s) => s.items).map((i) => i.key)).not.toContain('it-requests')
    expect(finAccountMenu().flatMap((g) => g.items).map((i) => i.key)).not.toContain('settings')
    const lens = lensNav({ ...principal, role: 'finance', actualRole: 'principal', tabs } as never) as NavViewer
    expect(visibleAccountMenu(finAccountMenu({ principal: true }), lens).flatMap((g) => g.items.map((i) => i.label))).not.toContain('Settings')
  })

  // 2027-01-02: beside AI Connector, for whoever holds System Health's own tick, and never while viewing as somebody.
  it('lists System Health in Setting for whoever holds it, never during view-as', () => {
    const sections = finNavSections(data, { principal: true })
    const setting = (viewer: NavViewer) => visibleHrNav(sections, viewer).find((s) => s.label === 'Setting')?.items.map((i) => i.label)
    const allowed = { ...own, permissions: [...own.permissions, 'system_health' as const], tabs: [...tabs, 'pri.system_health.view'] }
    expect(setting(allowed)).toEqual(['AI Connector', 'System Health'])
    expect(setting(own)).toEqual(['AI Connector'])
    // The tick without the page's tab, as the page itself asks both.
    expect(setting({ ...allowed, tabs })).toEqual(['AI Connector'])
    expect(setting({ ...allowed, viewingAs: { id: 'other', name: 'Other' } })).toBeUndefined()
    expect(activeHrNavKey(sections, '/system-health')).toBe('system-health')
    expect(finNavSections(data).flatMap((s) => s.items).map((i) => i.key)).not.toContain('system-health')
  })

  it('gives the Principal one IT requests desk only when its account may view it, never during view-as', () => {
    const sections = finNavSections(data, { principal: true })
    const keys = (viewer: NavViewer) => visibleHrNav(sections, viewer).flatMap(section => section.items.map(item => item.key))
    const allowed = { ...own, permissions: [...own.permissions, 'it_requests' as const], actions: { ...own.actions, 'it_requests.view': 'all' as const } }
    expect(keys(allowed)).toContain('it-requests')
    expect(keys(own)).not.toContain('it-requests')
    expect(keys({ ...allowed, viewingAs: { id: 'other', name: 'Other' } })).not.toContain('it-requests')
    expect(activeHrNavKey(sections, '/it-requests')).toBe('it-requests')
  })

  it('lights the closest row: Access log on its page, Departments on its tab, Settings on the others', () => {
    const menu = finAccountMenu({ principal: true })
    expect(accountMenuActive(menu, '/audit-log/access', null)).toBe('access')
    expect(accountMenuActive(menu, '/audit-log', null)).toBe('audit')
    expect(accountMenuActive(menu, '/settings', new URLSearchParams('tab=departments'))).toBe('depts')
    expect(accountMenuActive(menu, '/settings', new URLSearchParams('tab=treasury'))).toBe('settings')
    expect(accountMenuActive(menu, '/settings', null)).toBe('settings')
    expect(activeHrNavKey(finNavSections(data, { principal: true }), '/opex', null)).toBe('opex')
  })
})
