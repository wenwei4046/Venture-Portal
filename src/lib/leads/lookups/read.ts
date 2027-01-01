import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { catalogueOf, type Catalogue } from './catalogue'
import { TOOLS, type Source, type ToolId } from './list'
import { readsOf } from './tools'

/**
 * What was read last of each brand, by this running copy of the app. Every time it is asked for, the database is asked under the
 * caller's own session whether it still stands: whoever may not read it is refused, and one that changed is read whole again.
 */
const kept = new Map<string, Catalogue>()

export type CatalogueRead = { ok: true; cat: Catalogue } | { ok: false; code: string }
export async function catalogueFor(client: SupabaseClient, brandId: string): Promise<CatalogueRead> {
  const had = kept.get(brandId)
  const { data, error } = await client.rpc('lead_ai_catalogue', { p_brand: brandId, p_known: had?.v ?? null })
  if (error) return { ok: false, code: error.code ?? '' }
  if (had && (data as { same?: boolean } | null)?.same) return { ok: true, cat: had }
  const cat = catalogueOf(data)
  if (!cat) return { ok: false, code: '' }
  kept.set(brandId, cat)
  return { ok: true, cat }
}

/** Where each tool reads for a brand, and how new that is — for AI Agent › Tools. null: it could not be read, or not by this person. */
export async function toolReads(client: SupabaseClient, brandId: string): Promise<Record<ToolId, Source[]> | null> {
  const r = await catalogueFor(client, brandId)
  return r.ok ? (Object.fromEntries(TOOLS.map(t => [t.id, readsOf(r.cat, t.id)])) as Record<ToolId, Source[]>) : null
}
