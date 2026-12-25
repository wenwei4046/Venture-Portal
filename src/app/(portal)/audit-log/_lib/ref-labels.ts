import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { REF_SOURCES, refKey, refsWanted, type RefKind } from '@/lib/audit/refs'
import type { AuditChange } from '@/lib/audit/changes'
import { fetchByKeys } from '@/lib/paginate'

/**
 * The names behind the ids on a page of changes, read with the reader's own
 * session: one query per kind of row, all at once. A name the reader may not
 * read (RLS, or a table they hold no grant on) simply stays a short id.
 */
export async function loadRefLabels(supabase: SupabaseClient, changes: readonly AuditChange[]): Promise<Map<string, string>> {
  const labels = new Map<string, string>()
  const wanted = refsWanted(changes)
  await Promise.all(
    [...wanted].map(async ([kind, ids]) => {
      const source = REF_SOURCES[kind]
      try {
        const rows = await fetchByKeys(
          [...ids],
          chunk => supabase.from(source.table).select(source.select).in(source.key, chunk),
          `audit names (${kind})`,
        )
        // A select string built at runtime: supabase-js cannot type the rows.
        for (const row of rows as unknown as Record<string, unknown>[]) {
          const id = row[source.key]
          const label = source.label(row)
          if (typeof id === 'string' && label) labels.set(refKey(kind, id), label)
        }
      } catch {
        // Not readable by this reader: the id stands.
      }
    }),
  )
  return labels
}

/** The records somebody names by a number or a name, and the columns that say it. */
const BY_NAME: Readonly<Partial<Record<RefKind, readonly string[]>>> = {
  voucher: ['voucher_no'],
  invoice: ['invoice_no'],
  entry: ['entry_no'],
  order: ['order_no'],
  staff: ['employee_code', 'employee_name'],
  company: ['short_code', 'name'],
  director: ['code', 'name'],
  department: ['name'],
  title: ['name'],
  template: ['name'],
}
/** A document's number says which kind it is. */
const NUMBERED: ReadonlyArray<[RegExp, RefKind]> = [[/^hv-(pv|or)-/i, 'voucher'], [/^hv-inv-/i, 'invoice'], [/^j[ev]-/i, 'entry']]

export interface NamedRecord { table: string; key: string; name: string }

/**
 * The records of these words, a few of each kind — what the page's *History* link names by its key (an AI's
 * change_history, lib/mcp/toolkit/principal.ts). Under the reader's own session: one they may not read is not found.
 */
export async function findRecords(supabase: SupabaseClient, words: string): Promise<NamedRecord[]> {
  const wanted = words.trim()
  const numbered = NUMBERED.find(([shape]) => shape.test(wanted))?.[1]
  // `_` stands for any one character, itself too: nothing typed can end the quotes it goes out in.
  const pattern = `%${wanted.replace(/[%_\\"]/g, '_')}%`
  const found = await Promise.all(
    Object.entries(BY_NAME).filter(([kind]) => !numbered || kind === numbered).map(async ([kind, columns]) => {
      const source = REF_SOURCES[kind as RefKind]
      const { data } = await supabase.from(source.table).select(source.select).or(columns.map(c => `${c}.ilike."${pattern}"`).join(',')).limit(10)
      return ((data ?? []) as unknown as Record<string, unknown>[]).map(row => ({ table: source.table, key: String(row[source.key]), name: source.label(row) }))
    }),
  )
  return found.flat()
}
