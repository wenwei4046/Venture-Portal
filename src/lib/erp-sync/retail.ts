/**
 * A retail price list from the Houzs ERP — `POST /api/erp/v1/retail-prices`, contract §14 (2026-12-24).
 *
 * What a 2990's Home customer pays: each SKU's selling price (a sofa module's per seat height), the POS's sofa sets, and
 * the add-ons. Company 2 only, and RETAIL only — Loo asked for the price, not the cost, which sits in the next column over
 * there. So the delivery is rebuilt here from the names below and nothing else reaches the database: a cost sent by mistake
 * is dropped, never stored. `ingest_erp_retail_prices` (mig 20261224110000) owns every write.
 */

import { isRow, type Row } from './contract'

/** 2990's Home in the ERP. */
export const RETAIL_COMPANY = 2
export const RETAIL_MAX = 10_000

export interface RetailDelivery {
  companyId: number
  snapshotAt: string
  products: Row[]
  combos: Row[]
  fabric: Row[]
  extras: Row[]
}

export type RetailParse =
  | { ok: true; delivery: RetailDelivery; unreadable: number }
  | { ok: false; error: string }

const pick = (row: Row, keys: readonly string[]): Row =>
  Object.fromEntries(keys.filter((k) => row[k] !== undefined && row[k] !== null).map((k) => [k, row[k]]))

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : [])
/** A set's slots, each the modules that may fill it: [["2A(LHF)","2A(RHF)"],["L(RHF)"]]. */
const slots = (v: unknown): string[][] =>
  Array.isArray(v) ? v.map((s) => (Array.isArray(s) ? s : [s]).filter((m): m is string => typeof m === 'string')).filter((s) => s.length > 0) : []
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

export function parseRetailDelivery(body: unknown): RetailParse {
  if (!isRow(body)) return { ok: false, error: 'a price list is one JSON object' }
  if (Number(body.companyId) !== RETAIL_COMPANY) return { ok: false, error: `companyId must be ${RETAIL_COMPANY} (2990's Home)` }
  if (typeof body.snapshotAt !== 'string' || Number.isNaN(Date.parse(body.snapshotAt))) return { ok: false, error: 'snapshotAt must be a time' }
  if (!Array.isArray(body.products) || body.products.length === 0) return { ok: false, error: 'products must be a list with something in it' }
  if (!Array.isArray(body.combos)) return { ok: false, error: 'combos must be a list' }
  if (body.products.length > RETAIL_MAX || body.combos.length > RETAIL_MAX) {
    return { ok: false, error: `at most ${RETAIL_MAX.toLocaleString('en')} products and as many combos in one delivery` }
  }
  const products = rows(body.products).filter((p) => text(p.code)).map((p) => ({
    ...pick(p, ['id', 'code', 'name', 'category', 'baseModel', 'modelId', 'size', 'onSale', 'priceSen']),
    seatPrices: rows(p.seatPrices).map((s) => pick(s, ['height', 'tier', 'priceSen'])),
  }))
  if (products.length === 0) return { ok: false, error: 'no product has a code' }
  const combos = rows(body.combos).filter((c) => text(c.id)).map((c) => ({
    ...pick(c, ['id', 'baseModel', 'label', 'tier', 'effectiveFrom', 'pricesSen']), modules: slots(c.modules),
  }))
  return {
    ok: true,
    unreadable: body.products.length - products.length + (body.combos.length - combos.length),
    delivery: {
      companyId: RETAIL_COMPANY, snapshotAt: body.snapshotAt, products, combos,
      fabric: rows(body.fabric).map((f) => pick(f, ['on', 'ref', 'tier', 'priceSen'])),
      extras: rows(body.extras).map((f) => pick(f, ['group', 'label', 'when', 'priceSen'])),
    },
  }
}
