import 'server-only'
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AgentMore } from '../agent'
import type { Persona } from '../ai'
import type { Catalogue } from '../lookups/catalogue'
import { knownOf, takeIn } from '../lookups/read'
import type { Gap } from './check'
import type { Lists, Spend } from './lists'
import type { Part } from './versions'

/**
 * The AI Agent's two doors to the database (2027-01-02, mig 20270102150000): everything a reply needs in one read — the brand's rules, its
 * products where they changed since this running copy read them, what was spent — and everything that came of it in one write.
 */
export interface Opened { persona: Persona; more: AgentMore; cat: Catalogue | null; spend: Spend; known: Record<string, number>; lists: Lists | null; version: { id: number; part: Part; no: number; body: unknown } | null }
export async function openAgent(client: SupabaseClient, brandId: string, { lists = false, version = null }: { lists?: boolean; version?: number | null } = {}): Promise<{ ok: true; data: Opened } | { ok: false; code: string }> {
  const { data, error } = await client.rpc('lead_ai_open', { p_brand: brandId, p_known: knownOf(brandId), p_lists: lists, p_version: version })
  if (error) return { ok: false, code: error.code ?? '' }
  const { catalogue, ...rest } = data as Omit<Opened, 'cat'> & { catalogue: unknown }
  return { ok: true, data: { ...rest, cat: catalogue ? takeIn(brandId, catalogue) : null } }
}

const hashOf = (body: object) => createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16)
/** The versions as they are sent: by their hash, and whole only where the database has not seen one. */
export const versionsSent = (parts: Record<Part, object>, known: Record<string, number>) =>
  (Object.entries(parts) as Array<[Part, object]>).map(([part, body]) => { const hash = hashOf(body); return { part, hash, ...(hash in known ? {} : { body }) } })
export const sameVersion = (a: object, b: object) => hashOf(a) === hashOf(b)

export async function keep(client: SupabaseClient, brandId: string, data: { turn?: object; versions?: object[]; gaps?: Gap[]; ticked?: Array<{ id: number; on: boolean }> }): Promise<{ ok: true; turn: number | null; versions: Partial<Record<Part, number>> } | { ok: false; code: string; words: string }> {
  const { data: kept, error } = await client.rpc('lead_ai_keep', { p_brand: brandId, p_data: data })
  if (error) return { ok: false, code: error.code ?? '', words: error.message }
  return { ok: true, ...(kept as { turn: number | null; versions: Partial<Record<Part, number>> }) }
}
