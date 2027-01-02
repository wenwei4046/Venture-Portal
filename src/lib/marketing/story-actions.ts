'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import {
  brandOf, groupsFromRow, productFromRow, rowFromRow, seriesFromRow, shopFromRow, warrantiesFromRow, type NameGroup, type ProductDoc, type ProductRow, type Series, type Warranties,
} from './stories'
import { fabricsFromRow, type FabricBook, type Fabrics } from './fabrics'
import type { ProductPatch, SeriesPatch, WarrantyFields } from './story-edit'
import { rowsOf } from './board'

/**
 * The writes of Marketing's products (Marketing View v2, 2026-12-27 — note 15, mig 20261227110000), all Marketing · Edit's: a
 * product's story, spec, photos and homes, only the parts that changed, on the version they were read; products put in a
 * series; a series; a product typed here; the names an item is offered, the warranty of a kind. No price: 2990's are its POS's alone. Nothing is sent to the
 * POS: it asks (api/pos/v1/products), and a tablet reads the photos of what is published from the public copies made here
 * (story-copies.ts). The photo its catalogue shows the Houzs ERP asks for (api/erp/v1/product-photos). A refusal answers in words
 * (production masks a thrown message) — `bad`: a part of what was sent is not taken, sent again it would not be either; `lost`: the
 * photo that is not there —; a change made on a version somebody has moved on from answers with how it stands now.
 *
 * What is typed is kept without the page being read again: it stands on the screen already, and a window opened on it later
 * reads it itself (components/mkt/product/store.ts). What changes the list — a product or a series made, deleted, moved, a name
 * offered — has the router's own copy of the page read again.
 */
const PAGE = '/marketing/product'
export type StoryDone = { ok: true; doc: ProductDoc } | { ok: false; reason: string; fresh?: ProductDoc; bad?: boolean; lost?: string }
export type SeriesDone = { ok: true; series: Series } | { ok: false; reason: string; fresh?: Series; bad?: boolean }
export type FabricsDone = { ok: true; fabrics: Fabrics } | { ok: false; reason: string; fresh?: Fabrics; bad?: boolean }
export type WarrantyDone = { ok: true; warranty: Warranties } | { ok: false; reason: string; fresh?: Warranties; bad?: boolean }
export type StoryAnswer = { ok: true } | { ok: false; reason: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const client = async () => (await createClient()) as unknown as SupabaseClient
const words = (error: { message?: string } | null, fallback: string) => error?.message?.trim() || fallback
/** The keys a write has, whatever else was sent. */
const only = <K extends string>(sent: unknown, keys: readonly K[]): Record<string, unknown> =>
  Object.fromEntries(keys.flatMap(k => { const v = (sent as Record<string, unknown> | null)?.[k]; return v === undefined ? [] : [[k, v]] }))

const UNSAVED = 'It could not be saved. Please try again.'
const GONE = 'That product is not there any more.'
const NO_SERIES = 'That series is not there any more.'
/** What is wrong with it: the thing itself is there no more (`gone`) — or a part of what was sent is not taken: a series deleted
 * meanwhile, a photo that is not there any more. */
const refusal = (error: { code?: string; message?: string; details?: string } | null, gone: string) => ({
  ok: false as const, reason: words(error, UNSAVED),
  ...(error?.code === '22023' || (error?.code === 'P0002' && error.message !== gone) ? { bad: true } : {}), ...(isId(error?.details) ? { lost: error.details } : {}),
})
const PRODUCT_KEYS = ['telling', 'name', 'kind', 'on', 'series', 'photos', 'homes', 'hero', 'items', 'secs', 'rows', 'off', 'homesOn', 'posPhoto'] as const
/** Published, or back to a draft; `out`: the series it stood in for whoever pressed Publish, '' for none. */
const pubOf = (live: unknown) => (live === '' || isId(live) ? { pub: true, out: live } : typeof live === 'boolean' ? { pub: live } : {})

/** What changed of one product. `seen`: the POS's story its writer had in front of him, where it tells one. `leaving`: its
 * page is left — the page's own copy the router keeps is read again with it; while one writes, nothing is drawn again. */
export async function saveMktProduct(brand: string, key: string, rev: number, patch: ProductPatch, seen: string | null, leaving = false): Promise<StoryDone> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  if (!b || !isId(key) || !Number.isInteger(rev)) return { ok: false, reason: GONE }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_save', { p_brand: b.code, p_key: key, p_rev: rev, p_patch: { ...only(patch, PRODUCT_KEYS), ...pubOf(patch?.live), ...(seen ? { pos: seen } : {}) } })
  if (error?.code === 'PT409') {
    const now = await db.rpc('mkt_product', { p_brand: b.code, p_key: key })
    return { ok: false, reason: words(error, UNSAVED), fresh: productFromRow(now.data) ?? undefined }
  }
  const doc = error ? null : productFromRow(data)
  if (!doc) return refusal(error, GONE)
  if (leaving || (rev === 0 && doc.typed)) revalidatePath(PAGE)
  // Published — '' is a series too: none —: its managers' notice goes to their phones (mkt_product_tell).
  if (pubOf(patch?.live).pub) (await import('@/lib/push/outbox')).pushSoon()
  // Its public photos are not those it shows: copied, or taken away, once the answer has gone back.
  if ((data as { copy?: unknown }).copy === true) after(async () => { await (await import('./story-copies')).syncProductPhotos(db, key) })
  return { ok: true, doc }
}

