import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { KnowledgeCard, Persona } from './ai'
import type { LeadAd } from './ads'
import type { Campaign, ConsentRow } from './campaign'
import type { InsightMore } from './insight'
import type { LeadFlow } from './flow'
import type { BusinessHours, LeadInfo } from './info'
import type { FollowUpSetting } from './follow-up'
import type { LibraryItem, ReplyRules } from './template'
import type { AgentMore, Correction, DataFile } from './agent'
import type { DataFolder } from './data-center'
import type { QuickReply } from './quick'
import type { LeadPage, StaffLeave } from './pages'
import type { InboxTotals } from './inbox-totals'
import type { LeadOutlet } from './outlets'
import type { LeadVisit } from './visits'
import type { OverviewData } from './overview'
import type { StaffDirectory, TeamMember } from './team'
import type { AuditChange, AuditTableLine } from '@/lib/audit/changes'
import { AUDIT_TABLES } from './audit'
import type { LeadConfig, LeadContact, LeadLabel, LeadThread } from './types'

/**
 * Lead View's readers (2026-10-16): each is one of the module's own functions (mig 20261016300200), which asks
 * Lead View · View itself. A refusal comes back as words, never a throw — the page still draws. Before the
 * migrations are applied the functions are not there, and the page says so.
 */
export type Read<T> = { ok: true; data: T } | { ok: false; reason: string }

const NO_VIEW = 'Lead View needs Lead View · View.'
export const NOT_SET_UP = 'Lead View’s database is not set up yet — its migrations are waiting to be applied.'

async function rpc<T>(fn: string, args: Record<string, unknown> | undefined, what: string): Promise<Read<T>> {
  const supabase = (await createClient()) as unknown as SupabaseClient
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    if (error.code === '42501') return { ok: false, reason: NO_VIEW }
    if (error.code === 'PGRST202' || error.code === '42883') return { ok: false, reason: NOT_SET_UP }
    return { ok: false, reason: `${what} could not be read. Please try again.` }
  }
  return { ok: true, data: data as T }
}

/** The brands, their salespeople, and the sidebar's counts. */
export function loadLeadConfig(): Promise<Read<LeadConfig>> {
  return rpc<LeadConfig>('lead_config', undefined, 'Lead View')
}

/** Settings' connected pages (mig 20261102110000). */
export function loadPages(): Promise<Read<LeadPage[]>> {
  return rpc<LeadPage[]>('lead_pages', undefined, 'The pages')
}

/** Working hours' On Leave (mig 20261102110000). */
export function loadLeave(): Promise<Read<StaffLeave[]>> {
  return rpc<StaffLeave[]>('lead_leave', undefined, 'The leave list')
}

/** Who works the Inbox (lead_agents — the logins Lead View › Inbox's Create opens). */
export function loadAgents(): Promise<Read<Array<{ id: string; name: string }>>> {
  return rpc<Array<{ id: string; name: string }>>('lead_agents', undefined, 'The team')
}

/** AI corrections dismissed (mig 20261102130000): the drafts' ids. */
export function loadDismissed(): Promise<Read<number[]>> {
  return rpc<number[]>('lead_ai_dismissed', undefined, 'The corrections')
}

/** The Inbox's list, latest first. */
export function loadInbox(): Promise<Read<LeadContact[]>> {
  return rpc<LeadContact[]>('lead_inbox', undefined, 'The inbox')
}

/** How many chats there are, by what the Inbox filters on, and every one that waits whatever its age (mig 20261229170000). */
export function loadInboxTotals(): Promise<Read<InboxTotals>> {
  return rpc<InboxTotals>('lead_inbox_totals', undefined, 'The inbox')
}

/** The chats the signed-in person marked unread to answer later (mig 20261028110000). */
export function loadUnreadMarks(): Promise<Read<string[]>> {
  return rpc<string[]>('lead_my_unread_marks', undefined, 'Your marks')
}

/** One conversation (null when it is gone). */
export function loadThread(contactId: string): Promise<Read<LeadThread | null>> {
  return rpc<LeadThread | null>('lead_thread', { p_contact: contactId }, 'The conversation')
}

/** Every conversation started in [from, to) — YYYY-MM-DD, the office's days. */
export function loadLeadList(from: string, to: string): Promise<Read<LeadContact[]>> {
  return rpc<LeadContact[]>('lead_list', { p_from: from, p_to: to }, 'The leads')
}

