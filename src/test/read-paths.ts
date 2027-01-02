import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { APPROVE, scanReads, type Gate, type ReadSite, type Want } from './scan-reads'
import { TABLE_WRITES, type WriteCommand } from '@/lib/permission-table-writes'

/**
 * Every way a session READS a table, and who gets there (PR3d, 2026-10-09):
 * the app's reads (scan-reads.ts), with what the scan cannot see written down
 * here — a check made by hand, a branch of one page, a table chosen at run
 * time, a function nothing calls — and the database's own reads under the
 * caller's session: SECURITY INVOKER functions the app calls, INVOKER triggers
 * (they read as whoever wrote), the row policies' own subqueries, and the
 * table's writers (an UPDATE / DELETE … WHERE and a RETURNING read the rows).
 *
 * permission-table-reads.test.ts holds TABLE_READS to all of it; the
 * migration's list was derived from it.
 */

// ── What the scan cannot see ─────────────────────────────────────────────────

/** Checks written by hand, by `file#function`: whoever passes holds one of these. */
export const GUARDS: Readonly<Record<string, Gate>> = {
  'src/app/(member)/member/(app)/products/page.tsx#ProductListPage':
    { wants: ['product_list.view'], text: 'canOpenProductList (Product list · View, the session’s or the masked Principal’s)' },
  'src/app/(portal)/approvals/payroll-run/[id]/page.tsx#PayrollRunApprovalPage':
    { wants: ['approvals.view', ...APPROVE, 'hr_costing.view:own', 'treasury.view'], text: 'canSeeApprovals(user) || can(user, hr_costing, treasury)' },
  'src/lib/member/server.ts#loadDepartmentIncome':
    { wants: ['revenue.view:own'], text: 'isPrincipalAccount — the Principal, who holds every action' },
  'src/lib/member/server.ts#loadMemberIncome':
    { wants: ['service_role'], text: 'every read goes through adminClient(), after member_income_context authorised the session' },
  'src/app/(portal)/layout.tsx#PortalLayout':
    { wants: ['revenue.view:own'], text: 'canAccessRevenue(user) — the sidebar’s Revenue sub-departments (listSubDepartments)' },
  'src/components/layout/BottomTabBar.tsx#BottomTabBar':
    { wants: ['approvals.view', ...APPROVE], text: 'canApprove(viewer) — the phone’s approvals badge' },
  // 2027-01-02 — the number beside Payment request, asked from the browser: only where the menu draws that row (fin-nav.ts:
  // canAccessTreasury, the page's tab open).
  'src/components/layout/FinSidebar.tsx#useWaitingRequests':
    { wants: ['treasury.view'], text: 'the menu’s Payment request row — canAccessTreasury(user) with the page’s tab open' },
  // 2026-10-17 — the Principal's own view opens the Finance app with an Approvals tab: its badge is read only
  // where the tab is drawn — the sidebar's Approvals row, `canApprove` and its page's tabs.
  'src/app/(fin-app)/fin-app/layout.tsx#FinAppLayout':
    { wants: ['approvals.view', ...APPROVE], text: 'hasApprovalsTab(user) — canApprove, the Principal’s Approvals tab badge' },
  'src/app/(portal)/payments/voucher-doc/route.tsx#readSubmissions':
    { wants: ['treasury.view'], text: 'can(user, treasury) — the voucher print’s approval requests, the treasury’s read only' },
  'src/lib/attendance/payroll-write.ts#payrollMarksFor':
    { wants: ['hr_costing.view:own'], text: 'can(user, hr_costing) with the Payroll tab open — Month close shows where each person’s payroll stands to a payroll reader only' },
  // 2026-10-17 — HR Mobile: a person's Call and Message dial People's own mobile column, read only while People is
  // open to them (appAccess(user).parts.people: can(team) || can(team_directory), with People's tab).
  'src/lib/hr-app/server.ts#mobiles':
    { wants: ['team.view:own'], text: 'appAccess(user).parts.people — People (team / team_directory) with its tab open' },
  // 2026-10-28 — Marketing's own pool: Finance's Marketing P&L and Cash Flow in Marketing's view. The ledger opens to
  // the treasury only, so the page, the lines it opens and its files read through the service role once their own
  // View or Export is held, Marketing's segment named in code (lib/marketing/pool.ts).
  // 2026-11-05 — a loan repayment's lines in the reports name the borrower and the loan: the loans are read only for
  // a company-wide reader (Reports · View); a department's reader of the same reports gets none.
  'src/lib/gl-reports.ts#fetchLoanRefs':
    { wants: ['reports.view'], text: 'reportsCompanyWide(user) — Reports · View, the loans behind a repayment’s lines' },
  // 2026-12-17 — Bank Reconciliation's book lines name who they are with: read for the treasury's readers only.
  'src/lib/recon-party.ts#fetchReconParties':
    { wants: ['treasury.view'], text: 'canAccessTreasury(user) — Treasury · View, the loans, vouchers and borrowings behind a book line' },
  // 2026-12-25 — the roster for the AI connector's people tools, which import it as they run: the staff table where
  // the People page reads it, the directory otherwise.
  'src/app/(portal)/team/people/_lib/roster-read.ts#readPeople':
    { wants: ['team.view:own'], text: 'readsStaffTable(user) — can(user, team)' },
  'src/app/(portal)/marketing/pool/page.tsx#MarketingPoolPage':
    { wants: ['service_role'], text: 'every read goes through adminClient(), once Marketing pool · View is held on its page — Marketing’s segment only' },
  'src/app/(portal)/marketing/pool/actions.ts#openMarketingPoolRow':
    { wants: ['service_role'], text: 'every read goes through adminClient(), once Marketing pool · View is held on its page — Marketing’s segment only' },
  'src/app/(portal)/marketing/pool/export/route.tsx#GET':
    { wants: ['service_role'], text: 'every read goes through adminClient(), once Marketing pool · Export is held on its page — Marketing’s segment only' },
  // 2026-12-27 — Lead Gen OS's server reads the CRM's leads of IR and DC: no session, the feed's own key (lib/leadgen-feed/key.ts),
  // and the two routes hand their adminClient() to these reads (docs/leadgen-feed/contract.md). Of a salesperson, the name alone.
  'src/lib/leadgen-feed/leads-read.ts#readLeads':
    { wants: ['service_role'], text: 'every read goes through the leads route’s adminClient(), once the feed’s key is held — Lead Gen OS’s server, no session' },
  'src/lib/leadgen-feed/leads-read.ts#readPeople':
    { wants: ['service_role'], text: 'every read goes through the people route’s adminClient(), once the feed’s key is held — Lead Gen OS’s server, no session' },
  // 2027-01-02 — once an hour the hourly cron (api/member-queue, Vercel's own secret) asks which Pages and numbers are connected, and when what sends
  // by itself last came (lib/system-health/connections.ts): a handful of rows, of which the watch is told names of our own and a code each.
  'src/lib/system-health/connections.ts#ofMeta':
    { wants: ['service_role'], text: 'every read goes through the hourly cron’s adminClient() — no session' },
  'src/lib/system-health/connections.ts#whoSends':
    { wants: ['service_role'], text: 'every read goes through the hourly cron’s adminClient() — no session' },
  // …and how long the pages took to open (lib/system-health/pages.ts): of each row the page's pattern and its time, nobody's name.
  'src/lib/system-health/pages.ts#openedSince':
    { wants: ['service_role'], text: 'every read goes through the hourly cron’s adminClient() — no session' },
}

/**
 * A page that branches on the viewer's cells (lib/surfaces.ts) reads each
 * table in one branch: `file#function` → the action that opens a branch → the
 * tables read there.
 */
export const BRANCHES: Readonly<Record<string, Readonly<Record<Want, readonly string[]>>>> = {
  'src/app/(portal)/dashboard/page.tsx#DashboardPage': {
    // overviewFor → 'treasury': the summary, the bank accounts, the queues and their live amounts,
    // and (2026-10-09) every live deal's repayment plan — its terms over time — for the
    // Overdue instalments and Coming up sections (lib/repayment-book) — a
    // director's fund source by the director's name (2026-10-12).
    'treasury.view': [
      'approval_requests', 'bank_accounts', 'base_rate_history', 'dept_pools', 'directors', 'fund_source_repayments', 'fund_sources',
      'invoice_payout_pool', 'invoices', 'journal_entries', 'journal_lines', 'loans', 'overdue_records', 'payment_vouchers',
      'repayments', 'treasury_terms_history', 'venture_pool',
    ],
    // Finance's view (2026-10-14, the Finance revamp v2's Overview): this month's allocations not yet
    // billed — read only with the billing key, as the Invoice and allocator pages (canAccessBilling,
    // dashboard/_lib/finance-overview.ts).
    'billing.view': ['alloc_txns', 'invoices'],
    // HR's Overview (2026-10-14): Comm Cal opens the sub-department last picked — canAccessRevenue(user).
    'revenue.view:own': ['comm_sub_departments', 'comm_schemes'],
  },
  'src/app/(portal)/approvals/[id]/page.tsx#ApprovalDetailPage': {
    // The request is read first, and the page stops (notFound) unless a row
    // policy shows it: the queue, an approver of its kind, or the treasury.
    // (The department that raised its own expense went with the Dept
    // Manager, 2026-10-17.)
    'treasury.view': ['approval_requests', 'loans', 'payment_vouchers', 'payment_voucher_sources', 'payment_attachments', 'bank_accounts'],
    'approvals.view': ['approval_requests', 'loans', 'payment_vouchers', 'payment_voucher_sources', 'payment_attachments', 'bank_accounts'],
    ...Object.fromEntries(APPROVE.map(a => [a, ['approval_requests', 'loans', 'payment_vouchers', 'payment_voucher_sources', 'payment_attachments', 'bank_accounts']])),
  },
  // The Finance phone app's Overview (2026-10-15, M01) — the desktop Overview's counts
  // (loadFinanceOverviewCounts): the vouchers only for the treasury, the invoices and
  // this month's allocations only for Billing (canAccessTreasury / canAccessBilling).
  'src/app/(fin-app)/fin-app/page.tsx#FinAppOverview': {
    // …and, for the Principal's own view with the treasury (2026-10-17, loadPrincipalOverview), what waits for
    // its decision and the treasury dashboard's summary (dashboard_summary — the desktop Overview's own reads).
    'treasury.view': [
      'payment_vouchers', 'approval_requests', 'bank_accounts', 'base_rate_history', 'dept_pools', 'fund_source_repayments', 'fund_sources',
      'invoice_payout_pool', 'journal_entries', 'journal_lines', 'loans', 'overdue_records', 'repayments', 'venture_pool',
    ],
    'billing.view': ['alloc_txns', 'invoices'],
  },
}

/** from(<chosen at run time>), by `file#function` → the tables it may name. */
export const DYNAMIC_TABLES: Readonly<Record<string, readonly string[]>> = {
  // Hands on the commission engine's own reads and notes them; each is named where it is made (revenue/_lib/commission-input.ts).
  // Only ever given the service role's client.
  'src/lib/member/commission-month.ts#noting': [],
  'src/lib/approval-amounts.ts#resolveLiveApprovalAmounts': ['payment_vouchers', 'fund_sources', 'loans'],
  'src/app/(member)/member/(app)/products/load.ts#count': ['erp_products', 'erp_product_models', 'erp_maintenance_options', 'erp_fabrics'],
  'src/app/(portal)/revenue/config-actions.ts#cloneSchemeChildren': ['comm_item_groups', 'comm_kpi_items', 'comm_cost_ratios', 'comm_kpi_thresholds', 'comm_promotion_rules'],
  // The work of updatePaymentVoucher and its in-words twin (2026-10-16).
  'src/app/(portal)/payments/actions.ts#updatePaymentVoucherWork': ['payroll_voucher_lines', 'payroll_statutory_voucher_lines'],
  'src/lib/hierarchy-writes.ts#updateChecked': ['comm_hierarchy'],
}

