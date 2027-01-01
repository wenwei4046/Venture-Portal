'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { Counts, DeliveryTab, Press } from './deliveries'
import { homeFromRow, type Home, type HomeFacts } from './stories'

/**
 * Marketing › Product › From deliveries (2027-01-01, mig 20270101210000), Marketing · Edit's: a photo a driver took is put in use, not used, taken down or deleted; or, of one in
 * use, what is known of the home is put right, or it is pinned. The database decides what a press does (`mkt_delivery_press`) and lets nothing but the version made for customers be in use. A refusal answers
 * in words (production masks a thrown message); `stale`: somebody pressed on that photo meanwhile. Nothing is read again by it: the page has its answer, and the menu's number
 * comes with it.
 */
/** The customers' version of a photo, where it lies in the bucket. */
export interface MadeHome { id: string; path: string; preview?: string; name?: string }
/** `place`: which of its product's homes it was, from 0, where it is put back. `edit`: what stood for the photo where *Use* was pressed — changed by somebody else since, it is
 * refused. */
export type HomePress = Partial<MadeHome> & { facts?: HomeFacts; say?: string; place?: number; edit?: string | null; pin?: boolean }
export type PressDone = { ok: true; n: Counts; stands: 'use' | 'no' | null; home: Home | null; was: { home: Home; place: number } | null } | { ok: false; reason: string; stale?: true }

const client = async () => (await createClient()) as unknown as SupabaseClient
const UNSAVED = 'It could not be saved. Please try again.'
const isRow = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const HOME_KEYS = ['id', 'path', 'preview', 'name', 'facts', 'say', 'place', 'edit', 'pin'] as const

/** `key`: for *Use* the product it is put in use for; else the one its row is of, '' where the ERP names none. `seen`: as it stood where it was pressed on. */
export async function pressMktDelivery(photo: string, what: Press | 'facts' | 'pin', key: string, home: HomePress | null, seen: DeliveryTab): Promise<PressDone> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const db = await client()
  const sent = isRow(home) ? Object.fromEntries(HOME_KEYS.flatMap(k => (home[k] === undefined ? [] : [[k, home[k]]]))) : null
  const { data, error } = await db.rpc('mkt_delivery_press', { p_photo: String(photo), p_do: String(what), p_key: String(key), p_home: sent, p_seen: String(seen) })
  if (error || !isRow(data)) return { ok: false, reason: error?.message?.trim() || UNSAVED, ...(error?.code === 'PT409' ? { stale: true as const } : {}) }
  // What its product shows customers changed: the public copies follow once the answer has gone back.
  if (data.copy === true && typeof data.key === 'string') { const k = data.key; after(async () => { await (await import('./story-copies')).syncProductPhotos(db, k) }) }
  const was = isRow(data.was) ? { home: homeFromRow(data.was), place: Number(data.was.place) || 0 } : null
  return { ok: true, n: data.n as Counts, stands: data.stands === 'use' || data.stands === 'no' ? data.stands : null, home: isRow(data.home) ? homeFromRow(data.home) : null, was }
}

/** The file a photo that is not in use was changed to by hand, just put into the bucket — null: the driver's own again. `was`: what stood for it where it was changed. */
export async function editMktDelivery(photo: string, path: string | null, was: string | null): Promise<{ ok: true } | { ok: false; reason: string; stale?: true }> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const { error } = await (await client()).rpc('mkt_delivery_edit', { p_photo: String(photo), p_path: path === null ? null : String(path), p_was: was === null ? null : String(was) })
  return error ? { ok: false, reason: error.message?.trim() || UNSAVED, ...(error.code === 'PT409' ? { stale: true as const } : {}) } : { ok: true }
}