/**
 * Leads v2: everybody who wrote, by the office day of their last update in [from, to) — both null = all time
 * (lead_leads, mig 20261022220000). Before that migration is applied, Leads falls back to lead_list — the conversations
 * STARTED in the period, a year back at most for all time — and says the steps wait (`stagesReady`).
 */
export async function loadLeads(from: string | null, to: string | null, today: string): Promise<Read<{ contacts: LeadContact[]; stagesReady: boolean }>> {
  const r = await rpc<LeadContact[]>('lead_leads', { p_from: from, p_to: to }, 'The leads')
  if (r.ok) return { ok: true, data: { contacts: r.data, stagesReady: true } }
  if (r.reason !== NOT_SET_UP) return r
  const back = new Date(Date.parse(today + 'T00:00:00Z') - 399 * 864e5).toISOString().slice(0, 10)
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10)
  const old = await rpc<LeadContact[]>('lead_list', { p_from: from ?? back, p_to: to ?? tomorrow }, 'The leads')
  return old.ok ? { ok: true, data: { contacts: old.data, stagesReady: false } } : old
}

/** General info: its categories and every card (mig 20261022230000). */
export function loadInfo(): Promise<Read<LeadInfo>> {
  return rpc<LeadInfo>('lead_info', undefined, 'General info')
}

/** Business hours: the week and the special dates. */
export function loadHours(): Promise<Read<BusinessHours>> {
  return rpc<BusinessHours>('lead_business_hours', undefined, 'The business hours')
}

/** Reply rules: by ad, and by page and channel (mig 20261023100010). */
export function loadReplyRules(): Promise<Read<ReplyRules>> {
  return rpc<ReplyRules>('lead_reply_rules', undefined, 'The reply rules')
}

/** Reply rules › Follow-up: each brand's days and templates (mig 20261223040000). */
export function loadFollowUp(): Promise<Read<FollowUpSetting[]>> {
  return rpc<FollowUpSetting[]>('lead_follow_up_settings', undefined, 'The follow-up')
}

/** The Step library, with where each item is used. */
export function loadLibrary(): Promise<Read<LibraryItem[]>> {
  return rpc<LibraryItem[]>('lead_library', undefined, 'The step library')
}

/** A brand's agent beyond its soul: settings, fixed answers, playbook, sources (mig 20261023200000). */
export function loadAiMore(brandId: string): Promise<Read<AgentMore>> {
  return rpc<AgentMore>('lead_ai_more', { p_brand: brandId }, 'The AI agent')
}

/** The Data Center's files and links. */
export function loadDataFiles(): Promise<Read<DataFile[]>> {
  return rpc<DataFile[]>('lead_data_files', undefined, 'The Data Center')
}

/** The Data Center's folders (mig 20261102140000). */
export function loadDataFolders(): Promise<Read<DataFolder[]>> {
  return rpc<DataFolder[]>('lead_data_folders', undefined, 'The Data Center’s folders')
}

/** Customer Service's labels (mig 20261027190000). */
export function loadLabels(): Promise<Read<LeadLabel[]>> {
  return rpc<LeadLabel[]>('lead_labels', undefined, 'The labels')
}

/** The Data Center's quick replies (mig 20261023300000). */
export function loadQuickReplies(): Promise<Read<QuickReply[]>> {
  return rpc<QuickReply[]>('lead_quick_replies', undefined, 'The quick replies')
}

/** A brand's AI corrections, the last `days` days (null = all). */
export function loadCorrections(brandId: string, days: number | null): Promise<Read<Correction[]>> {
  return rpc<Correction[]>('lead_ai_corrections', { p_brand: brandId, p_days: days }, 'The corrections')
}

/** Every flow, with what each started this week. */
export function loadFlows(): Promise<Read<LeadFlow[]>> {
  return rpc<LeadFlow[]>('lead_flows', undefined, 'The flows')
}

export interface AutoCategory { id: string; name: string; tone: 'ink' | 'clay' | 'blue' | 'olive' | 'plum'; sortOrder: number }

/** The categories Customer Service made for their automations. */
export function loadAutoCategories(): Promise<Read<AutoCategory[]>> {
  return rpc<AutoCategory[]>('lead_auto_categories', undefined, 'The categories')
}

/** The Data Center's cards, every brand's. */
export function loadKnowledge(): Promise<Read<KnowledgeCard[]>> {
  return rpc<KnowledgeCard[]>('lead_knowledge', undefined, 'The Data Center')
}

