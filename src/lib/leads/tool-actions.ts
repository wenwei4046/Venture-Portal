'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { LeadOutcome } from './actions'
import { catalogueFor } from './lookups/read'
import { toolOf, type Answer } from './lookups/list'
import { look } from './lookups/tools'

/**
 * AI Agent › Tools › Look it up (2027-01-02): one look-up as the AI would make it, for the brand on the page and the General info cards it
 * is not kept from. It reads and nothing else; nothing of it is kept.
 */
export async function tryTool(brandId: string, tool: string, input: Record<string, string | number>, infoOff: string[] = []): Promise<LeadOutcome<{ answer: Answer; ms: number }>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const t = toolOf(tool)
  if (!t) return { ok: false, reason: 'There is no such tool.' }
  const r = await catalogueFor((await createClient()) as unknown as SupabaseClient, brandId)
  if (!r.ok) {
    return { ok: false, reason: r.code === '42501' ? 'Lead View needs the right permission for that.' : r.code === 'PGRST202' || r.code === '42883' ? 'Lead View’s database is not set up yet.' : 'The products could not be read. Please try again.' }
  }
  const from = performance.now(), off = new Set(infoOff)
  const answer = look({ ...r.cat, info: { ...r.cat.info, cards: r.cat.info.cards.filter(c => !off.has(c.id)) } }, t.id, input)
  return { ok: true, data: { answer, ms: Math.round(performance.now() - from) } }
}
