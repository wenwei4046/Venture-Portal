import 'server-only'
import { cache } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { viewingAsSomebody } from '@/lib/view-as-person'

/** How Marketing writes the signed-in person's own name. */
export interface OwnName {
  /** The name everybody reads on what they do: the preferred one, else the first name. */
  called: string | null
  /** What People says they want to be called (Preferred Name), when it says so: the menu then writes that, not the full name. */
  preferred: string | null
}
const NOTHING: OwnName = { called: null, preferred: null }

/**
 * One's own name as the database writes it on a task, a comment, minutes (`mkt_me_called()`, 2026-12-28 — Loo's live test, his B10:
 * "我的名字有三种写法 … 请统一"), for the places a page writes it by itself: the menu, My Space and minutes of somebody who is not on the
 * team. Nothing while the portal is viewing as somebody — the database would answer for the login that looks — and nothing when it could
 * not be asked: the login's own name stands there then. Once per request.
 */
export const readOwnName = cache(async (): Promise<OwnName> => {
  if (await viewingAsSomebody()) return NOTHING
  // Marketing's functions are not in the generated types.
  const db = (await createClient()) as unknown as SupabaseClient
  const { data, error } = await db.rpc('mkt_me_called')
  if (error || !data || typeof data !== 'object') return NOTHING
  const { called, preferred } = data as Record<string, unknown>
  const name = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  return { called: name(called), preferred: name(preferred) }
})
