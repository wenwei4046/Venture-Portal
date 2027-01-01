/**
 * A retail price list from the Houzs ERP — `POST /api/erp/v1/retail-prices`, contract §15 (2026-12-24).
 *
 * What a 2990's Home customer pays: each SKU's selling price (a sofa module's per seat height), the POS's sofa sets, and
 * the add-ons. Company 2 only, and RETAIL only — Loo asked for the price, not the cost, which sits in the next column over
 * there. So the delivery is rebuilt here from the names below and nothing else reaches the database: a cost sent by mistake
 * is dropped, never stored. `ingest_erp_retail_prices` (mig 20261224120000) owns every write.
 *
 * Since 2027-01-01 (mig 20270101193000) a list may also say what each SKU and set costs at every price level, each fabric's
 * level, the promotions, the delivery fee and what an order may add — for Lead View's AI Agent. Each of these is optional,
 * and one a list leaves out is none: the ERP takes a part back by not sending it.
 */

import { isRow, type Row } from './contract'

/** 2990's Home in the ERP. */
export const RETAIL_COMPANY = 2
export const RETAIL_MAX = 10_000
/** The largest list taken in (the platform itself stops at 4.5 MB); the real one is about 0.4 MB. */
export const RETAIL_MAX_BYTES = 4_000_000
/** The POS's price levels, Price 1 to Price 6: two of fabric, then half leather, half thick leather, full leather, full thick leather. */
export const PRICE_LEVELS = ['PRICE_1', 'PRICE_2', 'PRICE_3', 'PRICE_HTL', 'PRICE_4', 'PRICE_FTL'] as const
/** What the answer says was kept of each newer part — always all of them, so that the ERP can hold them against what it sent. */
export const NONE_KEPT = { levelPrices: 0, comboLevelPrices: 0, fabrics: 0, promotions: 0, deliveryRules: 0, orderAddOns: 0 } as const

export interface RetailDelivery {
  companyId: number
  snapshotAt: string
  products: Row[]
  combos: Row[]
  fabric: Row[]
  extras: Row[]
  fabrics: Row[]
  promotions: Row[]
  delivery: Row | null
  orderAddOns: Row[]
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
/** {level: {height: sen}}: the six levels and their numbers, nothing beside them. */
const perLevel = (v: unknown): Row => isRow(v)
  ? Object.fromEntries(PRICE_LEVELS.flatMap((l) => { const at = v[l]; return isRow(at) ? [[l, Object.fromEntries(Object.entries(at).filter(([, sen]) => typeof sen === 'number'))]] : [] }))
  : {}
/** What a promotion or a delivery rule is about: a kind, a model, some of its sizes or compartments, a sofa set, a gift. */
const about = (v: unknown): Row[] => rows(v).map((i) => ({
  ...pick(i, ['category', 'modelId', 'model', 'comboId', 'baseModel', 'code', 'name']),
  ...(Array.isArray(i.sizes) ? { sizes: i.sizes.filter(text) } : {}), ...(Array.isArray(i.compartments) ? { compartments: i.compartments.filter(text) } : {}),
  ...(Array.isArray(i.modules) ? { modules: slots(i.modules) } : {}),
}))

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
    levelPrices: rows(p.levelPrices).map((s) => pick(s, ['height', 'level', 'priceSen', 'pwpPriceSen'])),
  }))
  if (products.length === 0) return { ok: false, error: 'no product has a code' }
  const combos = rows(body.combos).filter((c) => text(c.id)).map((c) => ({
    ...pick(c, ['id', 'baseModel', 'label', 'tier', 'effectiveFrom', 'pricesSen', 'pickOrder']), modules: slots(c.modules),
    levelPricesSen: perLevel(c.levelPricesSen), levelPwpPricesSen: perLevel(c.levelPwpPricesSen), includes: rows(c.includes).map((i) => pick(i, ['modelId', 'model', 'qty'])),
  }))
  const fee = isRow(body.delivery) ? body.delivery : null
  return {
    ok: true,
    unreadable: body.products.length - products.length + (body.combos.length - combos.length),
    delivery: {
      companyId: RETAIL_COMPANY, snapshotAt: body.snapshotAt, products, combos,
      fabric: rows(body.fabric).map((f) => pick(f, ['on', 'ref', 'tier', 'priceSen'])),
      extras: rows(body.extras).map((f) => pick(f, ['group', 'label', 'when', 'priceSen'])),
      fabrics: rows(body.fabrics).map((f) => pick(f, ['series', 'code', 'name', 'active', 'sofaLevel', 'bedframeLevel', 'sofaAddOn', 'bedframeAddOn'])),
      promotions: rows(body.promotions).map((p) => ({ ...pick(p, ['id', 'name', 'type', 'active', 'qty']), buy: about(p.buy), get: about(p.get) })),
      delivery: fee && { ...pick(fee, ['baseSen', 'crossCategorySen']), rules: rows(fee.rules).map((r) => ({ ...pick(r, ['label', 'feeSen', 'crossCategorySen']), on: about(r.on) })) },
      orderAddOns: rows(body.orderAddOns).map((a) => pick(a, ['id', 'name', 'about', 'priceSen', 'per', 'freeFloors'])),
    },
  }
}

/** What was kept, in words for the feed's log: the newer parts only where the list had them. */
export function retailKept(result: Row): string {
  const n = (k: keyof typeof NONE_KEPT, words: string) => (Number(result[k]) > 0 ? [`${Number(result[k]).toLocaleString('en')} ${words}`] : [])
  return [`${String(result.products)} products (${String(result.priced)} priced)`, `${String(result.combos)} sofa sets`,
    ...n('levelPrices', 'level prices'), ...n('comboLevelPrices', 'set prices by level'), ...n('fabrics', 'fabrics'), ...n('promotions', 'promotions'),
    ...n('deliveryRules', 'delivery rules'), ...n('orderAddOns', 'order add-ons')].join(', ')
}