/**
 * Reads made FOR WHOEVER MAY: the answer is whatever the viewer's own row
 * policies return, and less is not an error — `file#function` → why.
 */
export const WHOEVER_MAY: Readonly<Record<string, string>> = {
  'src/app/(portal)/audit-log/_lib/ref-labels.ts#loadRefLabels':
    'The names behind the ids in the audit log: a name the reader may not read stays a short id.',
  'src/app/(portal)/audit-log/_lib/ref-labels.ts#findRecords':
    'A record of the audit log by its number or name: one the reader may not read is not found.',
  'src/lib/terms-change-request.ts#readTermsChange':
    'A terms change request’s figures (the deal, its terms history, its repayments): a reader the deal is not open to gets the ask in words, the figures left out — only the Principal decides it.',
  'src/lib/mcp/tools.ts#readTable':
    'The AI connector’s read: a table picked from ai_connector_catalogue() at run time, for an account with Ultimate full access (agentCaller), under its own session — its row policies answer.',
  // The connector's named tools (2026-12-25) import their page's reader as they run, which the scan does not follow.
  'src/lib/mcp/toolkit/finance.ts#run':
    'A tool of the AI connector: run only once its page’s tab and that page’s own gate have both let the person in (namedFor, lib/mcp/named.ts), under their own session.',
}

/** Functions nothing calls (dead code): no session reaches their reads. */
export const NOT_CALLED: readonly string[] = [
  'src/lib/cfo-reports.ts#fetchBalanceSheet',
  'src/lib/cfo-reports.ts#fetchCashflowStatement',
  'src/lib/cfo-reports.ts#resolveLedgerSourceMeta',
  'src/lib/cfo-reports.ts#resolveSourceDescriptions',
  'src/lib/loans-coa.ts#resolveInterestSuspenseLeaf',
  'src/lib/slack.ts#notifyNewApproval',
  'src/lib/slack.ts#notifyOverdueDetected',
  'src/lib/slack.ts#notifyStatementIssued',
  'src/lib/voucher-paid-helpers.ts#debitVoucherPools',
]

// ── The database's own reads under the caller's session (production, 2026-10-09) ──

/**
 * SECURITY INVOKER functions the app calls → every table their bodies (and the
 * INVOKER functions they call) name. Read as the caller.
 */
