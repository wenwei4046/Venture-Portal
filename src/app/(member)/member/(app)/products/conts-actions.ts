'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { requireProductList, requireProductListEdit } from '@/lib/member/product-access'
import { contsSkuRows } from '@/lib/conts/erp'
import type { ContsBoard, ContsBoardFilter, ContsFilter, ContsOverview, ContsOwnItem, ContsPage, ContsPatch } from '@/lib/conts/sku'

/**
 * Product List › IR SKU Master (2026-12-23): The Conts ERP's SKUs as IR sells them. The database asks Product List · View /
 * Edit again in every function (mig 20261223110500). A sync is pulled a page at a time by the browser, so no single request
 * runs long: start, each page, finish; the hourly cron runs the same by itself (lib/conts/auto-sync.ts). It writes the mirror alone — never a switch, a category or a typed price.
 */
type Outcome<T> = { ok: true; data: T } | { ok: false; error: string }
const PAGE = 50
const CARDS = 60

const client = async () => (await createClient()) as unknown as SupabaseClient

async function call<T>(name: string, args: Record<string, unknown>, fallback: string): Promise<Outcome<T>> {
  const { data, error } = await (await client()).rpc(name, args)
  if (!error) return { ok: true, data: data as T }
  console.error('[conts sku]', name, error.code, error.message)
  // The functions' own refusals are written for the reader; anything else is not.
  return { ok: false, error: ['42501', '22023', 'PT409'].includes(error.code) ? error.message : fallback }
}

export async function contsOverview(): Promise<Outcome<ContsOverview>> {
  await requireProductList()
  return call('conts_sku_overview', {}, 'The SKU list could not be read.')
}

export async function contsSkuPage(filter: ContsFilter, offset: number): Promise<Outcome<ContsPage>> {
  await requireProductList()
  return call('conts_sku_page', { p: filter, p_offset: Math.max(0, Math.floor(offset) || 0), p_limit: PAGE }, 'The SKU list could not be read.')
}

/** Modular's cards from `offset` on, 60 at a time, or `limit` (at most 300) when an open board is read again. */
export async function contsBoard(filter: ContsBoardFilter, offset: number, limit = CARDS): Promise<Outcome<ContsBoard>> {
  await requireProductList()
  return call('conts_sku_board', { p: filter, p_offset: Math.max(0, Math.floor(offset) || 0), p_limit: Math.min(300, Math.max(1, Math.floor(limit) || CARDS)) }, 'The items could not be read.')
}

/** The SKUs named, or with `codes` null every one the filters keep. */
export async function setContsSkus(codes: string[] | null, filter: ContsFilter | null, patch: ContsPatch): Promise<Outcome<number>> {
  await requireProductListEdit()
  if (codes && (codes.length === 0 || codes.length > 5000)) return { ok: false, error: 'Pick the SKUs first.' }
  return call('conts_sku_set', { p_codes: codes, p_filter: codes ? null : filter, p_patch: patch }, 'The change was not saved. Try again.')
}

/** IR's own prices, confirmed together; a null price follows the ERP again. All are saved or none. */
export async function setContsPrices(rows: { code: string; price: number | null }[]): Promise<Outcome<number>> {
  await requireProductListEdit()
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) return { ok: false, error: 'Change 1 to 500 prices at a time.' }
  return call('conts_sku_prices', { p_rows: rows }, 'The prices were not saved. Try again.')
}

/** Adds an item of IR's own, or changes the words of one; its code back. The ERP is never told. */
export async function saveContsOwn(item: ContsOwnItem, isNew: boolean): Promise<Outcome<string>> {
  await requireProductListEdit()
  return call('conts_sku_own_save', { p: item, p_new: isNew }, 'The item was not saved. Try again.')
}

/** Takes an item of IR's own off the list for good. An ERP SKU is refused. */
export async function removeContsOwn(code: string): Promise<Outcome<null>> {
  await requireProductListEdit()
  return call('conts_sku_own_remove', { p_code: code }, 'The item was not deleted. Try again.')
}

/** When the list last changed, from the ERP or here: an open page asks this and reads again only when it moved. */
export async function contsVersion(): Promise<Outcome<string | null>> {
  await requireProductList()
  return call('conts_sku_version', {}, 'The SKU list could not be read.')
}

export async function switchConts(scope: 'group' | 'category' | 'model', key: string, on: boolean): Promise<Outcome<null>> {
  await requireProductListEdit()
  return call('conts_sku_switch', { p_scope: scope, p_key: key, p_on: on }, 'The switch was not saved. Try again.')
}

export async function startContsSync(): Promise<Outcome<string>> {
  await requireProductListEdit()
  return call('conts_sku_sync_start', {}, 'The update could not start. Try again.')
}

/** One page of the ERP's list, after the code `after`; `next` is where the following one starts, null at the end. */
export async function syncContsPage(run: string, after: string | null): Promise<Outcome<{ count: number; next: string | null }>> {
  await requireProductListEdit()
  let page: Awaited<ReturnType<typeof contsSkuRows>>
  try {
    page = await contsSkuRows(after)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'The Conts ERP did not answer. Try again.' }
  }
  const { rows, next } = page
  if (!rows.length) return { ok: true, data: { count: 0, next: null } }
  const kept = await call<number>('conts_sku_ingest', { p_run: run, p_rows: rows }, 'The SKUs could not be saved. Update again.')
  return kept.ok ? { ok: true, data: { count: kept.data, next } } : kept
}

export async function finishContsSync(run: string): Promise<Outcome<{ total: number; gone: number }>> {
  await requireProductListEdit()
  return call('conts_sku_sync_finish', { p_run: run }, 'The update could not finish. Update again.')
}
