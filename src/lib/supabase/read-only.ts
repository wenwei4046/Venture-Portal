/**
 * The server client while somebody is viewed as (2026-10-11 — the user: "can
 * set a function is view as a user, same like in revenue app, i can view as a
 * member"): it READS and nothing else.
 *
 * View as a person draws the portal with that person's keys, actions and
 * tabs, so their buttons show — and pressing one must change nothing, as in
 * the Revenue app's View as (feedback: "只能看，不能送出"). The database still
 * answers as the Principal (auth.uid() is theirs), and some writes ask no app
 * gate at all (their function asks the database), so the guard sits on the
 * one client every server path writes through:
 *
 *   - a table: select / count go through; insert / update / upsert / delete
 *     answer "Read-only while viewing as somebody" instead of running;
 *   - a function: only one that cannot write — STABLE in the database, which
 *     refuses a write inside one (read off pg_proc on 2026-10-11), and the few
 *     VOLATILE ones read to write nothing — plus the access log, which records
 *     what is read;
 *   - storage: reading and signed links go through; uploads, moves and
 *     removals answer the same.
 *
 * A refusal comes back as `{ data: null, error }` exactly as a refused write
 * does, so a page or action that shows `error.message` says it in words. A
 * function the list does not know is refused — a new reader is added here.
 */

export const READ_ONLY_MESSAGE = 'Read-only while viewing as somebody — nothing is saved.'

