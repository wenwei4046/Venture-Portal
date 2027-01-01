import { isHiddenField } from './hide'
import type { PortalTool } from './tool'

/** What `ai_connector_catalogue()` answers (mig 20261224090000): names, never a row. */
export interface CatalogueTable {
  name: string
  about: string | null
  columns: { name: string; type: string }[] | null
}
export interface CatalogueFunction {
  name: string
  about: string | null
  returns_rows: boolean
  args: { name: string | null; type: string; required: boolean }[]
}
export interface Catalogue {
  tables: CatalogueTable[]
  functions: CatalogueFunction[]
  enums: Record<string, string[]>
}

/**
 * Never offered: who else somebody is (`view_as_*` answers as another person), the readers of NRICs and account numbers,
 * signatures, the public links' own functions, what two colleagues write to each other, a product as its writers have it — its
 * drafts, the facts kept from customers, the homes nobody put in use: `marketing_product_story` reads what may be told —, the
 * deliveries its photos come from, with their orders' numbers, and the permission helpers, which answer about the caller and say nothing.
 */
const KEPT_BACK = /^(view_as_|guest_link|mkt_chat_|mkt_product$|mkt_product_list$|mkt_delivery_|crm_rest$|finance_requests_waiting$|push_|current_|has_|may_|approver_may|ai_connector_|_)|private_fields|signature/

/**
 * The catalogue as the agent sees it: what is kept back is not there at all. `reports`: the functions the pages ask, the
 * only ones offered; `readOn`: the pages that read a name, said where the database describes nothing.
 */
export function offered(raw: Catalogue, reports: ReadonlySet<string>, readOn: ReadonlyMap<string, readonly string[]>): Catalogue {
  const said = <T extends { name: string; about: string | null }>(x: T): T => {
    const pages = readOn.get(x.name)
    return x.about || !pages?.length ? x : { ...x, about: `Read on ${pages.join(', ')}.` }
  }
  return {
    tables: raw.tables.filter(t => !KEPT_BACK.test(t.name) && t.columns?.length).map(said),
    // A function with an unnamed argument cannot be called by name.
    functions: raw.functions.filter(f => !KEPT_BACK.test(f.name) && reports.has(f.name) && f.args.every(a => a.name)).map(said),
    enums: raw.enums,
  }
}

// "P&L" is a word people type.
const words = (text: string) => text.toLowerCase().replace(/p\s*&\s*l/g, 'pnl').split(/[^a-z0-9]+/).filter(Boolean)

/** Names (then descriptions, then columns) holding the words asked for, the best first — a tool before the data behind it. */
export function findData(catalogue: Catalogue, query: string, tools: ReadonlyArray<Pick<PortalTool, 'name' | 'title' | 'area' | 'about' | 'also' | 'input'>> = [], limit = 40) {
  // "invoices" finds `invoice_lines`.
  const wanted = words(query).map(w => (w.length > 3 ? w.replace(/s$/, '') : w))
  const score = (name: string, about: string | null, fields: string[]) =>
    wanted.reduce((sum, w) => sum + (name.includes(w) ? 5 : 0) + (about?.toLowerCase().includes(w) ? 2 : 0) + (fields.some(f => f.includes(w)) ? 1 : 0), 0)
  const named = (t: (typeof tools)[number]) => {
    const own = score(`${t.name} ${t.title.toLowerCase()} ${t.also}`, `${t.area} ${t.about}`, Object.keys(t.input))
    return own ? own + 4 : 0
  }
  const entries = [
    ...tools.map(t => ({
      kind: 'tool' as const, name: t.name, about: t.about as string | null,
      args: Object.entries(t.input).map(([name, f]) => `${name}${f.required ? '' : '?'}`) as string[] | undefined,
      score: named(t),
    })),
    ...catalogue.functions.map(f => ({
      kind: 'report' as const, name: f.name, about: f.about,
      args: f.args.map(a => `${a.name}${a.required ? '' : '?'}: ${a.type}`) as string[] | undefined,
      score: score(f.name, f.about, f.args.map(a => a.name ?? '')),
    })),
    ...catalogue.tables.map(t => ({
      kind: 'table' as const, name: t.name, about: t.about,
      args: undefined,
      score: score(t.name, t.about, (t.columns ?? []).map(c => c.name)),
    })),
  ]
  const hits = wanted.length ? entries.filter(e => e.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)) : entries
  return {
    found: hits.length,
    shown: Math.min(hits.length, limit),
    items: hits.slice(0, limit).map(({ kind, name, about, args }) => ({ kind, name, about: about?.slice(0, 240) ?? undefined, args })),
  }
}

export function describeData(catalogue: Catalogue, name: string) {
  const table = catalogue.tables.find(t => t.name === name)
  const functions = catalogue.functions.filter(f => f.name === name)
  if (!table && functions.length === 0) return null
  return {
    table: table && {
      name: table.name,
      about: table.about,
      columns: (table.columns ?? []).map(c => ({
        ...c,
        ...(catalogue.enums[c.type] ? { values: catalogue.enums[c.type] } : {}),
        ...(isHiddenField(c.name) ? { hidden: true } : {}),
      })),
    },
    reports: functions.length ? functions : undefined,
  }
}

/** A list as PostgreSQL writes an array. */
export const arrayLiteral = (values: readonly unknown[]): string =>
  `{${values.map(v => (v === null || v === undefined ? 'NULL' : `"${String(v).replace(/(["\\])/g, '\\$1')}"`)).join(',')}}`

/**
 * An argument as PostgREST reads it in an address — a report is always called by GET. By its declared type: an array type
 * is a PostgreSQL array literal, json stays JSON, everything else is its text.
 */
export function encodeArg(value: unknown, type: string): string {
  if (type.endsWith('[]')) {
    if (!Array.isArray(value)) throw new Error(`Give a list for a ${type}.`)
    return arrayLiteral(value)
  }
  if (type === 'json' || type === 'jsonb') return JSON.stringify(value)
  if (typeof value === 'object') throw new Error(`Give one value for a ${type}.`)
  return String(value)
}