/** Products into a series, or into none; Undo puts each back where it was. */
export async function putMktProducts(brand: string, moves: readonly { key: string; series: string | null }[]): Promise<{ ok: true; rows: ProductRow[] } | { ok: false; reason: string }> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  const list = (Array.isArray(moves) ? moves : []).filter(m => isId(m?.key) && (m.series === null || isId(m.series))).map(m => ({ key: m.key, series: m.series }))
  if (!b || !list.length) return { ok: false, reason: 'Pick the products.' }
  const { data, error } = await (await client()).rpc('mkt_product_put', { p_brand: b.code, p_moves: list })
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  revalidatePath(PAGE)
  return { ok: true, rows: rowsOf(data).map(rowFromRow) }
}

/** One typed here, taken off its list; put back within the hour (the page offers it for six seconds). */
export async function dropMktProduct(brand: string, key: string, back = false): Promise<StoryAnswer> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  if (!b || !isId(key)) return { ok: false, reason: GONE }
  const { error } = await (await client()).rpc('mkt_product_drop', { p_brand: b.code, p_key: key, p_back: back === true })
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  revalidatePath(PAGE)
  return { ok: true }
}

/** A series: a new one (`rev` 0) with the id its window gave it, or what changed of one. */
export async function saveMktSeries(brand: string, id: string, rev: number, patch: SeriesPatch): Promise<SeriesDone> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  if (!b || !isId(id) || !Number.isInteger(rev)) return { ok: false, reason: NO_SERIES }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_series_save', { p_brand: b.code, p_id: id, p_rev: rev, p_patch: only(patch, ['name', 'text', 'tone', 'feat']) })
  if (error?.code === 'PT409') {
    const now = await db.rpc('mkt_product_list', { p_brand: b.code })
    return { ok: false, reason: words(error, UNSAVED), fresh: shopFromRow(now.data).series.find(s => s.id === id) }
  }
  if (error || !data) return refusal(error, NO_SERIES)
  if (rev === 0) revalidatePath(PAGE)
  return { ok: true, series: seriesFromRow(data as Record<string, unknown>) }
}

/** A series made here, deleted — its products are in none then —, and put back within the hour, its products with it. */
export async function dropMktSeries(id: string, back = false): Promise<StoryAnswer> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  if (!isId(id)) return { ok: false, reason: NO_SERIES }
  const { error } = await (await client()).rpc('mkt_product_series_drop', { p_id: id, p_back: back === true })
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  revalidatePath(PAGE)
  return { ok: true }
}

/** A name an item is offered, for every product of a kind: put on the list, or taken off it. */
export async function nameMktItem(brand: string, kind: string, name: string, on: boolean): Promise<{ ok: true; names: NameGroup[] } | { ok: false; reason: string }> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  if (!b || typeof kind !== 'string' || typeof name !== 'string') return { ok: false, reason: UNSAVED }
  const { data, error } = await (await client()).rpc('mkt_product_name', { p_brand: b.code, p_kind: kind, p_name: name, p_on: on === true })
  if (error) return { ok: false, reason: words(error, UNSAVED) }
  revalidatePath(PAGE)
  return { ok: true, names: groupsFromRow(data) }
}

/** What a brand's fabrics can do, each series written once: only those that changed, on the count they were read at. */
export async function saveMktFabrics(brand: string, rev: number, patch: FabricBook): Promise<FabricsDone> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  if (!b || !Number.isInteger(rev)) return { ok: false, reason: UNSAVED }
  const db = await client()
  const set = Object.fromEntries(Object.entries(patch ?? {}).map(([k, x]) => [k, { can: Object.fromEntries(Object.entries(x?.can ?? {}).filter(c => c[1])), note: String(x?.note ?? '') }]))
  const { data, error } = await db.rpc('mkt_product_fabric', { p_brand: b.code, p_rev: rev, p_set: set })
  if (error?.code === 'PT409') {
    const now = await db.rpc('mkt_product_list', { p_brand: b.code })
    return { ok: false, reason: words(error, UNSAVED), ...(now.error ? {} : { fresh: shopFromRow(now.data).fabrics }) }
  }
  if (error || !data) return refusal(error, UNSAVED)
  return { ok: true, fabrics: fabricsFromRow(data) }
}

/** What each kind of a brand's products is covered for, said by every one of them that says nothing else: only the kinds that changed,
 * on the count they were read at. No product is written on, and none is published by it. */
export async function saveMktWarranty(brand: string, rev: number, patch: WarrantyFields): Promise<WarrantyDone> {
  await requireActionOn('/marketing/product', 'marketing', 'edit')
  const b = brandOf(brand)
  if (!b || !Number.isInteger(rev)) return { ok: false, reason: UNSAVED }
  const db = await client()
  const { data, error } = await db.rpc('mkt_product_warranty', { p_brand: b.code, p_rev: rev, p_set: Object.fromEntries(Object.entries(patch ?? {}).filter(x => typeof x[1] === 'string')) })
  if (error?.code === 'PT409') {
    const now = await db.rpc('mkt_product_list', { p_brand: b.code })
    return { ok: false, reason: words(error, UNSAVED), ...(now.error ? {} : { fresh: shopFromRow(now.data).warranty }) }
  }
  if (error || !data) return refusal(error, UNSAVED)
  return { ok: true, warranty: warrantiesFromRow(data) }
}