/** Functions the portal calls that change nothing (STABLE, or read to write nothing). */
export const READS_WHILE_VIEWING_AS: ReadonlySet<string> = new Set([
  // STABLE in the database (2026-10-11):
  // People's invite links not used yet (mig 20261016170000): STABLE, reading only.
  'account_invite_states',
  // Whether one's own account may connect an AI agent (mig 20261224200000): STABLE.
  'ai_connector_mine',
  // Who is calling, in one question (mig 20270101230000): STABLE — the five readers it calls are in this list too.
  'current_caller',
  // Sub-departments per person (mig 20261016180000): STABLE — the caller's reach, a person's window.
  'my_sub_department_reach', 'person_sub_department_reach',
  // Fixed assets (mig 20261124100000): STABLE — the classes, the register, the lines, what was posted.
  'fa_read',
  // The Sales & Marketing Report (mig 20261210200000): STABLE — who reads which branch, the report's data.
  'report_scope', 'report_read', 'report_erp_read', 'report_products_read',
  // The CRM's brands per person (mig 20261117160000): STABLE — a person's window.
  'person_crm_brands',
  // What the CRM's screens ask every 5 seconds — has anything changed, and what (mig 20261225050500): all STABLE.
  'crm_pulse', 'crm_contacts_since', 'crm_messages_since', 'crm_events_since', 'crm_contacts_seen',
  // …and everything but the chats, in one question (mig 20270103050000): STABLE.
  'crm_rest',
  // …and The Conts ERP's orders its sales figures are (mig 20261226060000): STABLE; IR's and DC's Insight reads its own.
  'crm_sales_orders', 'member_conts_orders',
  // A number's or Page's sub-department (mig 20261124210000): STABLE — whose templates a chat's template sheet lists.
  'crm_sub_of',
  // Lead View's outlets per person (mig 20261119200000): STABLE — a person's window.
  'person_lead_outlets',
  // The Venture Pool's inter-billing (mig 20261229120000): STABLE, reading only.
  'venture_pool_offsets',
  'ar_account_code_for', 'ar_account_for_invoice', 'audit_changes', 'audit_overview', 'bank_gl_codes', 'bridge_mirror_slices',
  'bridge_ref_flags', 'build_hr_cost_submission_payload', 'calculate_dept_np', 'claim_payment_queue', 'comm_home_sub_department',
  'comm_staff_can_recruit', 'commission_order_period_locked', 'crm_can_reply', 'crm_my_can', 'crm_people', 'crm_up_next',
  'current_actions', 'current_permissions', 'current_sensitive_fields', 'current_tabs', 'dashboard_summary', 'department_modes',
  'dept_invoice_settlements', 'director_private_fields', 'erp_feed_month_closed', 'erp_sync_ignored_agents', 'erp_sync_sub_department',
  'erp_sync_unmatched_agents', 'get_dept_opex_rows', 'get_director_advance_opening_balance', 'get_director_ctc_by_company',
  'get_hr_cost_submissions_list', 'get_hr_cost_summary', 'get_payroll_accrual_totals', 'get_payroll_accrual_totals_for',
  'get_payroll_breakdown_by_pool', 'get_payroll_funding_paid', 'get_staff_billing_allocation', 'get_staff_own_share_allocation',
  // Payroll cost moved to another department (mig 20261103200000): STABLE, reading only.
  'get_staff_dept_moves_allocation', 'get_payroll_moves_summary',
  'get_submitted_hr_summary', 'gl_net_by_account', 'hr_dashboard_summary', 'lookup_eis', 'lookup_epf', 'lookup_pcb', 'lookup_socso',
  'member_admin_brand_weeks', 'member_admin_claim_settings', 'member_admin_request_facts', 'member_admin_snapshot', 'member_capacity_of', 'member_catalogue',
  'member_memo_reads', 'member_sub_department_requests', 'member_waiting_form', 'member_waiting_transfer', 'next_staff_code',
  // Payments › Payment request: a member claim's invoice (mig 20261029160000) — STABLE, reading only.
  'finance_member_claim_invoice',
  // …how many requests wait for Finance, the number beside Payment request (mig 20270103060000): STABLE.
  'finance_requests_waiting',
  // …and the staff's own requests (mig 20261029180000): the window's lists, one's own, a file's path, Finance's list — STABLE.
  'payment_request_context', 'my_payment_requests', 'payment_request_file', 'payment_requests_for_finance',
  // …a department's approver's (mig 20261029200000): their department's requests, the number waiting — STABLE.
  'payment_requests_for_approval', 'payment_requests_waiting_count',
  // Member services › Food claim (mig 20261013150000).
  'member_admin_food_claim',
  'member_admin_transport_claim',
  // The replacement list's form (mig 20261011130000).
  'member_replacement_form',
  // Documentation (mig 20261011070000): the page's read, a file's path, a member's documents.
  'hr_documentation', 'hr_documentation_file', 'member_documents',
  // …and the Data center's own folders and files, and one's path (mig 20261012220000).
  'hr_drive', 'hr_drive_file',
  // …the letter types People's forms offer beside the employment status (mig 20261025052000): STABLE, reading only.
  'hr_letter_type_choices',
  // …Publish › Preview and a memo's file (mig 20261012210000): both STABLE, reading only.
  'hr_memo_preview', 'memo_attachment',
  // …a letter's signature, and one's own on a memo (mig 20261021013000): both STABLE, reading only.
  'hr_letter_signature', 'my_memo_signature',
  // …and, the Revenue app's View as, one member's (mig 20261011110000) — Company and Personal since mig 20261014190000.
  'member_documents_of', 'my_documents_of',
  // Hiring (round 2): the board and where a file is — and the Talent Bank's folders (mig 20261013030000).
  'hiring_board', 'hiring_file_path', 'hiring_bank',
  // HOUZS Venture's director share — the grid's month (mig 20261013170000): STABLE.
  'director_hv_share_of',
  // The Revenue app's CRM chat button — one's own chats' unread (mig 20261014120000): STABLE.
  'crm_my_unread',
  // IT support (mig 20261021020100): one's own requests, the desk's, a file's path — all STABLE.
  'my_it_requests', 'it_requests_desk', 'it_request_file',
  // Exact notification detail, including older than either list (mig 20261021030000): STABLE, reading only.
  'it_request_get',
  // The Revenue app's Free test and Library (mig 20261117010000): the tests, one to take, the Library — and the writers'
  // list, one test with its answers, its scores — all STABLE.
  'rev_tests_mine', 'rev_test_take', 'rev_library', 'rev_tests_admin', 'rev_test_admin', 'rev_test_results',
  // …an attempt with its marks, and what waits for marking (2026-11-17) — STABLE.
  'rev_test_attempt', 'rev_tests_to_mark',
  // Marketing's view (mig 20261023214100): its board, sidebar, search and one's own notices — all STABLE.
  'mkt_board', 'mkt_shell', 'mkt_search', 'mkt_notices', 'mkt_space_work',
  // Marketing's task page (mig 20261023234000): one project, its stages' work and trail — STABLE.
  'mkt_project',
  // Marketing's Workflow Builder (mig 20261023235500): the templates, their drafts and versions — STABLE.
  'mkt_workflows',
  // Marketing's shared option lists (mig 20261025191000): every list by its name — STABLE.
  'mkt_option_lists',
  // Marketing's Meeting Minutes (migs 20261220120000, 20261227060000, 20261227220000): every minutes written, in one list; one whole, and
  // what was changed on it since it was done — STABLE.
  'mkt_minutes_list', 'mkt_minutes_whole', 'mkt_minutes_changed',
  // Marketing's finished tasks and its Ideation Bank (mig 20261220180000) — STABLE.
  'mkt_done_tasks', 'mkt_ideas_list', 'mkt_contents_list', 'mkt_task_contents',
  // Marketing's campaigns (mig 20261227050000): the list, one whole, what one is made with — STABLE.
  'mkt_campaign_list', 'mkt_campaign', 'mkt_campaign_kit',
  // …and what else falls on a day of its Calendar (mig 20261227055000): minutes' dates, key dates, holidays — STABLE.
  'mkt_calendar',
  // Marketing's comments (mig 20261227040000): a page's conversations, how many are open on each page — STABLE.
  'mkt_talk', 'mkt_talk_counts',
  // Whom and which file an @ in a task's words means (mig 20261231050000): STABLE.
  'mkt_work_marks_of',
  // Marketing's products (mig 20261227110000): a company's list with its series, one product whole — STABLE.
  'mkt_product_list', 'mkt_product',
  // The photos drivers took of them (mig 20270101210000): a tab of them, sixty at a time — STABLE.
  'mkt_delivery_book',
  // Marketing's Performance › Products (mig 20261227120000): what the showrooms' visit logs say was bought, never by whom — STABLE.
  'mkt_perf_goods',
  // The showroom log's set-up (mig 20261231090000) — STABLE.
  'showroom_log_admin', 'showroom_log_customers',
  // …and its Overview and Ads (mig 20261227203000): the outlets' rows of some days, without a customer's name or number — STABLE.
  'mkt_perf_outlets',
  // Marketing's Minutes Builder (mig 20261023235800): the minutes templates, their drafts and versions — STABLE.
  'mkt_minutes_templates',
  // Marketing's Product Builder (mig 20261023235900): the products, their prices and versions — STABLE.
  'mkt_products',
  // The Product Builder's Product List and quotations (mig 20261113100000), and the bell's question about them — STABLE.
  'mkt_quote_book', 'mkt_quote_states',
  // Marketing's product projects (mig 20261024002000): the products on sale, a product project's page — STABLE.
  'mkt_product_picker', 'mkt_product_project',
  // New Project's drafts (mig 20261025211000): the login's own list, and one with its form — STABLE.
  'mkt_new_drafts', 'mkt_new_draft',
  // New Project's meeting minutes (mig 20261025221000): the templates published — STABLE.
  'mkt_minutes_picker',
  // New Project's workflow templates (mig 20261224100000): the ones published — STABLE.
  'mkt_workflow_picker',
  // New Task's window (mig 20261227030000): the companies, the team, the workflows saved, one's own drafts — STABLE.
  'mkt_new_task',
  // A Marketing subsidiary's page (mig 20261024005000): its projects' newest trail lines — STABLE.
  'mkt_sub_feed',
  // …and its own key dates (mig 20261025235500) — STABLE.
  'mkt_key_dates',
  // A Marketing project's Ads report (mig 20261025235800): its setup and reports, the CRM's ads to pick, what the CRM
  // counts for them — STABLE.
  'mkt_ads_page', 'mkt_ads_choices', 'mkt_ads_crm',
  // A Marketing project's formal log (mig 20261024006000): every line of its trail — STABLE.
  'mkt_project_log',
  // Marketing's Library (mig 20261227090000): its companies and their folders; its files, 200 at a time — STABLE.
  'mkt_lib_tree', 'mkt_lib_list',
  // A Marketing task's files from the Library (mig 20261024007400) — STABLE.
  'mkt_task_library',
  // This quarter's trophies (mig 20261025037000), counted from the stages one finished — STABLE.
  'mkt_pet',
  // The Working Buddies (migs 20261224170000 and 20261227210500): one's own choice and the work they see; who wrote to one,
  // or waits for one, and was not read — STABLE.
  'mkt_buddy', 'mkt_buddy_calls',
  // The lobby (mig 20261025038000): the roster's buddies — STABLE.
  'mkt_lobby',
  // The buddies' Home (mig 20261227130000): one's own and each colleague's, as they stand — STABLE.
  'mkt_homes',
  // The chat (mig 20261025039000): one's chats, a thread — STABLE.
  'mkt_chat_list', 'mkt_chat_thread',
  // Replace Person (mig 20261025036000): who stands where, one person's places — STABLE.
  'mkt_replace_people', 'mkt_replace_places',
  // The Tracking Dashboard (mig 20261227080000): everybody's figures and what is in hand — STABLE.
  'mkt_tracking',
  // Billing (migs 20261025121000, 20261227100000): what each company buys, by month; an outside client's billing details — STABLE.
  'mkt_bill_book', 'mkt_client_bill', 'mkt_task_bill', 'mkt_sold_tasks',
  // What Finance's import would bring in (mig 20261026023000) — STABLE; the Invoice hub reads it.
  'mkt_bill_import_preview',
  // Share order (mig 20261021150100): a bill's share sheet, one's own requests, Comm Cal's Requests — all STABLE.
  'member_share_order_context', 'member_share_requests', 'revenue_share_requests',
  // Not my order (mig 20261114210000): a bill's sheet, one's own requests, Comm Cal's Requests — all STABLE.
  'member_not_mine_context', 'member_not_mine_requests', 'revenue_not_mine_requests',
  // A bill's commission ratio (mig 20261127140500): the Adjust commission sheet — STABLE.
  'member_comm_ratio_context',
  // Whose sale (mig 20261031030000): Comm Cal's held bills — STABLE.
  'revenue_seller_checks',
  // Comm Cal › Tally (mig 20261112190000): every bill with its deposit day and the month a close released it — STABLE.
  'revenue_tally_orders',
  // Comm Cal › Tally › By sales order (mig 20261224110000): STABLE — what Houzs paid on each order.
  'revenue_houzs_commission',
  'conts_orders_overview',
  'conts_feeds',
  'payroll_batch_accrual_sums', 'payroll_line_accounts', 'payroll_month_closed', 'payroll_month_status', 'permission_history',
  'revenue_costing_gaps', 'revenue_fair_calendar', 'revenue_fair_calendar_moves', 'revenue_month_orders', 'revenue_payroll_adjustments',
  'revenue_possible_double_claims', 'revenue_uncosted_products', 'rnp_invoice_events', 'staff_private_fields', 'team_directory',
  // What a bill's special order charges (mig 20261112200000) — STABLE; Comm Cal's month and a bill's page read it for 2990s' KPI items.
  'sales_order_special_money',
  'team_org_chart', 'venue_event_organiser_for_order', 'view_as_people',
  // Admin › Meeting Rooms (mig 20261011090000):
  'meeting_rooms_range', 'meeting_rooms_booking', 'meeting_rooms_rooms', 'meeting_rooms_people',
  // HR › Attendance (mig 20261015030200; att_file, the file a short link is made for — mig 20261015200000):
  'att_config', 'att_month', 'att_requests_list', 'att_ledger', 'att_register', 'att_file',
  // Lead View (mig 20261016300200):
  'lead_config', 'lead_inbox', 'lead_inbox_ads', 'lead_inbox_more', 'lead_inbox_totals', 'lead_my_unread_marks', 'lead_agent_brands', 'lead_outlets', 'lead_team', 'lead_staff_directory', 'lead_rule_of', 'lead_ad_posts', 'lead_ad_products', 'lead_exam', 'lead_voice', 'lead_labels', 'lead_thread', 'lead_list', 'lead_leads', 'lead_info', 'lead_business_hours', 'lead_reply_rules', 'lead_follow_up_settings', 'lead_library', 'lead_pages', 'lead_leave', 'lead_ai_dismissed', 'lead_ai_more', 'lead_ai_catalogue', 'lead_ai_open', 'lead_ai_earlier', 'lead_ai_corrections', 'lead_flows', 'lead_auto_categories', 'lead_personas',
  'lead_campaigns', 'lead_campaign_audience', 'lead_consent', 'lead_insight_more', 'lead_ads', 'lead_visits', 'lead_overview',
  // …its Calendar (mig 20270106100000):
  'lead_booking_places', 'lead_calendar', 'lead_calendar_todo', 'lead_reminder_settings',
  // Admin › Guest Link (mig 20261011091000):
  'guest_link_admin', 'guest_link_legend',
  // VOLATILE, read to write nothing:
  'comm_effective_direct_line_limits', 'commission_payroll_closed', 'next_account_code', 'revenue_pay_lines_closed', 'revenue_pay_preview',
  // Who is being viewed — sets auth.uid() for its own four reads and puts it back:
  'view_as_person',
  // The access log records what is read, while viewing as too:
  'log_data_access',
])