/** Every brand's AI agent, with its last 30 days of drafts. */
export function loadPersonas(): Promise<Read<Persona[]>> {
  return rpc<Persona[]>('lead_personas', undefined, 'The AI agent')
}

/** Every campaign, newest first, with what came of the sent ones. */
export function loadCampaigns(): Promise<Read<Campaign[]>> {
  return rpc<Campaign[]>('lead_campaigns', undefined, 'The campaigns')
}

/** Promotions consent per brand (mig 20261023400000). */
export function loadConsent(): Promise<Read<ConsentRow[]>> {
  return rpc<ConsentRow[]>('lead_consent', undefined, 'Promotions consent')
}

/** Insight beyond the funnel: who answered first and how far templates got (mig 20261023400000). */
export function loadInsightMore(from: string | null, to: string | null): Promise<Read<InsightMore>> {
  return rpc<InsightMore>('lead_insight_more', { p_from: from, p_to: to }, 'Insight')
}

/** Every ad conversations came from, with its name, campaign, ad set and link where known. */
export function loadAds(): Promise<Read<LeadAd[]>> {
  return rpc<LeadAd[]>('lead_ads', undefined, 'The ads')
}

/** Each ad's own post and picture as Meta sent them with its chats (mig 20261102250000). */
export function loadAdPosts(): Promise<Read<Array<{ adId: string; postUrl: string | null; picture: string | null; video: string | null }>>> {
  return rpc('lead_ad_posts', undefined, 'The ads’ posts')
}

/** Every brand's outlets (mig 20261110200000). Not ok before the migration: the screens then read as if no outlet were set. */
export function loadOutlets(): Promise<Read<LeadOutlet[]>> {
  return rpc<LeadOutlet[]>('lead_outlets', undefined, 'The outlets')
}

/** Leads › Showroom visits (mig 20261117200000): the visits made or bought in [from, to], both days included. */
export function loadVisits(from: string, to: string): Promise<Read<LeadVisit[]>> {
  return rpc<LeadVisit[]>('lead_visits', { p_from: from, p_to: to }, 'The showroom visits')
}

/** Insight › Overview (mig 20261117200000): the figures by outlet for [from, to], both days included. */
export function loadOverview(from: string, to: string): Promise<Read<OverviewData>> {
  return rpc<OverviewData>('lead_overview', { p_from: from, p_to: to }, 'Overview')
}

/** Settings › Team (mig 20261110220100): the Team, each with where they stand. */
export function loadTeam(): Promise<Read<TeamMember[]>> {
  return rpc<TeamMember[]>('lead_team', undefined, 'The team')
}

/** Settings › Team › Add from ERP: People and the ERP's staff list (Lead View · Manage). */
export function loadStaffDirectory(): Promise<Read<StaffDirectory>> {
  return rpc<StaffDirectory>('lead_staff_directory', undefined, 'The staff list')
}

/** Settings › Team: who handles which brands (mig 20261102270000). */
export function loadAgentBrands(): Promise<Read<Array<{ userId: string; brandIds: string[] }>>> {
  return rpc('lead_agent_brands', undefined, 'Who handles which brand')
}

/** One set of tables' latest history (audit_changes, the reader's own permissions) — Reply rules' rail. */
export async function loadChangesOf(tables: string[], limit = 60): Promise<Read<AuditChange[]>> {
  return rpc<AuditChange[]>('audit_changes', { p_tables: tables, p_limit: limit }, 'The history')
}

/**
 * The Audit log page (2026-10-23, step 6): Lead View's set-up tables' latest changes through the portal's own
 * audit_changes() — it shows a reader only what their permissions open (the tables' read key is `leads`) — with the
 * register's lines so each row names its item. The latest 500, newest first.
 */
export async function loadAudit(): Promise<Read<{ changes: AuditChange[]; lines: AuditTableLine[] }>> {
  const supabase = (await createClient()) as unknown as SupabaseClient
  const [lines, changes] = await Promise.all([
    supabase.from('audit_tables').select('table_name, label, area, mode, label_columns, reason').in('table_name', AUDIT_TABLES).then(r => r),
    supabase.rpc('audit_changes', { p_tables: AUDIT_TABLES, p_limit: 500 }).then(r => r),
  ])
  if (lines.error || changes.error) return { ok: false, reason: 'The audit log could not be read. Please try again.' }
  return { ok: true, data: { changes: (changes.data ?? []) as AuditChange[], lines: (lines.data ?? []) as AuditTableLine[] } }
}
