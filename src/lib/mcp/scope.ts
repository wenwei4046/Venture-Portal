import { AREA_OF_TAB } from '@/lib/sub-department-reach'
import { PERMISSION_TABS, TAB_BY_ID, type PermissionTab } from '@/lib/permission-tabs'
import { storedTabsFrom, userTabs } from '@/lib/page-tabs'
import { actionsFromJson } from '@/lib/permission-actions'
import { PAYROLL_REFERENCE_TYPES } from '@/lib/payroll-vouchers'
import type { Catalogue } from './catalogue'
import { TAB_DATA } from './page-data'

/**
 * What one person's AI reads (2026-12-24, the owner: "跟着他自己的 access，来定制化他自己的 MCP access"): the pages they open
 * themselves, less the ones taken off on Principal's view › AI Connector. The agent has no page, so a page here is the
 * tables and reports its screens read (`TAB_DATA`) — on top of the database's own answer, never instead of it.
 */

/** `ai_connector_mine()`'s answer (mig 20261224170000). */
export interface Mine {
  allowed: boolean
  /** False once their AI apps were signed out: the key itself lives up to an hour more. */
  connected: boolean
  /** Tabs taken off. */
  off: string[]
  /** The Revenue areas they reach every sub-department of. */
  whole: string[]
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Anything but a clear yes is no. */
export function mineFrom(raw: unknown): Mine {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { allowed: r.allowed === true, connected: r.connected === true, off: strings(r.off), whole: strings(r.whole) }
}

export interface Holder { permissions: readonly string[]; actions: unknown; tabs: unknown }

const readable = (t: PermissionTab) => !!TAB_DATA[t.id]

/**
 * The tabs of theirs an AI can read at all, off ones included — what their window lists. A Revenue page of somebody
 * reaching only some sub-departments is not among them: the page narrows its rows, the tables behind it do not.
 */
export function ownPages(holder: Holder, whole: readonly string[]): string[] {
  const actions = actionsFromJson(holder.actions)
  const held = new Set(userTabs(storedTabsFrom(holder.tabs), actions, holder.permissions))
  // A Principal-kind account opens the Revenue app with no member keys, and CRM · Team by its cell: its boxes say so.
  return PERMISSION_TABS.filter(t => {
    if (!readable(t) || !held.has(`${t.id}.view`)) return false
    const area = AREA_OF_TAB[t.id]
    return !area || area === 'crm' || whole.includes(area)
  }).map(t => t.id)
}

export interface Scope {
  /** The tabs read; null = everything the account can read (Ultimate full access with nothing taken off). */
  tabs: string[] | null
  /** Payroll shows person by person: the right the pages ask (canSeePayrollPayouts). */
  payroll: boolean
  /** The audit history, which holds every page they open: only with Audit Log among the tabs and nothing taken off. */
  history: boolean
}

export function scopeOf(mine: Mine, holder: Holder): Scope {
  const payroll = holder.permissions.includes('payroll_payouts') || holder.permissions.includes('hr_costing')
  if (mine.off.length === 0 && holder.permissions.includes('view_switch')) return { tabs: null, payroll, history: true }
  const off = new Set(mine.off)
  const tabs = ownPages(holder, mine.whole).filter(id => !off.has(id))
  return { tabs, payroll, history: off.size === 0 && tabs.some(id => id.endsWith('.audit_log')) }
}

/**
 * Who a salary voucher pays is on these too, in words a filter cannot tell apart; Payments, Daily Bank and the ledgers
 * fold them by department for whoever may not see one person's pay (lib/payroll-vouchers.ts). Balances still come from
 * the reports (gl_net_by_account).
 */
const NAMES_WHO_IS_PAID = /^(journal_(entries|lines)|approval_requests(_with_target)?|payment_(voucher_sources|voucher_payees|attachments)|voucher_payees|payroll_)/
/** Every table's history at once, whatever page it belongs to. */
const WHOLE_HISTORY = new Set(['audit_changes', 'audit_overview'])

/** The rows of a table they are not shown. */
export function rowsKeptBack(scope: Scope, table: string): string | null {
  if (scope.payroll || table !== 'payment_vouchers') return null
  return `reference_type.is.null,reference_type.not.in.(${PAYROLL_REFERENCE_TYPES.join(',')})`
}

/** The catalogue as this person's AI has it: what is not theirs is not there. */
export function within(catalogue: Catalogue, scope: Scope): Catalogue {
  if (!scope.tabs) return catalogue
  const names = new Set(scope.tabs.flatMap(id => TAB_DATA[id] ?? []))
  const open = (name: string) => names.has(name) && (scope.payroll || !NAMES_WHO_IS_PAID.test(name)) && (scope.history || !WHOLE_HISTORY.has(name))
  return {
    tables: catalogue.tables.filter(t => open(t.name)),
    functions: catalogue.functions.filter(f => open(f.name)),
    enums: catalogue.enums,
  }
}

/** Names, brands, accounts and settings many pages look up: reading them through another page says nothing of this one. */
const LOOKED_UP = /^(comm_(brands|schemes|sub_departments|ranks|rank_defs)|directors|titles|title_levels|bank_accounts|bank_gl_codes|department_modes|team_directory|erp_.*|(att|lead)_config|lead_outlets|audit_changes|report_layouts|crm_my_can)$/

/** The other pages of theirs that read some of the same data — what taking this one off does not close. */
export function alsoReadOn(id: string, pages: readonly string[]): string[] {
  const mine = new Set((TAB_DATA[id] ?? []).filter(n => !LOOKED_UP.test(n)))
  return pages.filter(p => p !== id && (TAB_DATA[p] ?? []).some(n => mine.has(n)))
}

export function pageLabel(id: string): string {
  return TAB_BY_ID.get(id)?.label ?? id
}