export const INVOKER_READS: Readonly<Record<string, readonly string[]>> = {
  // What the AI connector may ask for (mig 20261224090000): the database's own catalogue, no table of ours.
  ai_connector_catalogue: [],
  ar_account_code_for: ['chart_of_accounts', 'companies'],
  ar_account_for_invoice: ['chart_of_accounts', 'companies', 'invoices'],
  // Knock off advance (2026-12-22, mig 20261222030000): the advance, its knock-offs, the invoice, its credit notes, the lock.
  knock_off_advance: ['credit_notes', 'departments', 'dept_pools', 'invoices', 'payment_voucher_sources', 'payment_vouchers', 'period_locks', 'venture_pool'],
  // What an advance has left (Settle › Paid from an advance, 2026-12-22).
  customer_advance_left: ['payment_vouchers'],
  catalogue_add_combo: ['catalogue_combo_prices', 'catalogue_combos', 'catalogue_live_combos', 'erp_products'],
  catalogue_remove_combos: ['catalogue_combo_prices', 'catalogue_combos'],
  catalogue_save_fabric_upgrades: ['catalogue_fabric_upgrade_series', 'catalogue_fabric_upgrades'],
  catalogue_save_gwp: ['catalogue_gwp', 'catalogue_gwp_items', 'erp_products'],
  catalogue_save_kpi_items: ['comm_brands', 'comm_kpi_items', 'comm_schemes', 'erp_fabrics', 'erp_maintenance_options', 'erp_products'],
  comm_clear_first_paid_month: ['comm_cutovers'],
  commission_payroll_closed: [],
  comm_close_salespeople: ['comm_salesperson_closes', 'hr_staff_costs', 'users'],
  comm_reopen_salespeople: ['comm_salesperson_closes', 'users'],
  comm_replace_membership_position: ['comm_hierarchy'],
  comm_set_first_paid_month: ['comm_cutovers', 'comm_runs', 'users'],
  commission_order_period_locked: ['comm_order_releases', 'comm_runs'],
  commit_sales_import_batch: ['comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_orders'],
  // A CRM screen's look (mig 20261225050500): the rows written since the last one, and whom one sees — under each table's own row policy.
  crm_contacts_since: ['crm_contacts'],
  crm_messages_since: ['crm_messages'],
  crm_events_since: ['crm_events'],
  crm_contacts_seen: ['crm_contacts'],
  // The number beside Payment request (mig 20270103060000): the payrolls and their vouchers under their own row policies; the
  // claims and the staff's requests through claim_payment_queue() and payment_requests_for_finance(), which ask for the treasury.
  finance_requests_waiting: ['payment_vouchers', 'payroll_payment_requests'],
  // Everything but the chats, in one question (mig 20270103050000): each list under its own table's row policies.
  crm_rest: [
    'crm_ad_assign', 'crm_ad_names', 'crm_appointments', 'crm_auto_replies', 'crm_contact_labels', 'crm_contact_prefs', 'crm_contact_shares', 'crm_events',
    'crm_forms', 'crm_fulltime_rules', 'crm_invites', 'crm_labels', 'crm_message_hides', 'crm_message_stars', 'crm_notes', 'crm_partner_bookings',
    'crm_quick_replies', 'crm_showrooms', 'crm_staff', 'crm_staff_leave', 'crm_staff_prefs', 'crm_templates',
  ],
  // Today's CRM chat button (mig 20261014120000): one's own chats' unread, under crm_contacts' own row policy.
  crm_my_unread: ['crm_contact_prefs', 'crm_contacts'],
  dashboard_summary: [
    'approval_requests', 'bank_accounts', 'base_rate_history', 'companies', 'departments', 'dept_pools', 'director_payouts',
    'fund_source_repayments', 'fund_sources', 'hr_staff_costs', 'invoice_payout_pool', 'invoices', 'journal_entries',
    'journal_lines', 'loans', 'overdue_records', 'repayments', 'users', 'venture_pool',
  ],
  employee_chart_lifecycle: ['comm_hierarchy', 'comm_ranks', 'comm_schemes', 'comm_sub_department_directors', 'comm_sub_departments', 'departments', 'hr_staff_costs', 'titles'],
  erp_feed_close_month: ['comm_sub_departments', 'departments', 'erp_feed_closed_months', 'users'],
  erp_feed_reopen_month: ['erp_feed_closed_months', 'erp_sync_events'],
  erp_sync_ignore_agent: ['comm_agent_aliases', 'comm_ignored_agents', 'comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  erp_sync_ignored_agents: ['comm_ignored_agents', 'sales_orders'],
  erp_sync_sub_department: ['comm_sub_departments', 'departments'],
  erp_sync_unignore_agent: ['comm_ignored_agents', 'comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  erp_sync_unmatched_agents: ['comm_sub_departments', 'departments', 'sales_import_batches', 'sales_orders'],
  get_director_advance_opening_balance: ['director_advance_offsets', 'director_payouts'],
  gl_net_by_account: ['journal_entries', 'journal_lines'],
  // Does the database answer (mig 20270101171500): says the time, reads nothing. No page asks it — the watch outside Venture
  // does, every minute, with the publishable key (watch/src/places.ts).
  health_ping: [],
  // The ERP's own path is the service role; Comm Cal's "reopen a month" replays
  // the held deliveries through it under the session (replayHeldErpEvents).
  // (Its body says "claims" only in a comment.)
  // Since 20261013010000 every way out also writes the ERP audit trail and asks
  // whether a salesperson's standing close gave the commission.
  ingest_erp_sales_order: [
    'comm_agent_aliases', 'comm_brands', 'comm_cutovers', 'comm_item_groups', 'comm_order_releases', 'comm_organisers',
    'comm_products', 'comm_runs', 'comm_salesperson_closes', 'comm_schemes', 'comm_sub_departments', 'comm_upsales',
    'comm_venue_events', 'comm_venues', 'departments', 'erp_feed_settings', 'erp_sync_events', 'sales_import_batches',
    'sales_order_erp_changes', 'sales_order_lines', 'sales_orders',
  ],
  ladder_delete_level: ['title_levels', 'titles'],
  ladder_insert_level: ['title_levels'],
  lookup_eis: ['eis_act800_schedule'],
  lookup_epf: ['epf_third_schedule'],
  lookup_socso: ['socso_act4_schedule'],
  // Who is calling, in one question (mig 20270101230000): the caller's own row; the five readers it calls are DEFINER.
  current_caller: ['users'],
  // The Revenue app's open, in one question (mig 20270103200000): every reader it calls is DEFINER and asks who is calling itself.
  member_opening: [],
  match_erp_salesperson: ['comm_agent_aliases', 'comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  // Transfer from the waiting list (mig 20261010150000): the roster row as the caller; the request through two DEFINER functions.
  member_transfer_waiting: ['hr_staff_costs', 'titles'],
  next_account_code: ['chart_of_accounts'],
  revenue_apply_fair_calendar: ['comm_order_releases', 'comm_organisers', 'comm_runs', 'comm_venue_events', 'hr_staff_costs', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  revenue_dismiss_double_claim: ['comm_double_claim_dismissals', 'comm_order_releases', 'comm_runs', 'hr_staff_costs', 'sales_import_batches', 'sales_orders', 'users'],
  revenue_exclude_order: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_exclusions', 'sales_order_lines', 'sales_orders', 'users'],
  revenue_full_comm_order: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_half_comm', 'sales_orders'],
  revenue_half_comm_order: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_half_comm', 'sales_orders', 'users'],
  // No commission (2026-11-14): the list, and the half comm it takes off.
  revenue_comm_again_order: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_no_comm', 'sales_orders'],
  revenue_no_comm_order: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_half_comm', 'sales_order_no_comm', 'sales_orders', 'users'],
  revenue_fair_calendar: ['comm_organisers', 'comm_venue_events', 'comm_venues', 'sales_import_batches', 'sales_orders'],
  revenue_fair_calendar_moves: ['comm_order_releases', 'comm_organisers', 'comm_runs', 'comm_venue_events', 'hr_staff_costs', 'sales_import_batches', 'sales_orders'],
  revenue_include_order: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_exclusions', 'sales_order_lines', 'sales_orders', 'users'],
  revenue_move_order: ['comm_agent_aliases', 'comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments', 'sales_import_batches', 'sales_order_lines', 'sales_order_reassignments', 'sales_order_shares', 'sales_orders', 'users'],
  // comm_brands (20261112200000): comm_kpi_hits asks which bills are a brand's on its own scheme — their KPI items are their brand's own.
  revenue_month_orders: ['catalogue_gwp_items', 'comm_brand_cost_ratios', 'comm_brands', 'comm_cost_ratio_brands', 'comm_cost_ratios', 'comm_item_groups', 'comm_kpi_items', 'comm_organisers', 'comm_schemes', 'comm_venue_events', 'comm_venues', 'erp_fabrics', 'hr_staff_costs', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  revenue_pay_lines_closed: [],
  revenue_possible_double_claims: ['comm_double_claim_dismissals', 'comm_order_releases', 'comm_runs', 'hr_staff_costs', 'sales_import_batches', 'sales_orders'],
  revenue_restore_double_claim: ['comm_double_claim_dismissals'],
  revenue_set_order_brand: ['comm_brands', 'comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_order_brand_picks', 'sales_order_lines', 'sales_orders', 'users'],
  // Comm Cal › Tally (mig 20261112190000): every bill with its deposit day, its fair and the month a close released it.
  revenue_tally_orders: ['comm_item_groups', 'comm_order_releases', 'comm_schemes', 'hr_staff_costs', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  revenue_uncosted_products: ['catalogue_skus', 'comm_item_groups', 'comm_schemes', 'erp_products', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  // What a bill's special order charges for each special (20261112200000): the run and a bill's page read it for a brand's own KPI items.
  sales_order_special_money: ['sales_order_lines', 'sales_orders'],
  venue_event_organiser_for_order: ['comm_organisers', 'comm_venue_events', 'comm_venues'],
}

/**
 * The functions the app calls that run as their OWNER (SECURITY DEFINER,
 * production 2026-10-09): their reads meet no row policy — each asks for its
 * own action (PR3b). A new rpc must be put here or in INVOKER_READS.
 */
export const DEFINER_RPCS: ReadonlySet<string> = new Set([
  // Has anything the CRM shows changed (mig 20261225050500): counts and stamps, for whoever holds CRM · View.
  'crm_pulse',
  // AI Connector (mig 20261224200000): one's own answer, and the Principal's page — Settings · View / Manage.
  'ai_connector_mine', 'ai_connector_people', 'ai_connector_person', 'ai_connector_set', 'ai_connector_disconnect', 'ai_connector_tools', 'ai_connector_main', 'ai_connector_level',
  // …and what an AI asked to change (mig 20261226040000): its own person's alone, filed by an AI app's key.
  'ai_connector_change_file', 'ai_connector_change_read', 'ai_connector_changes_mine', 'ai_connector_change_take', 'ai_connector_change_end', 'ai_connector_change_drop',
  // …the questions people's AIs asked, and an AI's own two (mig 20261225200000): Settings · View; an AI app's key alone.
  'ai_connector_persons', 'ai_connector_activity', 'ai_connector_usage', 'ai_connector_asked', 'ai_connector_answered',
  // Which brands' leads the caller's CRM shows (mig 20261117160000): their own ticks.
  'crm_my_brands',
  // The Conts' SKUs for a quote, and when they last changed (mig 20261223110500): each asks revenue_app.create or product_list first.
  'conts_sku_for_quote', 'conts_sku_version',
  // The Conts ERP's sales orders (2026-12-26): the sync (the ERP's own key, asked first), what IR's and DC's page reads, and its answers.
  'conts_orders_start', 'conts_orders_people', 'conts_orders_ingest', 'conts_orders_finish', 'conts_orders_stop',
  'conts_orders_overview', 'conts_feeds', 'conts_salesperson_decide', 'conts_feed_save', 'conts_claim_save', 'conts_claim_cancel',
  // …and which chat brought each (mig 20261226060000): Insight's orders by one's own seat, team or View as; the CRM's by one's line there;
  // the link by CRM · Edit on both sides, the order's and the customer's.
  'member_conts_orders', 'crm_sales_orders', 'conts_order_chat_set', 'crm_save_form_in',
  // …the sync's too (mig 20261226070000): an order made from a quotation links itself, asked as the quotation's owner.
  'conts_orders_quotes',
  // …the sync's too (mig 20270103190000): the phone on each order, kept where no browser reads it.
  'conts_orders_phones',
  // …and the rows crm_sales_orders is made of (mig 20261226060000), asked straight by Lead Gen OS's reader alone: EXECUTE for the
  // service role and nobody else (lib/leadgen-feed/leads-read.ts, 2026-12-27).
  'conts_sales_rows',
  // People › Invite user (mig 20261016170000): which logins have an invite link not used yet — auth.users, Logins & invites · View.
  'account_invite_states',
  // Comm Cal › Tally › By sales order (mig 20261224110000): asks what comm_salesperson_closes' policies ask; NULL to anybody else.
  'revenue_houzs_commission',
  // …and the login itself (mig 20261020190000): the portal user, put on the person — Permissions · Create.
  'account_attach_login',
  'adjust_revenue_payroll_commission', 'amend_fund_source', 'amend_fund_source_from', 'amend_issued_invoice', 'amend_loan',
  'amend_loan_from', 'amend_loan_repayment', 'amend_loan_repayment_date', 'amend_voucher_date', 'approve_dept_payment_expense',
  'approve_payroll_run', 'approve_single_voucher', 'approve_voucher_batch', 'approve_voucher_batch_partial', 'audit_changes', 'audit_overview',
  // The CRM (crm-actions.ts): each asks who may first — crm_me / crm_can_reply / crm_sees_all, the IR scope (migs 20261002*–20261009230000).
  'crm_can_reply', 'crm_my_can', 'crm_people', 'crm_record_out', 'crm_record_unsent', 'crm_set_reaction',
  // How many visits a showroom's time holds already (mig 20261009160000): counts alone, for whoever has a CRM role.
  'crm_slot_counts',
  // Marketing's own P&L and Cash Flow for its people's AIs (mig 20261226050000): asks Marketing pool · View.
  'marketing_pool_ledger',
  // What departments paid the Venture Pool with no bank movement (mig 20261229120000): asks Venture Pool · View.
  'venture_pool_offsets',
  // Cold lead templates (mig 20261011140000): both ask crm_manages().
  'crm_template_statuses', 'crm_template_submitted', 'crm_import_templates', 'crm_template_header',
  // …onto a sub-department's list (mig 20261124210000): crm_set_sub asks crm_manages() and the sub-department's CRM reach.
  'crm_import_templates_in',
  // A number's or Page's sub-department (mig 20261124210000): whose templates its customers are sent — an id, nothing more.
  'crm_sub_of',
  // CRM Desktop rev 1 (mig 20261013100000): asks crm_manages().
  'crm_save_showroom_extras',
  // CRM photos, videos and voice notes (mig 20261013240000): asks crm_can_reply().
  'crm_set_out_media',
  // A document we send keeps its own name (mig 20261027110000): asks crm_can_reply().
  'crm_name_out_file',
  // CRM Desktop v2's Channels (mig 20261015100000): asks crm_manages().
  'crm_note_channel_save',
  // Settings › General (mig 20261018100000): crm_me() first — anybody in the CRM reads the reply lines and switches.
  'crm_settings_read',
  // Insight › Up next (mig 20261108120000): crm_me() first, then View at All or a downline.
  'crm_up_next',
  'crm_appt_types_read',
  // The chat's suggested replies (mig 20261029150000): crm_me() first — anybody in the CRM reads the team's past answers.
  'crm_reply_examples',
  'crm_partner_links_read',
  // A showroom's draft (mig 20261103100000): CRM · Manage only, [] for anybody else.
  'crm_showroom_drafts_read',
  // IR Quote (2026-11-05, mig 20261105120000): every read and write of the quotation and its drafts.
  'ir_quote_read', 'ir_quote_save_config', 'ir_quote_save_draft', // the Drive's two went 2026-11-10 (mig 20261110010000)
  // An ad's name from Ads Manager (mig 20261019100000): the webhooks' service role alone — EXECUTE for nobody else.
  'crm_ads_unnamed', 'crm_meta_name_ad', 'crm_ads_to_check', 'crm_meta_ad_status', 'crm_meta_ad_run', 'crm_set_messenger_blocked',
  // Auto-replies sent (mig 20261019120000): the webhooks' service role alone — EXECUTE for nobody else.
  'crm_auto_reply_due', 'crm_auto_reply_claim', 'crm_auto_reply_done',
  // An Instant Form lead's template sent at once (mig 20261130041254): the Messenger webhook's service role alone.
  'crm_form_template_due', 'crm_form_template_claim',
  // A customer's file kept on arrival (mig 20261110140000): the webhooks' and the hourly sweep's service role alone.
  'crm_media_to_keep', 'crm_keep_in_media',
  // The Product List (mig 20261014100000): a bill and a scheme never open to its key — the costing gaps ask
  // Product List · View, the cost setting Product List · Edit, both running as their owner.
  'revenue_costing_gaps', 'catalogue_save_cost_setting',
  // Recost a month from the Product List (mig 20261021240000): Revenue · Edit and the Orders page's box — as the
  // caller, every line's costing asked the permission helpers again (Fair · October, 1,282 lines: 56 s).
  'recost_sales_order_lines',
  // Payments › Payment request (mig 20261029160000): a member claim's invoice for the treasury once HR approved it for
  // payment (has_perm('treasury')), and Return to HR (Treasury · Void or Approve, the page's box).
  'finance_member_claim_invoice', 'finance_return_member_claim',
  // Staff payment requests (mig 20261029180000): one's own sent, saved, withdrawn and read by Claims · Create / View at
  // Own; a file's path to its requester or the treasury; Finance's list, Reject and Create PV (each split's Bill back?
  // answered with it) by Treasury (the page's box asked too).
  'payment_request_context', 'my_payment_requests', 'payment_request_save', 'payment_request_cancel', 'payment_request_file',
  'payment_requests_for_finance', 'payment_request_reject', 'payment_requests_for_pv', 'payment_requests_attach_pv', 'payment_request_headcount', 'voucher_payees', 'voucher_payee_set', 'voucher_payee_copy',
  'invoice_attachments_of', 'invoice_attachment_add', 'invoice_attachment_remove',
  // A department's approval first (mig 20261029200000): its requests read by Claims · View at Dept, the number waiting,
  // Approve and Reject by Claims · Approve at Dept (the page's box asked too); the By management approve ticks set by
  // whoever manages permissions.
  'payment_requests_for_approval', 'payment_requests_waiting_count', 'payment_request_approve', 'payment_request_send_back',
  'permission_template_flags_set', 'permission_user_flags_set',
  'close_approvals_for_voided_voucher', 'create_loan_with_approval', 'create_payroll_disbursement_vouchers', 'save_director_salary_results',
  'bank_gl_codes', 'bridge_mirror_slices', 'bridge_ref_flags', 'build_hr_cost_submission_payload', 'bump_bank_balance',
  'bump_bank_for_paid_credit', 'calculate_dept_np', 'cancel_loan_and_approval',
  'change_account_type', 'claim_create_payment_voucher', 'claim_payment_queue', 'comm_effective_direct_line_limits',
  'comm_home_sub_department', 'comm_staff_can_recruit', 'create_manual_journal_voucher',
  'create_payroll_statutory_selection', 'current_actions', 'current_permissions', 'current_sensitive_fields', 'current_tabs',
  'delete_manual_journal_voucher', 'delete_voucher_attachment', 'department_modes', 'department_set_cost_model',
  'dept_invoice_settlements', 'dept_request_pv_rejected', 'director_payroll_complete', 'director_payroll_uncomplete',
  // HOUZS Venture's director share (migs 20261013170000 / 233000): Director Salary · View / Edit.
  'director_hv_share_of', 'director_hv_share_save',
  'director_private_fields', 'erp_feed_month_closed', 'erp_feed_secret', 'erp_link_drop_secret', 'erp_link_put_secret',
  'execute_fund_source_cancel', 'execute_loan_cancel', 'generate_invoices_from_request', 'generate_monthly_invoices',
  'get_dept_opex_rows', 'get_director_ctc_by_company', 'get_hr_cost_submissions_list',
  'get_hr_cost_summary', 'get_payroll_accrual_totals', 'get_payroll_accrual_totals_for', 'get_payroll_breakdown_by_pool',
  'get_payroll_funding_paid', 'get_staff_billing_allocation', 'get_staff_own_share_allocation', 'get_submitted_hr_summary',
  // Payroll cost moved to another department (mig 20261103200000): the moves' lines, and what each receiver bills on —
  // Billing or HR Costing · View, as the billing allocation.
  'get_staff_dept_moves_allocation', 'get_payroll_moves_summary', 'payroll_other_cost_by_segment',
  'hr_dashboard_summary', 'log_data_access', 'lookup_pcb', 'mark_journal_entry_reversed', 'member_admin_brand_weeks',
  'member_admin_claim_settings', 'member_admin_save_claim_settings',
  // People › Member services › Food claim (mig 20261013150000): member_is_manager, and the save member.manage too.
  'member_admin_food_claim', 'member_admin_save_food_claim',
  // Transport claim's ⋯ — who may claim it (mig 20261020220000).
  'member_admin_transport_claim', 'member_admin_save_transport_claim',
  'member_capacity_of', 'member_process_all_queues',
  'member_sub_department_requests',
  // Sales Groups › Waiting list's flow (mig 20261010140000): each asks member_is_manager (the form also lets in member_requests).
  'member_waiting_form', 'member_save_waiting_form', 'member_fail_waiting', 'member_waiting_transfer',
  // …and the Replacement list's form (mig 20261011130000), the same gates.
  'member_replacement_form', 'member_save_replacement_form',
  // The waiting list's "+" (mig 20261011230000): member.manage and member_is_manager, both.
  'member_waiting_add', 'member_waiting_add_form',
  // …and an applicant's signed form uploaded in their drawer (mig 20261020130000): the same two.
  'member_waiting_attach_form',
  // …and the drawer's Edit (mig 20261020210000): the same two.
  'member_waiting_edit',
  // Member services' readers (mig 20261010160000): member_requests_manage / member_memos_manage.
  'member_admin_request_facts', 'member_memo_reads',
  // People › Documentation (mig 20261011070000): each asks has_any_action for its Documentation cell; the
  // member's two ask member_staff_id().
  'hr_documentation', 'hr_documentation_file', 'hr_documentation_log', 'hr_document_add', 'hr_document_delete',
  'hr_letter_type_add', 'hr_letter_type_set_compulsory', 'hr_letter_type_delete', 'hr_letter_file',
  'hr_publish_type_add', 'hr_publish_type_delete', 'hr_publish', 'member_documents', 'member_document_open',
  // The letter types People's forms offer beside the employment status (mig 20261025052000): Documentation · Create.
  'hr_letter_type_choices',
  // Withdraw letter and files that really go (mig 20261011170000): each asks Documentation · Edit.
  'hr_letter_withdraw', 'hr_documentation_leftovers', 'hr_documentation_files_removed',
  // Withdraw a published memo (mig 20261011200000): Documentation · Edit.
  'hr_memo_withdraw',
  // The Data center as a Drive (mig 20261012220000): its read and a file's path ask Documentation · View, a folder or
  // a file made Create, renamed or deleted Edit.
  'hr_drive', 'hr_drive_file', 'hr_drive_log', 'hr_drive_folder_add', 'hr_drive_folder_rename', 'hr_drive_folder_delete',
  'hr_drive_file_add', 'hr_drive_file_delete',
  // …its Bin and Move to… (mig 20261013183000): Restore, Delete forever, Empty bin and a folder's move ask Edit; the
  // hourly sweep's purge and its "File deleted" are the service role's (api/member-queue).
  'hr_drive_bin_restore', 'hr_drive_bin_delete', 'hr_drive_bin_empty', 'hr_drive_folder_move', 'hr_drive_bin_purge',
  'hr_drive_bin_files_gone',
  // A person's own, View only me, Move / Copy (mig 20261014190000): a file's move, the copy's plan and its record, the two
  // settings and a letter's share ask Documentation (Create / Edit; the plan View and Create); one's own documents answer
  // for the caller's People record only; somebody else's (the Revenue app's View as) asks Documentation · View.
  'hr_drive_file_move', 'hr_drive_copy_plan', 'hr_drive_file_copy', 'hr_drive_folder_copy', 'hr_drive_private', 'hr_drive_member_view',
  'hr_letter_member_view', 'my_documents', 'my_document_open', 'my_documents_of',
  // …and the hourly sweep's day-old objects nobody recorded (mig 20261014230000): the service role's alone.
  'hr_drive_orphans',
  // The Revenue app's View as (mig 20261011110000): has_any_action(documentation.view).
  'member_documents_of',
  // A replacement runs itself on its date (mig 20261010170000): HR's two ask member_is_manager; the
  // hourly sweep is the service role's (api/member-queue).
  'member_schedule_replacement', 'member_unschedule_replacement', 'member_run_due_replacements',
  // The CRM's due notices (mig 20261014240000): the hourly sweep's, the service role's alone.
  'notify_crm_due',
  // The Revenue app's Waiting list & replacements (mig 20261010190000): member_requests, or member_is_manager for View as.
  'member_waiting_queue',
  // The Principal's own Revenue app, viewing nobody (mig 20261026014700): the whole sub-department's boards, booths,
  // Insight and bills — each asks member_principal_department (an active Principal account) first.
  'member_principal_department_arena', 'member_principal_department_insight', 'member_principal_department_order_book',
  // The Arena's booths (mig 20270103040000): one's own asks member_arena_scheme and member_staff_id; a person's or the whole
  // sub-department's, member_principal_context and member_principal_department_scheme — before the kept copy is looked at.
  'member_arena_booths',
  // My income beside the commission engine, the kept months with it (mig 20270103200000), and a month the engine made, to keep
  // (20270103080000): the service role's alone, asked once member_income_context has said whose month the caller may read.
  'member_income_facts', 'commission_month_keep',
  // Insight › My team › a person (mig 20261103231500): somebody the member's My team lists — each asks
  // member_insight_scheme (member_insight, a seat or a directorship there) and then member_team_has.
  'member_team_order_book', 'member_team_kpi_summary',
  // People › Permissions by view and tab (migs 20261011010000, 20261011020000): each asks has_perm('permissions_manage').
  'permission_template_tabs_save', 'permission_user_tabs_set', 'permission_template_delete', 'permission_title_move',
  // "+ New template"'s window (mig 20261011233200): has_any_action(accounts.manage), then the two above ask permissions_manage.
  'permission_template_new',
  // Hiring (migs 20261011080000, 20261011080100, 20261011160000, 20261011210000): each asks its Hiring cell itself (view / create / edit / approve).
  'hiring_board', 'hiring_file_path', 'hiring_resume_downloaded', 'hiring_submit', 'hiring_acknowledge', 'hiring_request_info',
  'hiring_decline', 'hiring_set_owner', 'hiring_set_assist', 'hiring_fill', 'hiring_cancel', 'hiring_reopen', 'hiring_candidate_add',
  'hiring_candidate_edit', 'hiring_candidate_stage', 'hiring_save_form_fields', 'hiring_save_candidate_fields', 'hiring_source_add',
  'hiring_source_set_active', 'hiring_source_remove', 'hiring_talent_save', 'hiring_talent_invite', 'hiring_talent_update',
  'hiring_talent_remove', 'hiring_files_add', 'hiring_file_replace', 'hiring_file_remove', 'hiring_file_type_add', 'hiring_file_downloaded',
  'hiring_orphan_files', 'hiring_file_type_rename', 'hiring_file_type_set_active',
  // The Talent Bank as a Drive (mig 20261013030000): its read asks Hiring · View, a folder, a talent or a file added
  // Create, renamed, deleted or moved Edit.
  'hiring_bank', 'hiring_bank_folder_add', 'hiring_bank_folder_rename', 'hiring_bank_folder_delete', 'hiring_bank_move',
  'hiring_bank_add_talent', 'hiring_bank_file_add', 'hiring_bank_file_delete', 'hiring_bank_folder_move', 'hiring_bank_move_all',
  // …its Bin (mig 20261013061500): Restore, Delete forever and Empty bin ask Edit.
  'hiring_bank_bin_restore', 'hiring_bank_bin_delete', 'hiring_bank_bin_empty',
  // …and why somebody is kept there (mig 20261024233700): changed on their page, asking Edit.
  'hiring_talent_set_reason',
  // …the reasons themselves, HR's list (mig 20261025021500): added from a picker or Form settings, renamed and
  // turned off there — all Edit.
  'hiring_bank_reason_add', 'hiring_bank_reason_rename', 'hiring_bank_reason_set_active',
  // …and Admin › Guest Link's department rename, which takes the bank's people along (guest_link.edit).
  'guest_link_rename_department',
  // The hourly sweep's (api/member-queue, the service role — mig 20261011210000): Hiring's day-old leftovers, and
  // (mig 20261013061500) what has waited 30 days in the Talent Bank's Bin.
  'hiring_leftovers', 'hiring_bank_bin_purge',
  // View as a person (mig 20261011050000): each asks has_perm(view_switch).
  'view_as_person', 'view_as_people',
  // Admin › Meeting Rooms (mig 20261011090000): each asks has_any_action(rooms.*), a member's revenue_app.view:own.
  'meeting_rooms_range', 'meeting_rooms_booking', 'meeting_rooms_rooms', 'meeting_rooms_people', 'meeting_rooms_book',
  'meeting_rooms_cancel', 'meeting_rooms_save_room', 'meeting_rooms_delete_room',
  // HR › Attendance (mig 20261015030200): each asks has_any_action(attendance.*); a person's own request / punch asks their own staff record.
  'att_config', 'att_month', 'att_requests_list', 'att_ledger', 'att_save_setting', 'att_delete_setting', 'att_set_days', 'att_clear_days',
  'att_set_day_override', 'att_invalidate_punch', 'att_create_request', 'att_decide', 'att_ledger_add', 'att_decide_day', 'att_close_month',
  'att_reopen_month', 'att_register',
  // …the user's answers (mig 20261015200000): a file named for its short link asks View, Remind all Edit.
  'att_file', 'att_remind',
  // Lead View (mig 20261016300200): each asks has_any_action(leads.*).
  'lead_config', 'lead_inbox', 'lead_inbox_ads', 'lead_inbox_more', 'lead_inbox_totals', 'lead_sync_unread', 'lead_sync_check', 'lead_sync_chat', 'lead_thread', 'lead_list', 'lead_reply', 'lead_simulate', 'lead_save_card',
  'lead_handoff', 'lead_set_outcome', 'lead_leads', 'lead_set_stage', 'lead_info', 'lead_save_info', 'lead_business_hours', 'lead_save_hours', 'lead_save_template', 'lead_reply_rules', 'lead_save_reply_rules', 'lead_follow_up_settings', 'lead_save_follow_up', 'lead_follow_up_due', 'lead_follow_up_start', 'lead_follow_up_done', 'lead_library', 'lead_save_library_item', 'lead_remove_library_item', 'lead_ai_more', 'lead_ai_catalogue', 'lead_ai_open', 'lead_ai_keep', 'lead_photos', 'lead_photos_seen', 'lead_voice', 'lead_save_voice', 'lead_voice_correct', 'lead_voice_next', 'lead_voice_done', 'lead_ad_products', 'lead_set_ad_products', 'lead_exam', 'lead_exam_question', 'lead_exam_run', 'lead_ai_earlier', 'lead_ai_memory_used', 'lead_ai_corrections', 'lead_save_ai', 'lead_ai_draft_kept', 'lead_pages', 'lead_connect_page', 'lead_set_page', 'lead_disconnect_page', 'lead_leave', 'lead_save_leave', 'lead_ai_dismissed', 'lead_ai_dismiss', 'lead_mark_lost', 'lead_reopen', 'lead_save_brand', 'lead_save_sales', 'lead_remove_sales',
  // …its Calendar (mig 20270106100000): the readers ask View, the three of a booking Edit, a showroom's hours Manage.
  'lead_booking_places', 'lead_calendar', 'lead_book', 'lead_booking_change', 'lead_booking_say', 'lead_save_calendar',
  'lead_calendar_todo', 'lead_reminded', 'lead_reminder_settings', 'lead_save_reminders', 'lead_reminder_calls', 'lead_reminder_start', 'lead_reminder_wrote', 'lead_reminder_done',
  'lead_flows', 'lead_save_flow', 'lead_remove_flow', 'lead_auto_categories', 'lead_save_auto_category', 'lead_remove_auto_category',
  'lead_personas', 'lead_save_persona', 'lead_ai_context',
  'lead_ai_try_context', 'lead_ai_log_draft', 'lead_ai_draft_outcome', 'lead_campaigns', 'lead_campaign_audience', 'lead_consent', 'lead_insight_more',
  'lead_save_campaign', 'lead_send_campaign', 'lead_remove_campaign', 'lead_set_opt_in',
  'lead_ads', 'lead_name_ad', 'lead_save_meta_ads', 'lead_test_ad',
  // Messenger connected (mig 20261026110000): a reply's target and what Meta said ask leads.create; the ingest and the
  // outbox are the webhook's service role alone — EXECUTE for nobody else.
  'lead_whatsapp_lines', 'lead_ingest_whatsapp', 'lead_ingest_whatsapp_status', 'lead_ingest_whatsapp_reactions', 'lead_connect_whatsapp', 'lead_whatsapp_account',
  'lead_reply_target', 'lead_comment_to_chat', 'lead_sync_comments', 'lead_reply_sent', 'lead_ingest_messenger', 'lead_ingest_instagram', 'lead_ingest_page_replies', 'lead_handoff_group', 'lead_reply_media', 'lead_agents', 'lead_assign', 'lead_mark_seen', 'lead_reply_to', 'lead_react', 'lead_labels', 'lead_save_labels', 'lead_set_labels', 'lead_ingest_receipts', 'lead_outbox', 'lead_outbox_done', 'lead_history_wanted', 'lead_ingest_history', 'lead_mark_unread', 'lead_my_unread_marks', 'lead_media_to_keep', 'lead_media_kept', 'lead_ingest_ad_return', 'lead_ai_claim', 'lead_ai_answered', 'lead_ai_stop', 'lead_start_over', 'lead_give_to_ai', 'lead_block', 'lead_save_agent_brands', 'lead_agent_brands', 'lead_rule_of', 'lead_ad_posts', 'lead_outlets', 'lead_save_outlets', 'lead_set_ad_outlet', 'lead_set_contact_outlet', 'lead_visits', 'lead_overview', 'lead_save_visit', 'lead_delete_visit', 'lead_set_ad_account_outlet', 'lead_set_ad_account_hidden', 'lead_save_ad_spend', 'lead_team', 'lead_staff_directory', 'lead_team_save', 'lead_team_remove',
  // Me (mig 20261017100000): each answers for the caller's own People record only — one's month, today, line, team,
  // record and paid payslips — and writes only one's own (the punch notice read, one's photo); one's punch and an MC
  // filed on one's own request ask their own staff record (mig 20261015200000).
  'att_me', 'att_me_today', 'att_my_team', 'att_my_org', 'my_record', 'my_payslips', 'att_punch_notice_ack', 'my_photo_set',
  'att_punch', 'att_request_attach',
  // Admin › Guest Link (mig 20261011091000): each asks has_any_action(guest_link.* / rooms.view); the guest page's
  // five (page, day, book, cancel, hire) are anon's by name and check the link's code instead.
  'guest_link_admin', 'guest_link_set', 'guest_link_new_code', 'guest_link_room', 'guest_link_save_subsidiary',
  'guest_link_remove_subsidiary', 'guest_link_legend', 'guest_link_page', 'guest_link_day', 'guest_link_book', 'guest_link_cancel', 'guest_link_hire',
  // The partner booking link's page (mig 20261029190000), anon's by name, each asking the link's code.
  'crm_partner_page', 'crm_partner_day', 'crm_partner_book', 'crm_partner_get', 'crm_partner_cancel', 'crm_partner_list',
  // The showrooms' visit log (mig 20261231090000): the public page's six are anon's by name, each asking the link's code and, but
  // for the first two, a salesperson's sign-in by PIN; its set-up asks Marketing · Manage.
  'showroom_log_page', 'showroom_log_sign_in', 'showroom_log_home', 'showroom_log_team', 'showroom_log_ads', 'showroom_log_save',
  // …and why said aloud (mig 20270102180000): a recording of a visit, by the same code and sign-in; the switch is Marketing · Manage's.
  'showroom_log_voice_ask', 'showroom_log_voice_kept', 'showroom_voice_awaited', 'showroom_log_voice_set',
  // …its Calendar (mig 20270107100000): four of the link's own, asking the same; the switch Marketing · Manage.
  'showroom_log_calendar', 'showroom_log_came', 'showroom_log_booking_say', 'showroom_log_book', 'showroom_log_calendar_set',
  'showroom_log_admin', 'showroom_log_link_name', 'showroom_log_shop_set', 'showroom_log_staff_save', 'showroom_log_product_save',
  'showroom_log_customers', 'showroom_log_shop_add', 'showroom_log_shop_name', 'showroom_log_shop_drop', 'showroom_log_field_save', 'showroom_log_fields_order', 'showroom_log_field_drop',
  'showroom_log_sections_save', 'showroom_log_staff_drop', 'showroom_log_product_drop', 'showroom_log_good_set', 'showroom_log_shop_connect',
  // The hourly sweep's leave notices (mig 20261029220000), service role.
  'crm_notify_leave_starts',
  // Notifications and phone push (mig 20261011180000): each asks a sign-in and answers only the caller’s own; the outbox asks the server’s secret.
  'notifications_mine', 'notifications_read', 'notification_topics_sync', 'push_subscribe', 'push_unsubscribe', 'push_outbox_take', 'push_outbox_done',
  // Change password (mig 20261012000000): whether the caller's own login is one a People record names — nothing else.
  'my_login_is_personal',
  // Request to change email (mig 20261016190000): one's own request and latest (their People record), Withdraw
  // through the module's own (their own while it waits); HR's last step on a login's email asks Attendance · Approve.
  'request_my_email_change', 'my_email_change', 'att_cancel_request', 'att_login_email_change',
  // HR edits a login's email on the person's page (mig 20261022150000): People · Edit on that page, a full-access title
  // only by whoever manages permissions — asked before the login moves, and again when the record takes it.
  'person_login_email_move', 'person_login_email_set',
  // Employment status (mig 20261024214500): HR view's bell reads who is on probation, and Acknowledge writes the
  // reminder's acknowledgement — both People · Edit with the HR scope; Acknowledge on the person page's box too.
  'probation_reviews', 'probation_acknowledge',
  // …a contract's the same way (mig 20261025046500): who is on a contract, and its reminder's acknowledgement.
  'contract_reviews', 'contract_acknowledge',
  // …and the phone (mig 20261024223000; a contract's too, 30 and 15 days before, since 20261025046500): the hourly
  // sweep's notices of a probation or a contract ending, the service role's alone.
  'notify_term_ends',
  // IT support (mig 20261021020100): a request sent and one's own read by any active sign-in; everybody's and a note's
  // status by IT requests · View / Edit (a sender replies on their own); a file's path to its sender or View; the desk's topic.
  'it_request_submit', 'my_it_requests', 'it_requests_desk', 'it_request_note', 'it_request_file', 'it_desk_listen',
  // An exact request, including older than either list (mig 20261021030000): active sender or IT requests · View.
  'it_request_get',
  // The Revenue app's Free test and Library (mig 20261117010000): reading asks an IR membership and the Profile box, or
  // Free test & Library · View; writing asks Free test & Library · Create / Edit; a member's hand-in and open their own.
  'rev_tests_mine', 'rev_test_take', 'rev_test_submit', 'rev_tests_admin', 'rev_test_admin', 'rev_test_save', 'rev_test_publish',
  'rev_test_delete', 'rev_test_results', 'rev_library', 'rev_library_open', 'rev_lib_category_save', 'rev_lib_category_delete',
  'rev_lib_item_add', 'rev_lib_item_edit', 'rev_lib_item_delete',
  // …an attempt (its taker or a writer), what waits for marking (View) and marking it (Edit) — 2026-11-17.
  'rev_test_attempt', 'rev_tests_to_mark', 'rev_test_mark',
  // Marketing's view (mig 20261023214100): its board, sidebar and search by Marketing · View; one's own notices.
  'mkt_board', 'mkt_shell', 'mkt_search', 'mkt_notices',
  // My Space (mig 20261227020000): what the board does not say of one's own work by Marketing · View — somebody else's by
  // Manage; a nudge (mkt_nudge too) by whoever waits, Marketing · Edit, or Manage — the database deciding whose.
  'mkt_space_work', 'mkt_subtask_nudge',
  // Marketing's tasks (mig 20261023234000): started by Marketing · Create; a stage accepted, started (mig
  // 20261227010000), worked, handed on by Marketing · Edit as its owner; decided by Marketing · Approve as its approver
  // now; Nudge by whoever waits or Manage; a series paused or ended by Manage; one project read by View.
  'mkt_task_create', 'mkt_stage_accept', 'mkt_stage_start', 'mkt_stage_step', 'mkt_press_for', 'mkt_stage_save', 'mkt_stage_submit', 'mkt_stage_decide', 'mkt_nudge',
  'mkt_series_set', 'mkt_project',
  // New Task is one window (mig 20261227030000): what it reads, and the task it makes (mkt_task_create, due on the day
  // picked) — Marketing · Create. Builder › Workflow: a workflow kept and published in one step, its changes taken back —
  // Marketing · Manage.
  'mkt_new_task', 'mkt_task_make', 'mkt_flow_save', 'mkt_flow_undo', 'mkt_flow_copy',
  // New Project kept as a draft while it is typed (mig 20261025211000): the login's own drafts listed, opened, saved on
  // their count and dropped — all Marketing · Create, each the caller's own rows alone.
  'mkt_new_drafts', 'mkt_new_draft', 'mkt_new_draft_save', 'mkt_new_draft_drop',
  // A task written with meeting minutes (mig 20261025221000): the templates published, read by Marketing · Create;
  // mkt_task_create made again with them; a task's minutes written by its owner too, completed by the last signature.
  'mkt_minutes_picker',
  // A task from a workflow template (mig 20261224100000): the templates published, and mkt_task_create naming the
  // version — both Marketing · Create.
  'mkt_workflow_picker', 'mkt_task_from_template',
  // Subtasks (mig 20261025101000): split off the stage now and taken back by its owner, delivered by their assignee
  // (files sent under subtask/ first), reviewed by the stage's owner — all Marketing · Edit, the database deciding whose.
  // Since mig 20261227010000: accepted, started and filled in by its assignee; passed on or moved by the stage's owner,
  // or a manager.
  'mkt_subtask_add', 'mkt_subtask_deliver', 'mkt_subtask_review', 'mkt_subtask_remove', 'mkt_subtask_take', 'mkt_subtask_save',
  'mkt_subtask_change',
  // Marketing's Workflow Builder (mig 20261023235500): the templates read, saved, published and cloned — all by
  // Marketing · Manage.
  'mkt_workflows', 'mkt_workflow_save', 'mkt_workflow_publish', 'mkt_workflow_clone',
  // The Workflow Builder 2a (mig 20261113200000): a template renamed from the picker; categories made (with a Standard
  // template), renamed, given an icon and deleted (never one with a published template); a group added — Marketing · Manage.
  'mkt_workflow_rename', 'mkt_wf_category_add', 'mkt_wf_category_rename', 'mkt_wf_category_icon', 'mkt_wf_category_delete',
  'mkt_group_add',
  // Builder › Minutes (migs 20261023235800, 20261227060000): the minutes templates read, saved — and with that published —,
  // copied and put back — all by Marketing · Manage.
  'mkt_minutes_templates', 'mkt_minutes_form_save', 'mkt_minutes_form_copy', 'mkt_minutes_discard',
  // Minutes that stand on their own (migs 20261227060000, 20261227220000): one whole, and what was changed on it since it was done, read by
  // Marketing · View, which also signs for oneself; made by Create, written, finished, linked by Create or Edit; an action item made a task
  // by Create; deleted and put back by whoever made them or Marketing · Manage.
  'mkt_minutes_whole', 'mkt_minutes_changed', 'mkt_minutes_write', 'mkt_minutes_finish', 'mkt_minutes_sign_own', 'mkt_minutes_link', 'mkt_minutes_task', 'mkt_minutes_remove', 'mkt_minutes_restore',
  // Marketing's products (mig 20261023235900) — and their prices — read by Marketing · Manage; what is written of them is Builder ›
  // Product's, below.
  'mkt_products',
  // The price list and the quotations (mig 20261113100000): sent, accepted, their tasks assigned — all Marketing · Manage; the
  // bell's quotation states.
  'mkt_quote_book', 'mkt_item_save', 'mkt_item_delete', 'mkt_catalogue_rename', 'mkt_quote_save', 'mkt_quote_send', 'mkt_quote_accept',
  'mkt_quote_assign', 'mkt_quote_duplicate', 'mkt_quote_states',
  // A draft quotation deleted (mig 20261114010000) — Marketing · Manage.
  'mkt_quote_delete',
  // A project or a task soft-deleted from Projects and put back by Undo (mig 20261117120000) — Marketing · Manage.
  'mkt_project_delete', 'mkt_project_restore',
  // The Product Builder v2 (mig 20261116200000): an item internal, the Product List's settings, a quotation archived —
  // Marketing · Manage.
  'mkt_item_internal', 'mkt_list_prefs_save', 'mkt_quote_archive',
  'mkt_item_column_save', 'mkt_item_column_delete', 'mkt_item_columns_order',
  // Marketing's product projects (mig 20261024002000): the products on sale and a project started by Marketing · Manage;
  // its page read by View; its intake minutes written and sent, started before approval, resent by Manage; signed by an
  // attendee (Edit).
  'mkt_product_picker', 'mkt_product_start', 'mkt_product_project', 'mkt_minutes_fill', 'mkt_minutes_sign', 'mkt_minutes_send',
  'mkt_project_override', 'mkt_project_resend',
  // A product project's deliverables (mig 20261025032000): the work started — its deliverables made — and each one's
  // Assignment Plan saved, both by Marketing · Manage.
  'mkt_product_begin', 'mkt_deliverable_plan',
  // The PIC's link (mig 20261024003000): anon's by name, as the guest link's — each checks the project's link code
  // instead (a product project's, sent; an answer only while it waits for the PIC).
  'mkt_pic_page', 'mkt_pic_answer',
  // …and a deliverable's stage the PIC decides on the same link (mig 20261025033000): the code is the deliverable's product
  // project's, the stage waits for the PIC, at the version they read.
  'mkt_pic_stage_answer',
  // …and a file of that work (mig 20261025113000): anon's by name, the code deciding — the stage now's own Files or a File
  // field the PIC sees; the bucket asks the code again (mkt_pic_may_read) before R2 signs a link.
  'mkt_pic_file',
  // …and the PIC's own calendar (mig 20261025161000): anon's by name, the subsidiary's calendar code deciding — open only
  // while its PIC is the one it was made for, reading only what was sent to that PIC.
  'mkt_pic_calendar',
  // Marketing's own clients (mig 20261024004000): added by Marketing · Manage, its code made by the database; a client's
  // name (its own clients only), PIC and second PIC edited by Manage (mig 20261025034000); a PIC's calendar link made or
  // made anew by Manage (mig 20261025161000).
  'mkt_sub_add', 'mkt_sub_edit', 'mkt_sub_cal_link',
  // A subsidiary's page (mig 20261024005000): its projects' newest trail lines, by Marketing · View.
  'mkt_sub_feed',
  // A subsidiary's own key dates (mig 20261025235500): read by Marketing · View, added, changed and deleted by Marketing ·
  // Edit — everybody in Marketing (the user, 2026-10-25).
  'mkt_key_dates', 'mkt_key_date_save', 'mkt_key_date_delete',
  // A project's Ads report (mig 20261025235800): read by Marketing · View; the CRM's ads to pick and what the CRM counts
  // for them (counts only) by Marketing · Edit; set up, changed and published by Marketing · Edit.
  'mkt_ads_page', 'mkt_ads_choices', 'mkt_ads_crm', 'mkt_ads_save', 'mkt_ads_publish',
  // A project's formal log (mig 20261024006000): every line of its trail, by Marketing · View; a record of it corrected
  // by a record of its own, Marketing · Manage (mig 20261025171000).
  'mkt_project_log', 'mkt_log_correct',
  // Marketing's Library (mig 20261227090000): read by View; folders made, files filed, read by an AI, named, moved, deleted
  // and put back, a company's page changed by Edit; a client added or taken off, a file gone for good by Manage.
  'mkt_lib_tree', 'mkt_lib_list', 'mkt_lib_folder_new', 'mkt_lib_folders_make', 'mkt_lib_usual', 'mkt_lib_unmake', 'mkt_lib_files_new', 'mkt_lib_ai_read', 'mkt_lib_edit', 'mkt_lib_put_in',
  'mkt_lib_gone', 'mkt_lib_back', 'mkt_sub_brand', 'mkt_sub_offer', 'mkt_sub_drop', 'mkt_lib_delete',
  // A template or a product never published, deleted by Marketing · Manage (mig 20261025004100 — the user's answer 8).
  'mkt_workflow_delete', 'mkt_minutes_delete', 'mkt_product_delete',
  // A Library file's or folder's guest link (mig 20261024007300): made, changed and stopped by Edit; the page /l/<code>
  // and its files read as the stranger — anon's by name, as the PIC's, each checking the link's code.
  'mkt_lib_share', 'mkt_lib_share_stop', 'mkt_lib_shared', 'mkt_lib_shared_file',
  // A Library file on a task (mig 20261024007400): a task's files read by View; attached and taken off by Edit.
  'mkt_task_library', 'mkt_task_attach', 'mkt_task_detach',
  // Replace Person (mig 20261025036000): who stands where, one person's places and the swap — all Marketing · Manage.
  'mkt_replace_people', 'mkt_replace_places', 'mkt_replace_person',
  // The Tracking Dashboard (mig 20261227080000): everybody's figures for some days, what is in hand — Marketing · Manage.
  'mkt_tracking',
  // The pet's levels (mig 20261025037000): the trophies are counted from it, read by View (its feeding and workouts went with
  // the old My Space, mig 20261227210500).
  'mkt_pet',
  // The Working Buddies (migs 20261224170000 and 20261227210500): one's own choice, the work they see and whose buddy comes over
  // with what, read by View; the choice and a snack eaten saved on one's own row by Edit.
  'mkt_buddy', 'mkt_buddy_save', 'mkt_buddy_calls',
  // The lobby (mig 20261025038000): the roster's buddies, read by View.
  'mkt_lobby',
  // One's own name as Marketing writes it (mig 20261228041000): the caller's own and nobody else's.
  'mkt_me_called',
  // The buddies' Home (mig 20261227130000): everybody's homes read by View; one's own room saved piece by piece, a 3D model of
  // one's own kept and deleted, a sticker, a photo or a snack given said in the team chat, a colleague's home liked — by Edit.
  'mkt_homes', 'mkt_home_save', 'mkt_home_model_add', 'mkt_home_model_drop', 'mkt_home_say', 'mkt_home_like',
  // The chat (mig 20261025039000): one's chats and a thread read by View (a direct message only by its two people); a
  // message sent and a thread marked read by Edit — the roster's, with a login.
  'mkt_chat_list', 'mkt_chat_thread', 'mkt_chat_send', 'mkt_chat_read', 'mkt_find',
  // Chat review (mig 20261025039500): a direct message opened on a complaint, its older messages, the records — a
  // full-access title's own login only (the database asks the login, never the shared Principal one), behind Marketing · View.
  'mkt_chat_review_open', 'mkt_chat_review_more', 'mkt_chat_review_log',
  // Billing (migs 20261025121000, 20261227100000), all Marketing · Manage: what each company buys, by month, read whole; a product put
  // on a bill, a line changed, stopped, removed, put back; a task tied to a line, what its page knows of it and what a line picks from; a month's lines submitted and taken back;
  // a product project's amount changed, a recurring one stopped; an outside client's billing details read for its page.
  'mkt_bill_book', 'mkt_sold_add', 'mkt_sold_save', 'mkt_sold_cut', 'mkt_sold_cancel', 'mkt_sold_again', 'mkt_sold_restore', 'mkt_sold_task', 'mkt_task_bill', 'mkt_sold_tasks', 'mkt_bill_confirm', 'mkt_bills_withdraw',
  'mkt_project_bill_set', 'mkt_product_stop', 'mkt_client_bill',
  // Builder › Product (mig 20261227100000), Marketing · Manage: a product kept as it is typed, saved, copied, its changes taken back.
  'mkt_pack_save', 'mkt_pack_copy', 'mkt_pack_undo',
  // Finance imports them (mig 20261026023000): the month's submitted lines read by Billing · View or Create, imported onto
  // drafts by Billing · Create (the invoice page's box).
  'mkt_bill_import_preview', 'mkt_bill_import',
  // A recurring product's months (mig 20261025131000): its run day moved by Marketing · Manage; the months due made by the
  // hourly sweep (the service role) as by every Marketing write; paused and resumed by Marketing · Manage (mig 20261025181000).
  'mkt_product_run_day', 'mkt_product_runs_due', 'mkt_product_pause',
  // An Ads report's period due (mig 20261026002000): told by the hourly sweep — the service role's alone.
  'mkt_ads_due',
  // The Workflow Builder 2a's running task (mig 20261113210000): ⇄ a stage reassigned by whoever has it or Marketing · Manage; an option added
  // by its doer; a late stage told by the hourly sweep — the service role's alone.
  // ⇄ an approver changed (mig 20261220140000) by Marketing · Manage.
  'mkt_stage_reassign', 'mkt_approver_reassign', 'mkt_stage_option_add', 'mkt_overdue_sweep',
  // A stage's due day dragged on the Calendar, and that taken back (mig 20261224180000): Marketing · Manage or the task's owner.
  'mkt_stage_move', 'mkt_stage_move_undo',
  // A choice's shared option lists (mig 20261025191000): read by Marketing · View, an option added by Marketing · Edit,
  // taken off by Marketing · Manage.
  'mkt_option_lists', 'mkt_option_add', 'mkt_option_remove',
  // Every meeting minutes in one list (mig 20261220120000): read by Marketing · View.
  'mkt_minutes_list',
  // Finished tasks and the Ideation Bank (mig 20261220180000): read by Marketing · View; an idea written, changed and
  // deleted by whoever wrote it or Marketing · Manage; who is told once a task is done, by its owner or Marketing · Manage.
  'mkt_done_tasks', 'mkt_ideas_list', 'mkt_idea_save', 'mkt_idea_delete', 'mkt_task_notify', 'mkt_task_in_charge',
  'mkt_contents_list', 'mkt_content_save', 'mkt_content_delete', 'mkt_task_contents',
  // Marketing's campaigns (mig 20261227050000): the list, one whole, and what one is made with — Marketing · View; made by
  // Marketing · Create, changed by Edit, linked by either; deleted and put back by whoever made it or Marketing · Manage.
  'mkt_campaign_list', 'mkt_campaign', 'mkt_campaign_kit', 'mkt_campaign_save', 'mkt_campaign_link', 'mkt_campaign_delete', 'mkt_campaign_restore',
  // What else falls on a day of Marketing's Calendar (mig 20261227055000): the dates minutes set, key dates, holidays — read by
  // Marketing · View.
  'mkt_calendar',
  // Marketing's comments (mig 20261227040000): whoever may open a page reads and writes there — Marketing · View; one's own
  // words are taken back by whoever wrote them alone.
  'mkt_talk', 'mkt_talk_counts', 'mkt_talk_say', 'mkt_talk_done', 'mkt_talk_cut', 'mkt_talk_read',
  // @ in a task's words (mig 20261231050000): whom and which file each means, read by Marketing · View; kept, and the person told, by whoever
  // writes there (Marketing · Edit) or Marketing · Manage.
  'mkt_work_mark', 'mkt_work_marks_of',
  // Marketing's products (mig 20261227110000): a company's list and series, one product whole — Marketing · View; a story, a spec,
  // photos and homes written, a product put in a series, one typed here taken off, a series and the names on offer — Edit.
  'mkt_product_list', 'mkt_product', 'mkt_product_save', 'mkt_product_put', 'mkt_product_drop', 'mkt_product_series_save', 'mkt_product_series_drop', 'mkt_product_name', 'mkt_product_warranty',
  // …the photos drivers took of them (mig 20270101210000): read by Marketing · View; put in use, not used, taken down — Edit.
  'mkt_delivery_book', 'mkt_delivery_press', 'mkt_delivery_edit', 'mkt_delivery_leftovers',
  // …the public copies of the photos its published stories show (mig 20261227223000): after a save of one's own — Marketing · Edit —,
  // and every hour (the service role).
  'mkt_product_copies',
  // Performance (migs 20261227120000, 20261227203000): what sells; the outlets' rows without a customer's name or number — each asks
  // Marketing · View and its own pages' boxes itself.
  'mkt_perf_goods', 'mkt_perf_outlets',
  // A task's posts (mig 20261025151000): marked posted, or the mark taken back, by its owner or Marketing · Manage.
  'mkt_post_mark', 'mkt_post_unmark',
  // Share order (mig 20261021150100): a bill's share sheet, a request sent and withdrawn by the salesperson on the bill
  // (the send also asks Profile · Requests · Create); answered by a colleague it names; one's own list (View as: the
  // Principal's member context); Comm Cal's Requests read by Revenue · View / Edit, decided by Revenue · Edit.
  'member_share_order_context', 'member_share_order_send', 'member_share_order_answer', 'member_share_order_cancel',
  'member_share_requests', 'revenue_share_requests', 'revenue_share_request_decide',
  // Not my order (mig 20261114210000): a bill's sheet, a request sent and withdrawn by the salesperson on the bill (the send
  // also asks Profile · Requests · Create); one's own list (View as: the Principal's member context); Comm Cal's Requests
  // read by Revenue · View / Edit, decided by Revenue · Edit on the month page's tab.
  'member_not_mine_context', 'member_not_mine_send', 'member_not_mine_cancel', 'member_not_mine_requests',
  'revenue_not_mine_requests', 'revenue_not_mine_decide',
  // A bill's commission ratio (mig 20261127140500): the sheet read and the write, Commission ratio · View / Edit and the
  // sub-departments the caller reaches on Comm Cal; the salesperson told.
  'member_comm_ratio_context', 'member_comm_ratio_set',
  // Whose sale (mig 20261031030000): Comm Cal's held bills read by Revenue · View / Edit, answered by Revenue · Edit;
  // a bill the ERP gave to somebody else answered the same way (mig 20261031040000).
  'revenue_seller_checks', 'revenue_answer_seller_check', 'revenue_answer_seller_move',
  // One's own memos, in every view (mig 20261012210000): the login's own memos and receipt (a sign-in, their People
  // record); a memo's file to its person or to Documentation · View; Publish › Preview asks Documentation · View.
  'my_memos', 'my_memo_mark', 'memo_attachment', 'hr_memo_preview',
  // A memo acknowledged with a signature (mig 20261021013000): one's own signature on a memo one acknowledged (a
  // sign-in, their own receipt); a Data center letter's, to Documentation · View.
  'my_memo_signature', 'hr_letter_signature',
  // Sub-departments per person (mig 20261016180000): the caller's own reach; a person's, to whoever reads their
  // boxes; their ticks, by whoever manages permissions.
  'my_sub_department_reach', 'person_sub_department_reach', 'permission_user_reach_set',
  // The CRM's brands per person (mig 20261117160000): a person's, to whoever reads their boxes; set by whoever
  // manages permissions.
  'person_crm_brands', 'permission_user_crm_brands_set',
  // Lead View's outlets per person (mig 20261119200000): read and set as a person's CRM brands are.
  'person_lead_outlets', 'permission_user_lead_outlets_set',
  // A person's own Salary / NRIC / Bank (mig 20261016210000): by whoever manages permissions.
  'permission_user_sensitive_set',
  'mint_credit_note_no', 'mint_invoice_no', 'next_staff_code', 'payroll_batch_accrual_sums', 'payroll_batch_commission_split', 'payroll_cancel_topup',
  'payroll_close_month', 'payroll_complete_rows', 'payroll_line_accounts', 'payroll_month_closed', 'payroll_month_status',
  'payroll_open_topup', 'payroll_reopen_month', 'payroll_send_back_batch', 'payroll_submit_batch', 'payroll_uncomplete_rows',
  'permission_history', 'permission_template_create', 'permission_template_save', 'permission_title_set_template',
  'permission_user_cells_set', 'permission_user_clear_legacy', 'post_journal_entry_as_caller', 'provision_full_department',
  'reassign_invoice_gl_account', 'reassign_voucher_gl_account', 'refresh_base_rate', 'reject_dept_payment_request',
  'reject_invoice_request', 'reject_payroll_run', 'rename_account_code', 'reopen_payroll_run', 'request_loan_cancel',
  'return_voucher_to_draft', 'revenue_pay_preview', 'revenue_payroll_adjustments', 'revenue_save_pay_lines',
  // Reverse payment's step after the void (mig 20261022100000): the voucher's fund-source repayments — Treasury · Void.
  'reverse_voucher_fund_source_repayments',
  'reverse_voucher_pool_rows', 'revert_terms_change', 'rnp_invoice_events', 'save_revenue_payroll_row',
  'set_fund_source_min_pay_interest', 'set_fund_source_notes', 'set_fund_source_repayment_start', 'set_loan_funding_source',
  'set_loan_min_pay_interest', 'set_loan_repayment_start', 'staff_private_fields',
  // A repaid deal's unpaid interest waived or owed (mig 20261127090952): on the deal's page — Treasury · Edit.
  'set_fund_source_interest_waived', 'set_loan_interest_waived',
  'team_directory', 'team_org_chart', 'update_manual_journal_voucher', 'void_issued_invoice', 'void_loan_repayment',
  'withdraw_pending_fund_source',
  // A deal's terms change filed for the Principal (mig 20261025110000): filed and withdrawn on the deal's page
  // (Treasury · Edit; withdrawn by whoever filed it or the queue's Approve), decided in Approvals (Approve).
  'approve_terms_change', 'file_terms_change', 'reject_terms_change', 'withdraw_terms_change',
  // A rate said per month or per year once amended (mig 20261113130000): the Principal's own change (Treasury · Approve),
  // or the one who filed a change while it waits (Treasury · Edit).
  'set_deal_rate_basis', 'set_terms_request_rate_basis',
  // A fund contra (mig 20261104230000): filed / withdrawn / undone on Fund OUT or Fund IN, decided in Approvals.
  'approve_fund_contra', 'file_fund_contra', 'reject_fund_contra', 'undo_fund_contra', 'withdraw_fund_contra',
  // A login turned off or on from the person's page (mig 20261105010000): People · Edit or Permissions · Edit.
  'account_set_login',
  // Interest in suspense, one account per deal (mig 20261113140000): a deal's own accounts made as it starts (Treasury /
  // the approval), the month-end run's entries (Treasury · Approve), what it posted and the go-live (Treasury · View).
  'ensure_deal_accounts', 'iis_post', 'iis_posted', 'iis_live_from',
  // Fixed assets (mig 20261124100000): the page's read (Reconciliation · View), the classes and the register
  // (Reconciliation · Edit), posting and undoing depreciation (Reconciliation · Create).
  'fa_read', 'fa_save_class', 'fa_save_asset', 'fa_post', 'fa_undo_from',
  // The Sales & Marketing Report (mig 20261210200000): who reads which branch, the report's data (the CRM's View at
  // All, Marketing · View with Performance's three pages of money — 20261227203000 —, a showroom's ticked outlets, a CRM
  // brand's leaders), a branch kept (CRM · Manage at All).
  'report_scope', 'report_read', 'report_erp_read', 'report_products_read', 'report_save_branch', 'report_sheet_due', 'report_sheet_save',
])

/**
 * An INVOKER function whose reads of some tables are FOR WHOEVER MAY: its
 * caller's gate does not open them, and their part of the answer is what the
 * caller's own other actions show. dashboard_summary's director payouts and
 * staff are the Principal's (Director Salary, HR Costing), never Finance's.
 */
export const INVOKER_PARTIAL: Readonly<Record<string, readonly string[]>> = {
  dashboard_summary: ['director_payouts', 'hr_staff_costs'],
}

/** SECURITY INVOKER trigger functions → the tables they read, as whoever wrote. */
export const TRIGGER_READS: Readonly<Record<string, readonly string[]>> = {
  coa_reject_child_under_posted_account: ['chart_of_accounts', 'journal_lines'],
  guard_commission_release_scope: ['comm_runs'],
  comm_rank_defs_propagate: ['comm_ranks'],
  comm_ranks_follow_rank_def: ['comm_rank_defs'],
  guard_commission_run_scope: ['comm_schemes', 'comm_statement_lines', 'comm_statements', 'sales_import_batches', 'sales_order_lines', 'sales_orders'],
  comm_upsales_after_settled: [],
  comm_upsales_closed_month_guard: ['hr_staff_costs'],
  comm_upsales_guard: ['comm_order_releases', 'comm_runs'],
  comm_venue_events_canonical: ['comm_venues'],
  comm_venue_events_restamp_orders: ['comm_order_releases', 'comm_runs', 'comm_venue_events', 'comm_venues', 'sales_import_batches', 'sales_orders'],
  comm_venues_alias_depth: ['comm_venues'],
  comm_venues_merge_events: ['comm_venue_events'],
  block_repayment_on_inactive_fund_source: ['fund_sources'],
  fund_sources_validate_account_code: ['chart_of_accounts', 'fund_sources'],
  journal_entries_set_segment: ['claims', 'departments', 'dept_payment_requests', 'director_monthly_payroll', 'director_payouts', 'directors', 'hr_monthly_payroll', 'invoices', 'payment_vouchers', 'payroll_voucher_lines'],
  journal_lines_reject_header_post: ['chart_of_accounts', 'journal_lines'],
  recompute_statement_totals: ['monthly_statement_lines', 'monthly_statements'],
  pvs_enforce_sum_matches_voucher: ['payment_voucher_sources', 'payment_vouchers'],
  mark_invoice_paid_on_voucher_insert: ['credit_notes', 'invoices', 'payment_vouchers'],
  mark_invoice_paid_on_voucher_paid: ['credit_notes', 'invoices', 'payment_vouchers'],
  validate_payroll_payment_request_insert: ['director_monthly_payroll', 'director_salary_submissions', 'directors', 'payroll_batch_lines', 'payroll_batches', 'payroll_runs'],
  block_repayment_on_inactive_loan: ['loans'],
  guard_commission_batch_scope: ['comm_order_releases', 'comm_runs', 'comm_sub_departments', 'departments'],
  sales_order_brand_picks_guard: ['comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_orders'],
  sales_order_exclusions_apply: ['sales_orders'],
  sales_order_exclusions_guard: ['comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_orders'],
  sales_order_reassignments_apply: ['comm_agent_aliases', 'sales_orders'],
  sales_order_reassignments_guard: ['comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_orders'],
  guard_commission_order_child: ['comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_orders'],
  sales_order_lines_apply_combos: ['catalogue_combo_prices', 'catalogue_fabric_upgrade_series', 'catalogue_fabric_upgrades', 'catalogue_live_combos', 'catalogue_option_prices', 'erp_fabrics', 'erp_products', 'sales_order_lines', 'sales_orders'],
  sales_order_lines_fill_cost: ['catalogue_fabric_upgrade_series', 'catalogue_fabric_upgrades', 'catalogue_kiv_costs', 'catalogue_option_prices', 'catalogue_skus', 'erp_fabrics', 'erp_products', 'sales_orders'],
  sales_order_shares_guard: ['comm_order_releases', 'comm_runs', 'sales_import_batches', 'sales_order_shares', 'sales_orders'],
  guard_commission_order_scope: ['comm_order_releases', 'comm_runs', 'sales_import_batches'],
  sales_orders_resolve_fair: ['comm_venue_events', 'comm_venues'],
}

/** Which table each INVOKER trigger fires on, and for what. */
export const TRIGGERS: ReadonlyArray<{ table: string; fn: string; events: readonly WriteCommand[] }> = [
  { table: 'chart_of_accounts', fn: 'coa_reject_child_under_posted_account', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_order_releases', fn: 'guard_commission_release_scope', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_rank_defs', fn: 'comm_rank_defs_propagate', events: ['UPDATE'] },
  { table: 'comm_ranks', fn: 'comm_ranks_follow_rank_def', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_runs', fn: 'guard_commission_run_scope', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_upsales', fn: 'comm_upsales_after_settled', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_upsales', fn: 'comm_upsales_closed_month_guard', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'comm_upsales', fn: 'comm_upsales_guard', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'comm_venue_events', fn: 'comm_venue_events_canonical', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_venue_events', fn: 'comm_venue_events_restamp_orders', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'comm_venues', fn: 'comm_venues_alias_depth', events: ['INSERT', 'UPDATE'] },
  { table: 'comm_venues', fn: 'comm_venues_merge_events', events: ['UPDATE'] },
  { table: 'fund_source_repayments', fn: 'block_repayment_on_inactive_fund_source', events: ['INSERT'] },
  { table: 'fund_sources', fn: 'fund_sources_validate_account_code', events: ['INSERT', 'UPDATE'] },
  { table: 'journal_entries', fn: 'journal_entries_set_segment', events: ['INSERT'] },
  { table: 'journal_lines', fn: 'journal_lines_reject_header_post', events: ['INSERT', 'UPDATE'] },
  { table: 'monthly_statement_lines', fn: 'recompute_statement_totals', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'payment_voucher_sources', fn: 'pvs_enforce_sum_matches_voucher', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'payment_vouchers', fn: 'mark_invoice_paid_on_voucher_insert', events: ['INSERT'] },
  { table: 'payment_vouchers', fn: 'mark_invoice_paid_on_voucher_paid', events: ['UPDATE'] },
  { table: 'payroll_payment_requests', fn: 'validate_payroll_payment_request_insert', events: ['INSERT'] },
  { table: 'repayments', fn: 'block_repayment_on_inactive_loan', events: ['INSERT'] },
  { table: 'sales_import_batches', fn: 'guard_commission_batch_scope', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_order_brand_picks', fn: 'sales_order_brand_picks_guard', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_order_exclusions', fn: 'sales_order_exclusions_apply', events: ['INSERT', 'DELETE'] },
  { table: 'sales_order_exclusions', fn: 'sales_order_exclusions_guard', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_order_reassignments', fn: 'sales_order_reassignments_apply', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_order_reassignments', fn: 'sales_order_reassignments_guard', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_order_lines', fn: 'guard_commission_order_child', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_order_lines', fn: 'sales_order_lines_apply_combos', events: ['INSERT'] },
  { table: 'sales_order_lines', fn: 'sales_order_lines_fill_cost', events: ['INSERT'] },
  { table: 'sales_order_shares', fn: 'sales_order_shares_guard', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_orders', fn: 'guard_commission_order_scope', events: ['INSERT', 'DELETE', 'UPDATE'] },
  { table: 'sales_orders', fn: 'sales_orders_resolve_fair', events: ['INSERT', 'UPDATE'] },
]

/** Row policies that read another table: whoever P's policy is asked for must read Q. */
export const POLICY_READS: ReadonlyArray<{ on: string; command: 'SELECT' | WriteCommand; reads: string }> = [
  { on: 'hr_monthly_payroll', command: 'SELECT', reads: 'hr_staff_costs' },
  { on: 'invoice_lines', command: 'DELETE', reads: 'invoices' },
  { on: 'invoice_lines', command: 'UPDATE', reads: 'invoices' },
  { on: 'journal_lines', command: 'INSERT', reads: 'journal_entries' },
  { on: 'journal_lines', command: 'SELECT', reads: 'journal_entries' },
  { on: 'monthly_statement_lines', command: 'DELETE', reads: 'monthly_statements' },
  { on: 'payment_attachments', command: 'SELECT', reads: 'payment_vouchers' },
  { on: 'payment_voucher_sources', command: 'DELETE', reads: 'payment_vouchers' },
]

/** Views that read under the caller's own policies (security_invoker) → their tables. */
export const INVOKER_VIEWS: Readonly<Record<string, readonly string[]>> = {
  approval_requests_with_target: ['approval_requests', 'users'],
  catalogue_live_combos: ['catalogue_combos'],
  fund_sources_weighted_cost: ['fund_sources'],
  invoice_payout_pool_balance: ['invoice_payout_pool'],
  loan_outstanding: ['loans', 'repayments'],
  trial_balance: ['chart_of_accounts', 'journal_entries', 'journal_lines'],
  venture_pool_balance: ['venture_pool'],
  // Owner-rights until 20261009070000 — every signed-in session read them whole.
  dept_pool_balances: ['dept_pools'],
  fund_source_outstanding: ['fund_sources', 'fund_source_repayments'],
  hr_monthly_payroll_summary: ['hr_monthly_payroll', 'hr_staff_costs', 'departments'],
}

// ── Putting it together ──────────────────────────────────────────────────────

/**
 * Each function's reaches (permission_functions.scopes): as the migration that
 * seeds them wrote them, then as a later one narrowed them (`UPDATE
 * public.permission_functions SET scopes = ARRAY[…] WHERE key IN (…);` — Dept
 * Pool, OPEX and Department reports to All when the Dept Manager went,
 * 20261017160000).
 */
export function functionScopes(): Record<string, string[]> {
  const dir = resolve(process.cwd(), 'supabase/migrations')
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
  const sqlOf = (f: string) => readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n')
  const seed = files.find(f => f.startsWith('20261008120000'))!
  const out: Record<string, string[]> = {}
  for (const m of sqlOf(seed).matchAll(/\('([a-z_]+)',\s+'[^']*',\s+'[A-Za-z]+',\s+ARRAY\[[^\]]*\], ARRAY\[([^\]]*)\]/g)) {
    out[m[1]] = [...m[2].matchAll(/'([a-z]+)'/g)].map(s => s[1])
  }
  for (const f of files.filter(f => f > seed)) {
    for (const m of sqlOf(f).matchAll(/UPDATE public\.permission_functions SET scopes = ARRAY\[([^\]]*)\] WHERE key IN \(([^)]*)\);/g)) {
      const scopes = [...m[1].matchAll(/'([a-z]+)'/g)].map(s => s[1])
      for (const k of m[2].matchAll(/'([a-z_]+)'/g)) out[k[1]] = scopes
    }
  }
  return out
}

/** Each function's least reach (functionScopes). */
export function leastReach(): Record<string, string> {
  return Object.fromEntries(Object.entries(functionScopes()).map(([fn, scopes]) =>
    [fn, ['own', 'dept', 'all'].find(s => scopes.includes(s)) ?? 'all']))
}

/** One way to a table read: the gates of one path (somebody who reads holds one action of one of them). */
export interface Need {
  table: string
  /** Every gate of the path; ONE of them covered is enough. Empty = the reader is the service role. */
  gates: Gate[]
  source: string
}

/** A read that reaches no gate and is none of the above. */
export interface Loose { table: string; root: string; source: string }

export function readNeeds(): { needs: Need[]; loose: Loose[]; sites: ReadSite[] } {
  const sites = scanReads(process.cwd(), leastReach(), GUARDS).filter(s => !/^src\/app\/api\//.test(s.file))
  const needs: Need[] = []
  const loose: Loose[] = []
  const expand = (t: string): string[] => [t, ...(INVOKER_VIEWS[t] ?? [])]
  const NOT_CALLED_SET = new Set(NOT_CALLED)
  for (const s of sites) {
    const key = `${s.file}#${s.fn}`
    if (key in WHOEVER_MAY) continue
    const at = `${s.file}:${s.line}`
    let tables: string[]
    if (s.rpc) {
      const partial = new Set(INVOKER_PARTIAL[s.rpc] ?? [])
      tables = (INVOKER_READS[s.rpc] ?? []).filter(t => !partial.has(t)).flatMap(expand)
    } else if (s.dynamic) {
      tables = (DYNAMIC_TABLES[key] ?? []).flatMap(expand)
      if (!DYNAMIC_TABLES[key]) loose.push({ table: '(dynamic)', root: key, source: at })
    } else {
      tables = [s.table!, ...(s.embeds ?? [])].flatMap(expand)
    }
    for (const table of new Set(tables)) {
      const source = `${at}${s.rpc ? ` rpc ${s.rpc}` : ''}`
      for (const path of s.paths) {
        const service = path.some(g => g.wants.includes('service_role'))
        needs.push({ table, gates: service ? [] : path, source })
      }
      for (const root of s.roots) {
        if (NOT_CALLED_SET.has(root)) continue
        const branch = BRANCHES[root]
        if (branch) {
          const opening = Object.entries(branch).filter(([, ts]) => ts.includes(table)).map(([w]) => w)
          if (opening.length) needs.push({ table, gates: [{ wants: opening, text: `${root} branch` }], source })
          else loose.push({ table, root, source })
          continue
        }
        loose.push({ table, root, source })
      }
    }
  }
  // The table's own writers read the rows they change.
  for (const [table, commands] of Object.entries(TABLE_WRITES)) {
    for (const [command, wants] of Object.entries(commands)) {
      if (wants?.length) needs.push({ table, gates: [{ wants: [...wants], text: `writes ${command}` }], source: `TABLE_WRITES ${command}` })
    }
  }
  // INVOKER triggers read as whoever wrote.
  for (const tr of TRIGGERS) {
    for (const ev of tr.events) {
      const wants = TABLE_WRITES[tr.table]?.[ev]
      if (!wants?.length) continue
      for (const table of TRIGGER_READS[tr.fn] ?? []) {
        needs.push({ table, gates: [{ wants: [...wants], text: `${tr.fn} on ${tr.table} ${ev}` }], source: `trigger ${tr.fn}` })
      }
    }
  }
  return { needs, loose, sites }
}

/** The policies' subqueries: whoever P lets in (its list, or its writers) must read Q. */
export function policyNeeds(lists: Readonly<Record<string, readonly string[]>>): Need[] {
  return POLICY_READS.flatMap(p => {
    const wants = p.command === 'SELECT' ? lists[p.on] ?? [] : TABLE_WRITES[p.on]?.[p.command] ?? []
    return wants.length ? [{ table: p.reads, gates: [{ wants: [...wants], text: `policy on ${p.on} ${p.command}` }], source: `policy on ${p.on}` }] : []
  })
}
