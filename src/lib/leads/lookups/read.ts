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

/** The version kept of a brand: what the database is asked to compare with. */
export const knownOf = (brandId: string): string | null => kept.get(brandId)?.v ?? null
/** What the database answered, taken in: the one kept where nothing changed, else the new one. null: it cannot be read. */
export function takeIn(brandId: string, raw: unknown): Catalogue | null {
  const had = kept.get(brandId)
  if (had && (raw as { same?: boolean } | null)?.same) return had
  const cat = catalogueOf(raw)
  if (cat) kept.set(brandId, cat)
  return cat
}

export type CatalogueRead = { ok: true; cat: Catalogue } | { ok: false; code: string }
export async function catalogueFor(client: SupabaseClient, brandId: string): Promise<CatalogueRead> {
  const { data, error } = await client.rpc('lead_ai_catalogue', { p_brand: brandId, p_known: knownOf(brandId) })
  if (error) return { ok: false, code: error.code ?? '' }
  const cat = takeIn(brandId, data)
  return cat ? { ok: true, cat } : { ok: false, code: '' }
}

/** Where each tool reads for a brand, and how new that is — for AI Agent › Tools. */
export const sourcesOf = (cat: Catalogue) => Object.fromEntries(TOOLS.map(t => [t.id, readsOf(cat, t.id)])) as Record<ToolId, Source[]>