const TABLE_WRITES = new Set(['insert', 'update', 'upsert', 'delete'])
const STORAGE_WRITES = new Set(['upload', 'update', 'remove', 'move', 'copy', 'uploadToSignedUrl', 'createSignedUploadUrl'])

const refusal = () => ({
  data: null,
  error: { message: READ_ONLY_MESSAGE, code: 'VIEW_AS', details: '', hint: '' },
  count: null,
  status: 403,
  statusText: 'Read-only',
})

/** A refused call: chains like a query builder (`.select().single()`), and resolves to the refusal. */
function refused(): unknown {
  const handler: ProxyHandler<() => void> = {
    // `receiver` is the refused call itself, so every link of a chain hands it back.
    get(_target, prop, receiver) {
      if (prop === 'then') return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(refusal()).then(resolve, reject)
      return () => receiver
    },
    apply: () => refused(),
  }
  return new Proxy(() => {}, handler)
}

function guard<T extends object>(target: T, writes: ReadonlySet<string>): T {
  return new Proxy(target, {
    get(t, prop, receiver) {
      if (typeof prop === 'string' && writes.has(prop)) return () => refused()
      const value = Reflect.get(t, prop, receiver)
      return typeof value === 'function' ? value.bind(t) : value
    },
  })
}

/** The client every server path uses, reading only. */
export function readOnly<T extends object>(client: T): T {
  return new Proxy(client, {
    get(t, prop, receiver) {
      if (prop === 'from') {
        const from = Reflect.get(t, prop, receiver) as (table: string) => object
        return (table: string) => guard(from.call(t, table), TABLE_WRITES)
      }
      if (prop === 'rpc') {
        const rpc = Reflect.get(t, prop, receiver) as (fn: string, ...rest: unknown[]) => unknown
        return (fn: string, ...rest: unknown[]) => (READS_WHILE_VIEWING_AS.has(fn) ? rpc.call(t, fn, ...rest) : refused())
      }
      if (prop === 'storage') {
        const storage = Reflect.get(t, prop, receiver) as { from: (bucket: string) => object }
        return new Proxy(storage, {
          get(s, p, r) {
            if (p === 'from') return (bucket: string) => guard(storage.from(bucket), STORAGE_WRITES)
            const value = Reflect.get(s, p, r)
            return typeof value === 'function' ? value.bind(s) : value
          },
        })
      }
      const value = Reflect.get(t, prop, receiver)
      return typeof value === 'function' ? value.bind(t) : value
    },
  })
}
