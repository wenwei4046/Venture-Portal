'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireAnyActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

/** The Ideation Bank's writes (mig 20261220180000): an idea written by Marketing · Create or Edit; changed and deleted by
 * whoever wrote it, or a manager — the database says which. */
export type IdeaDone = { ok: true } | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const client = async () => (await createClient()) as unknown as SupabaseClient

export async function saveMktIdea(id: string | null, idea: { title: string; note: string; link: string; sub: string | null }): Promise<IdeaDone> {
  await requireAnyActionOn('/marketing/ideas', ['marketing', 'create'], ['marketing', 'edit'])
  if (id !== null && !isId(id)) return { ok: false, reason: 'That idea is not there any more.' }
  const title = String(idea?.title ?? '').trim()
  if (!title) return { ok: false, reason: 'Give the idea a title.' }
  const sub = idea.sub || null
  if (sub !== null && !isId(sub)) return { ok: false, reason: 'That subsidiary is not there.' }
  const { error } = await (await client()).rpc('mkt_idea_save', { p_id: id, p_title: title, p_note: String(idea.note ?? ''), p_link: String(idea.link ?? ''), p_sub: sub })
  if (error) return { ok: false, reason: error.message?.trim() || 'The idea could not be saved. Please try again.' }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}

export async function deleteMktIdea(id: string): Promise<IdeaDone> {
  await requireAnyActionOn('/marketing/ideas', ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(id)) return { ok: false, reason: 'That idea is not there any more.' }
  const { error } = await (await client()).rpc('mkt_idea_delete', { p_id: id })
  if (error) return { ok: false, reason: error.message?.trim() || 'The idea could not be deleted. Please try again.' }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}
