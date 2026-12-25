import { AREA_OF_TAB } from '@/lib/sub-department-reach'
import { PERMISSION_TABS, TAB_BY_ID } from '@/lib/permission-tabs'
import { storedTabsFrom, userTabs } from '@/lib/page-tabs'
import { actionsFromJson } from '@/lib/permission-actions'
import { PAYROLL_REFERENCE_TYPES } from '@/lib/payroll-vouchers'
import type { Catalogue } from './catalogue'
import type { Level } from './level'
import { TAB_DATA } from './page-data'

/**
 * What one person's AI reads (2026-12-24, the owner: "跟着他自己的 access，来定制化他自己的 MCP access"): the pages they open
 * themselves, less the ones taken off on Principal's view › AI Connector. A page is its tools (toolkit/), which narrow
 * their answers as the page does, and the tables and reports its screens read (`TAB_DATA`), which do not — on top of the
 * database's own answer, never instead of it.
 */

/** `ai_connector_mine()`'s answer (mig 20261224200000). */
export interface Mine {
  allowed: boolean
  /** False once their AI apps were signed out: the key itself lives up to an hour more. */
  connected: boolean
  /** Tabs taken off. */
  off: string[]
  /** Tools off for everybody's AI. */
  toolsOff: string[]
  /** The pages it may change something on, by tab. */
  changes: Readonly<Record<string, Level>>
  /** The main switch: off, nobody's AI changes anything. */
  changesOn: boolean
  /** The Revenue areas they reach every sub-department of. */
  whole: string[]
}

const levels = (v: unknown): Record<string, Level> =>
  Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter((e): e is [string, Level] => e[1] === 'normal' || e[1] === 'high'))
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** Anything but a clear yes is no. */
export function mineFrom(raw: unknown): Mine {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { allowed: r.allowed === true, connected: r.connected === true, off: strings(r.off), toolsOff: strings(r.tools_off), changes: levels(r.changes), changesOn: r.changes_on === true, whole: strings(r.whole) }
}

export interface Holder { permissions: readonly string[]; actions: unknown; tabs: unknown }

/** Every box of theirs (`hr.payroll.view`), as their pages ask them. */
export function heldBoxes(holder: Holder): string[] {
  // A Principal-kind account opens the Revenue app with no member keys, and CRM · Team by its cell: its boxes say so.
  return userTabs(storedTabsFrom(holder.tabs), actionsFromJson(holder.actions), holder.permissions)
}

/** The pages they open, in the catalogue's order. */
export function heldPages(holder: Holder): string[] {
  const held = new Set(heldBoxes(holder))
  return PERMISSION_TABS.filter(t => held.has(`${t.id}.view`)).map(t => t.id)
}

/**
 * Those whose tables and reports an AI may read as they stand. Not a Revenue page of somebody reaching only some
 * sub-departments: the page narrows its rows and so do its tools, the tables behind it do not.
 */
export function dataPages(holder: Holder, whole: readonly string[]): string[] {
  return heldPages(holder).filter(id => {
    const area = AREA_OF_TAB[id]
    return !!TAB_DATA[id] && (!area || area === 'crm' || whole.includes(area))
  })
}

export interface Scope {
  /** The pages whose tools it has; null = every page the account opens (Ultimate full access with nothing taken off). */
  pages: string[] | null
  /** The tabs whose tables and reports are read; null = everything the account can read (the same). */
  tabs: string[] | null
  /** Payroll shows person by person: the right the pages ask (canSeePayrollPayouts). */
  payroll: boolean
  /** The audit history, which holds every page they open: only with Audit Log among the tabs and nothing taken off. */
  history: boolean
}

export function scopeOf(mine: Mine, holder: Holder): Scope {
  const payroll = holder.permissions.includes('payroll_payouts') || holder.permissions.includes('hr_costing')
  if (mine.off.length === 0 && holder.permissions.includes('view_switch')) return { pages: null, tabs: null, payroll, history: true }
  const off = new Set(mine.off)
  const pages = heldPages(holder).filter(id => !off.has(id))
  const tabs = dataPages(holder, mine.whole).filter(id => !off.has(id))
  return { pages, tabs, payroll, history: off.size === 0 && tabs.some(id => id.endsWith('.audit_log')) }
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
