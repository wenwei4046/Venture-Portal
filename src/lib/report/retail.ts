// 2990's products as one list (2026-12-24, Loo): what each costs a customer, how many were sold, and its story. The prices are
// the Houzs ERP's selling prices, the stories the 2990 POS's; the units are counted from the orders the screen already holds.
import type { StoryContent } from '@/lib/pos-sync/stories'
import { catOf, tidyName, venueKey, type ErpCat, type ErpLine, type ErpOrder, type Showroom } from './erp-sales'

/** One SKU as `report_products_read` hands it: c code, k category, m model, bm base model, sz size, p its price or s a price per seat height. */
export interface RetailSku { c: string; n: string; k: string; m?: string; bm?: string; id?: string; mod?: string; sz?: string; on: boolean; p?: number; s?: { h: string; t: string | null; p: number }[] }
export interface RetailCombo { bm: string; l?: string; mods: string[][]; p: Record<string, number> }
export interface RetailStory { id: string; name: string; cat: string; series: number | null; price: number | null; content: StoryContent; media: string | null; at: string | null }
export interface Retail2990 {
  skus: RetailSku[]
  combos: RetailCombo[]
  addons: { fabric: { on: string | null; ref: string | null; tier: string | null; price: number }[]; extras: { group: string | null; label: string | null; when: string | null; price: number }[] } | null
  pricesAt: string | null
  stories: RetailStory[]
}

/** A SKU inside its product: its price, or a price per seat height, and how many were sold. */
export interface ProductSku { code: string; label: string; on: boolean; prices: { at: string; rm: number }[]; units: number }
export interface ProductRow {
  key: string; cat: ErpCat; name: string; on: boolean
  /** What it starts at and goes up to; a sofa's are its sets', where it has any. Null = the ERP has no price. */
  from: number | null; to: number | null
  units: number; orders: number; amt: number
  skus: ProductSku[]; combos: { label: string; prices: { at: string; rm: number }[] }[]; story: RetailStory | null
}

const nameOf = (cat: ErpCat, x: { m?: string; n?: string; c: string }) => tidyName((cat === 'Accessory' ? x.n || x.m : x.m || x.n) || x.c)
const keyOf = (cat: ErpCat, name: string) => cat + '|' + name.toUpperCase()
const byHeight = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at, 'en', { numeric: true })

/** The price a customer pays at each seat height: PRICE_1's, the fabric the POS starts from; another tier's only where there is no PRICE_1. */
export function seatPrices(s: RetailSku['s']): { at: string; rm: number }[] {
  const by = new Map<string, { t: string | null; p: number }>()
  for (const x of s ?? []) { const had = by.get(x.h); if (!had || (had.t !== 'PRICE_1' && (x.t ?? '9') < (had.t ?? '9'))) by.set(x.h, x) }
  return [...by].map(([at, x]) => ({ at, rm: x.p })).sort(byHeight)
}

/**
 * How many of a product one order bought. A sofa is keyed as its modules, so it counts as many sofas as its scarcest module:
 * 2A + 1NA + 1NA + L is one, two of each is two. Anything else is the quantity on its lines.
 */
export function unitsOf(cat: ErpCat, lines: ErpLine[]): number {
  if (cat !== 'Sofa') return lines.reduce((t, l) => t + l.q, 0)
  const by = new Map<string, number>()
  for (const l of lines) by.set(l.c, (by.get(l.c) ?? 0) + l.q)
  return Math.max(1, Math.floor(Math.min(...by.values())))
}

export function productRows(R: Retail2990 | null, orders: ErpOrder[], w: { from: string; to: string; venue: string; rooms: Showroom[] }): ProductRow[] {
  const rows = new Map<string, ProductRow & { bms: Set<string>; ids: Set<string> }>()
  const row = (cat: ErpCat, name: string) => {
    const key = keyOf(cat, name)
    const r = rows.get(key) ?? { key, cat, name, on: false, from: null, to: null, units: 0, orders: 0, amt: 0, skus: [], combos: [], story: null, bms: new Set<string>(), ids: new Set<string>() }
    rows.set(key, r)
    return r
  }
  const sku = new Map<string, ProductSku>()
  for (const s of R?.skus ?? []) {
    const cat = catOf({ g: '', c: s.c, q: 0, a: 0, k: s.k })
    if (!cat) continue
    const r = row(cat, nameOf(cat, s))
    if (s.bm) r.bms.add(s.bm.toUpperCase())
    if (s.id) r.ids.add(s.id)
    r.on ||= s.on
    const one: ProductSku = { code: s.c, label: s.mod || s.sz || s.c, on: s.on, prices: s.s?.length ? seatPrices(s.s) : s.p ? [{ at: '', rm: s.p }] : [], units: 0 }
    r.skus.push(one)
    sku.set(s.c, one)
  }

  const room = new Set(w.rooms.map((r) => r.id))
  for (const o of orders) {
    if (o.day < w.from || o.day > w.to) continue
    if (w.venue !== 'all' && (w.venue === 'fairs' ? room.has(venueKey(o.venue)) : venueKey(o.venue) !== w.venue)) continue
    const mine = new Map<string, { cat: ErpCat; name: string; lines: ErpLine[] }>()
    for (const l of o.lines) {
      const cat = catOf(l)
      if (!cat || !(l.q > 0) || (cat === 'Accessory' && !(l.a > 0))) continue // a free gift was not sold
      const name = nameOf(cat, l), key = keyOf(cat, name)
      const g = mine.get(key) ?? { cat, name, lines: [] }
      g.lines.push(l)
      mine.set(key, g)
    }
    for (const g of mine.values()) {
      const r = row(g.cat, g.name)
      r.orders++
      r.units += unitsOf(g.cat, g.lines)
      for (const l of g.lines) { r.amt += l.a; const s = sku.get(l.c); if (s) s.units += l.q }
    }
  }

  return [...rows.values()].map(({ bms, ids, ...r }) => {
    const combos = (R?.combos ?? []).filter((c) => bms.has(c.bm.toUpperCase())).map((c) => ({
      label: c.l || c.mods.map((s) => s[0]).join(' + '), prices: Object.entries(c.p).map(([at, rm]) => ({ at, rm })).sort(byHeight),
    }))
    const live = r.skus.filter((s) => s.on)
    const all = (r.cat === 'Sofa' && combos.length ? combos : live.length ? live : r.skus).flatMap((x) => x.prices.map((p) => p.rm))
    return { ...r, combos: r.cat === 'Sofa' ? combos : [], from: all.length ? Math.min(...all) : null, to: all.length ? Math.max(...all) : null,
      story: R?.stories.find((s) => ids.has(s.id)) ?? null }
  }).filter((r) => r.on || r.units > 0 || r.story).sort((a, b) => b.units - a.units || b.amt - a.amt || a.name.localeCompare(b.name))
}
