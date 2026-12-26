import type { SupabaseClient } from '@supabase/supabase-js'
import { coHistory, pageFromRow, type CoChange, type LibAsk, type LibPage } from '@/lib/marketing/library'
import { createClient } from '@/lib/supabase/client'

// What the Library reads from the browser, on the person's own session: the files of the next folder, the next two hundred,
// a search's. Never a Server Action — those wait for one another (speed.md).

/** mkt_lib_list; null when it could not be read. */
export async function readList(ask: LibAsk): Promise<LibPage | null> {
  try {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_lib_list', { p_ask: ask })
    return error ? null : pageFromRow(data)
  } catch {
    return null
  }
}

/** Who changed a company's page, and what (audit_changes: what the reader's own permissions open). */
export async function readHistory(code: string): Promise<CoChange[] | null> {
  try {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('audit_changes', { p_tables: ['mkt_subsidiaries'], p_row: code, p_limit: 40 })
    return error ? null : coHistory(data)
  } catch {
    return null
  }
}
