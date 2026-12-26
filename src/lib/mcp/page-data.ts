import { PERMISSION_TABS } from '@/lib/permission-tabs'
import { READS_WHILE_VIEWING_AS } from '@/lib/supabase/read-only'
import { TAB_READS } from './tab-reads.generated'

/**
 * What the pages of each tab read — tables and reports by name (2026-12-24). The portal's own pages are scanned
 * (`tab-reads.generated.ts`: `npm run ai:pages` writes it again after a page reads something new; until then the AI
 * of a person who is not on Ultimate full access simply lacks the new thing). The Revenue app is one screen over a
 * server module that asks by the viewer, so its tabs are written here: the member's own reader and the Principal's.
 */
const CRM = [
  'crm_ad_assign', 'crm_ad_names', 'crm_appointments', 'crm_contact_labels', 'crm_contact_shares', 'crm_contacts', 'crm_events',
  'crm_forms', 'crm_labels', 'crm_messages', 'crm_my_can', 'crm_my_unread', 'crm_notes', 'crm_partner_bookings', 'crm_people',
  'crm_sales_orders', 'crm_settings_read', 'crm_showrooms', 'crm_staff', 'crm_staff_leave', 'crm_templates', 'crm_up_next',
]

const APP_READS: Readonly<Record<string, readonly string[]>> = {
  'rev.today': ['member_data_snapshot', 'member_conts_orders', 'member_order_book', 'member_principal_snapshot', 'member_principal_order_book', 'member_principal_department_order_book'],
  'rev.insight': [
    'member_conts_orders', 'member_insight_snapshot', 'member_insight_range', 'member_kpi_summary', 'member_team_kpi_summary', 'member_team_order_book',
    'member_principal_insight_snapshot', 'member_principal_insight_range', 'member_principal_department_insight', 'member_principal_kpi_summary',
  ],
  'rev.quote': ['ir_quote_read', 'conts_sku_for_quote'],
  'rev.arena': [
    'member_arena_snapshot', 'member_arena_history', 'member_arena_booth_history',
    'member_principal_arena_snapshot', 'member_principal_arena_history', 'member_principal_department_arena', 'member_principal_department_booth_history',
  ],
  'rev.requests': ['member_requests', 'member_request_history', 'member_claim_settings', 'member_share_requests', 'member_not_mine_requests'],
  'rev.track': ['member_requests', 'member_request_history', 'member_waiting_queue'],
  'rev.team': ['member_org_map', 'member_principal_org_map'],
  'rev.rooms': ['meeting_rooms_range', 'meeting_rooms_rooms'],
  'rev.documentation': ['member_documents'],
  'rev.tests': ['rev_tests_mine'],
  'rev.library': ['rev_library'],
  'rev.leads': CRM,
  'rev.crm_team': CRM,
  'rev.product_list': [
    'catalogue_combo_prices', 'catalogue_combos', 'catalogue_fabric_upgrade_series', 'catalogue_fabric_upgrades', 'catalogue_gwp', 'catalogue_gwp_items',
    'catalogue_kiv_costs', 'catalogue_models', 'catalogue_option_prices', 'catalogue_skus', 'comm_brands', 'erp_fabrics', 'erp_maintenance_options',
    'erp_product_models', 'erp_products', 'revenue_costing_gaps',
  ],
  'rev.it_requests': ['it_requests_desk', 'it_request_get'],
  'rev.training': ['rev_tests_admin', 'rev_test_admin', 'rev_test_results', 'rev_tests_to_mark', 'rev_library'],
}

export const TAB_DATA: Readonly<Record<string, readonly string[]>> = { ...TAB_READS, ...APP_READS }

/** The pages that read a table or a report, by the pages' names. */
export const READ_ON: ReadonlyMap<string, readonly string[]> = PERMISSION_TABS.reduce((map, t) => {
  for (const name of TAB_DATA[t.id] ?? []) map.set(name, [...new Set([...(map.get(name) ?? []), t.label])])
  return map
}, new Map<string, string[]>())

/** Asked by a screen in the browser, by a phone face alone, or by nobody yet and still an answer: no list above has them. */
const ALSO_REPORTS = [
  'att_me', 'att_me_today', 'att_my_org', 'att_my_team', 'comm_kpi_hits', 'contract_reviews', 'conts_sku_board', 'conts_sku_overview', 'conts_sku_page', 'crm_appt_types_read',
  'crm_partner_day', 'crm_partner_get', 'crm_partner_links_read', 'crm_partner_list', 'crm_showroom_drafts_read', 'crm_slot_counts', 'customer_advance_left',
  'get_current_base_rate', 'get_director_payout_summary', 'iis_posted', 'invoice_attachments_of', 'lead_agents', 'lead_ai_context', 'lead_ai_try_context',
  'lead_outbox', 'member_income_context', 'member_principal_arena_booth_history', 'member_principal_memo_receipts', 'member_quote_context',
  'my_documents', 'my_memos', 'my_payslips', 'my_record', 'notifications_mine', 'payment_request_headcount',
  'payment_requests_for_pv', 'payroll_batch_commission_split', 'payroll_month_status', 'payroll_other_cost_by_segment', 'probation_reviews',
  'revenue_fair_calendar_gaps', 'revenue_venue_register', 'voucher_payees',
]

/**
 * The functions the portal's own pages ask. The rest are the database's helpers — a key made of a name, a rate looked up
 * mid-sum — which answer nobody's question, so an AI is not offered them (2026-12-25: 200 of 460 were).
 */
export const REPORTS: ReadonlySet<string> = new Set([...READS_WHILE_VIEWING_AS, ...Object.values(TAB_DATA).flat(), ...ALSO_REPORTS])
