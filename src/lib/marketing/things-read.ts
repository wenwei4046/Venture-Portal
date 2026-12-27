import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { thingsFromRows, type Thing, type ThingKind } from './things'

/** What may be attached, by what was typed of it (`mkt_find`, mig 20261228014500), read on the person's own session from the browser as the
 * chat and the comments are. Null when it cannot be. */
export async function findThings(q: string, kind: ThingKind | null): Promise<Thing[] | null> {
  try {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_find', { p_q: q, p_kind: kind })
    return error ? null : thingsFromRows(data)
  } catch {
    return null
  }
}
