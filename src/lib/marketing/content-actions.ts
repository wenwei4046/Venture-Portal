'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireAnyActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { isKind, type ContentDraft } from './contents'

/** The Content Tracker's writes (mig 20261220240000): Marketing · Create or Edit; deleted by whoever added it, or a
 * manager — the database says which. */
export type ContentDone = { ok: true } | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const client = async () => (await createClient()) as unknown as SupabaseClient
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export async function saveMktContent(id: string | null, rev: number, c: ContentDraft): Promise<ContentDone> {
  await requireAnyActionOn('/marketing/content', ['marketing', 'create'], ['marketing', 'edit'])
  if (id !== null && !isId(id)) return { ok: false, reason: 'That content is not there any more.' }
  if (!isKind(c?.kind)) return { ok: false, reason: 'Pick what kind of content it is.' }
  if (!str(c.title).trim()) return { ok: false, reason: 'Give the content a name.' }
  if ((c.sub && !isId(c.sub)) || (c.owner && !isId(c.owner)) || !Array.isArray(c.tasks) || !c.tasks.every(isId)) return { ok: false, reason: 'Pick the brand, owner and tasks from the lists.' }
  if (c.day && !/^\d{4}-\d\d-\d\d$/.test(c.day)) return { ok: false, reason: 'Pick the date again.' }
  const { error } = await (await client()).rpc('mkt_content_save', {
    p_id: id, p_rev: Number.isInteger(rev) ? rev : 0,
    p_c: {
      kind: c.kind, title: str(c.title), sub: c.sub || null, campaign: str(c.campaign), owner: c.owner || null, brief: str(c.brief), refs: str(c.refs),
      script: str(c.script), stage: str(c.stage), status: str(c.status), files: str(c.files), day: c.day || null, postLink: str(c.postLink), tasks: c.tasks,
    },
  })
  if (error) return { ok: false, reason: error.message?.trim() || 'It could not be saved. Please try again.' }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}

export async function deleteMktContent(id: string): Promise<ContentDone> {
  await requireAnyActionOn('/marketing/content', ['marketing', 'create'], ['marketing', 'edit'])
  if (!isId(id)) return { ok: false, reason: 'That content is not there any more.' }
  const { error } = await (await client()).rpc('mkt_content_delete', { p_id: id })
  if (error) return { ok: false, reason: error.message?.trim() || 'It could not be deleted. Please try again.' }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}
