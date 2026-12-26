'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { Done } from './actions'
import { heard } from './heard'
import { packsFromRow, type Pack } from './packs'

/**
 * Builder › Product's writes (Marketing View v2, 2026-12-27 — note 17, mig 20261227100000), all Marketing · Manage: a product kept as it
 * is typed, saved, copied, its changes taken back, deleted. Each asks its gate here and its cell again in the database, and answers a
 * refusal in words (production masks a thrown message).
 */
const PAGE = '/marketing/products'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const GONE = 'That product is not there any more.'
const AGAIN = 'Reload the page and try again.'
const words = (error: { message?: string } | null, fallback: string) => error?.message?.trim() || fallback
const client = async () => (await createClient()) as unknown as SupabaseClient
const one = async (db: SupabaseClient, id: string): Promise<Pack | null> => packsFromRow((await db.rpc('mkt_products')).data).find(p => p.id === id) ?? null

export interface PackPatch { name?: string; groups?: unknown; price?: number | null; kind?: string }

/** A product made (`rev` null, under the id its page calls it by), or what changed of its draft kept, on the count it was read at: one
 * somebody changed since is not written over. With `publish`, Save: on Billing's list from then on. `key` is this save's own: asked again
 * with it, for want of an answer, it is done once. */
export async function saveMktPack(id: string, rev: number | null, patch: PackPatch, publish: boolean, key: string): Promise<Done<{ rev: number; version: number; name: string }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: GONE }
  if ((rev !== null && !Number.isInteger(rev)) || !isId(key)) return { ok: false, reason: AGAIN }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, reason: 'Nothing to save.' }
  const { data, error } = await (await client()).rpc('mkt_pack_save', { p_id: id, p_rev: rev, p_patch: patch, p_publish: publish === true, p_key: key })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'It could not be saved. Please try again.') }
  // A draft is this page's alone; what is saved is Billing's and New Task's too.
  if (publish) revalidatePath('/marketing', 'layout')
  else revalidatePath(PAGE)
  const r = (data ?? {}) as { rev?: number; version?: number; name?: string }
  return { ok: true, rev: Number(r.rev ?? 1), version: Number(r.version ?? 0), name: String(r.name ?? '') }
}

/** A copy of one as its draft stands, with what the page does not show, under the id the page calls it by. */
export async function copyMktPack(id: string, to: string): Promise<Done<{ pack: Pack | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id) || !isId(to)) return { ok: false, reason: GONE }
  const db = await client()
  const { error } = await db.rpc('mkt_pack_copy', { p_id: id, p_new: to })
  heard(error)
  if (error) return { ok: false, reason: words(error, 'It could not be copied. Please try again.') }
  revalidatePath(PAGE)
  return { ok: true, pack: await one(db, to) }
}

/** What was changed since it was last saved, taken back; the product as it then stands. */
export async function undoMktPack(id: string, rev: number): Promise<Done<{ pack: Pack | null }>> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: GONE }
  if (!Number.isInteger(rev)) return { ok: false, reason: AGAIN }
  const db = await client()
  const { error } = await db.rpc('mkt_pack_undo', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'It could not be taken back. Please try again.') }
  revalidatePath(PAGE)
  return { ok: true, pack: await one(db, id) }
}

/** Off Billing's list and out of draft quotations; the versions something was sold on stay (mkt_product_delete). */
export async function deleteMktPack(id: string, rev: number): Promise<Done> {
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: GONE }
  if (!Number.isInteger(rev)) return { ok: false, reason: AGAIN }
  const { error } = await (await client()).rpc('mkt_product_delete', { p_id: id, p_rev: rev })
  if (error) return { ok: false, reason: words(error, 'It could not be deleted. Please try again.') }
  revalidatePath('/marketing', 'layout')
  return { ok: true }
}
