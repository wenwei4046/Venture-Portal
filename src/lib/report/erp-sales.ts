// 2990 Sales: what 2990's Home sold, from its ERP orders (2026-12-13, the owner: "包含销售量，购买的产品的分析客户喜欢的产品").
// Pure, and knows nothing of the report's screens: the Marketing View is to show the same figures.

import type { Retail2990 } from './retail'

/** A line as `report_erp_read` hands it: kept fields + the catalogue's category (k), model (m), module (mod), size (sz). */
export interface ErpLine {
  g: string; c: string; n?: string; q: number; a: number; f?: string; fl?: string; sh?: string
  /** The upgrades picked on it ("Sofa Full Fabric", "Latex Seat"); their price is inside `a`. */
  up?: string[]
  k?: string; m?: string; mod?: string; sz?: string
}
export interface ErpOrder {
  id: string; day: string; venue: string | null; state: string | null; by: string | null; total: number; /** the ERP's fabric add-on, inside the sofas' price */ fab?: number; lines: ErpLine[]
}
export interface ErpSales {
  orders: ErpOrder[]
  /** Orders the ERP sent before the report kept them: not in the figures until sent again. */
  missing: number
  lastAt: string | null
  /** The retail prices and product stories; absent until their migration, or when they could not be read. */
  shop?: Retail2990
}

/**
 * The first day a showroom's sales are its ERP orders, its Google Sheet's before it (2026-12-15, the owner: "以前都抓sheet, 但从现在
 * 开始抓erp 的数据", "用 ERP 总额"): every 2990 order dated from this day on is in; earlier ones have gaps.
 */
export const ERP_FROM = '2026-12-14'

export type ErpCat = 'Sofa' | 'Mattress' | 'Bed frame' | 'Dining' | 'Accessory'
export const ERP_CATS: readonly ErpCat[] = ['Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory']

const DAY = 86400000
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ms = (d: string) => Date.parse(d + 'T00:00:00Z')
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const label = (d: string) => Number(d.slice(8)) + ' ' + MON[Number(d.slice(5, 7)) - 1]

/** "KABBIN" and "Boaat" read alike; a code ("5159") and short names with digits stay as they are. */
export function tidyName(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return /\d/.test(t) || t !== t.toUpperCase() ? t : t.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
}

export function catOf(l: ErpLine): ErpCat | null {
  const k = (l.k || l.g || '').toUpperCase().replace(/[^A-Z]/g, '')
  return k === 'SOFA' ? 'Sofa' : k === 'MATTRESS' ? 'Mattress' : k === 'BEDFRAME' ? 'Bed frame' : k === 'DINING' ? 'Dining'
    : k === 'ACCESSORY' || k === 'FABRICACCESSORY' ? 'Accessory' : null
}

export interface Bought { cat: ErpCat; name: string; amt: number; layout: string; size: string; fabrics: string[]; seats: string[] }

/**
 * What one order bought, one entry a product. A sofa is keyed as several modules with the price on one of them, a dining
 * set as top, legs and chairs: each is one product. A free accessory (a lucky-draw pillow) says nothing about taste.
 */
export function boughtIn(o: ErpOrder): Bought[] {
  const by = new Map<string, Bought & { mods: string[] }>()
  for (const l of o.lines) {
    const cat = catOf(l)
    if (!cat || !(l.q > 0)) continue
    const name = cat === 'Dining' ? 'Dining set' : tidyName(cat === 'Accessory' ? l.n || l.m || l.c : l.m || l.n || l.c)
    const key = cat + '|' + name
    const b = by.get(key) ?? { cat, name, amt: 0, layout: '', size: '', fabrics: [], seats: [], mods: [] }
    b.amt += l.a
    if (cat === 'Sofa' && l.mod) for (let i = 0; i < Math.min(l.q, 9); i++) b.mods.push(l.mod.replace(/\((?:LHF|RHF)\)$/i, ''))
    if (l.sz && !b.size) b.size = l.sz
    if (cat === 'Sofa' && l.f) {
      const f = l.f + (l.fl && l.fl.length > l.f.length ? ' ' + l.fl.slice(l.f.length).replace(/\bBE-\d+\b/, '').replace(/\s+/g, ' ').trim() : '')
      if (!b.fabrics.some((x) => x.split(' ')[0] === f.split(' ')[0])) b.fabrics.push(f.trim())
    }
    if (cat === 'Sofa' && l.sh && !b.seats.includes(l.sh)) b.seats.push(l.sh)
    by.set(key, b)
  }
  return [...by.values()].filter((b) => b.cat !== 'Accessory' || b.amt > 0).map(({ mods, ...b }) => ({ ...b, layout: mods.sort().join(' + ') }))
}

/** A product however it is written: the sheet's "[2990's] Mattress - Arrus F" is the ERP's ARRUS-FIRM mattress. */
const partKey = (s: string) => s.replace(/\[[^\]]*\]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/firm$/, 'f').replace(/soft$/, 's')
/** What was bought together, as one key: a sheet row's products, whatever their order. */
export const productKey = (products: string) => [...new Set(products.split(',').map(partKey).filter(Boolean))].sort().join('+')
/** An order's products as a showroom's sheet lists them, in the sheet's own wording (`rows`: its product cells) where it has one. */
export function asSheetProducts(o: ErpOrder, rows: string[]): { product: string; goods: number } {
  const said = new Map<string, string>()
  for (const r of rows) for (const p of r.split(',').map((x) => x.trim()).filter(Boolean)) if (!said.has(partKey(p))) said.set(partKey(p), p)
  const product = boughtIn(o).map((b) => {
    const t = "[2990's] " + (b.cat === 'Dining' ? b.name : (b.cat === 'Bed frame' ? 'Bedframe' : b.cat) + ' - ' + b.name)
    return said.get(partKey(t)) ?? t
  }).join(', ')
  return { product, goods: o.lines.reduce((t, l) => t + (catOf(l) ? l.a : 0), 0) }
}

export interface Ranked { name: string; sub: string; orders: number; amt: number; share: number }

function rank(items: { key: string; name: string; sub?: string; amt?: number }[], of: number, top: number): Ranked[] {
  const m = new Map<string, Ranked>()
  for (const i of items) {
    const r = m.get(i.key) ?? { name: i.name, sub: i.sub ?? '', orders: 0, amt: 0, share: 0 }
    r.orders++; r.amt += i.amt ?? 0
    m.set(i.key, r)
  }
  return [...m.values()].map((r) => ({ ...r, share: of ? r.orders / of : 0 })).sort((a, b) => b.orders - a.orders || b.amt - a.amt || a.name.localeCompare(b.name)).slice(0, top)
}

/** A charge that is no product, by what it is for: the ERP's own service codes first, its wording for one it has no code for. */
export type FeeKind = 'Delivery' | 'Transport' | 'Disposal' | 'Other services'
export function feeOf(l: ErpLine): FeeKind {
  const t = (l.c + ' ' + (l.n ?? '')).toUpperCase()
  return /DISPOS/.test(t) ? 'Disposal' : /DELIVER/.test(t) ? 'Delivery' : /TRANS/.test(t) ? 'Transport' : 'Other services'
}

export const venueKey = (v: string | null) => (v ?? '').replace(/\s+/g, ' ').trim().toUpperCase()

/** A showroom of the report: the ERP writes its name as the order's place. Any other place is a fair. */
export interface Showroom { id: string; name: string; color: string }
/** The showrooms 2990's Home sold at, of the report's own. */
export const erpShowrooms = (D: ErpSales, rooms: { name: string; color: string }[]): Showroom[] => {
  const at = new Set(D.orders.map((o) => venueKey(o.venue)))
  return rooms.map((r) => ({ id: venueKey(r.name), name: r.name, color: r.color })).filter((r) => at.has(r.id))
}

/** The figures for the days `from`–`to` (both counted), at one place, at every fair ('fairs': no showroom) or all ('all'). */
export function erpView(D: ErpSales, w: { from: string; to: string; venue: string; cat: ErpCat | 'all'; rooms?: Showroom[] }) {
  const rooms = new Map((w.rooms ?? []).map((r) => [r.id, r.name]))
  const days = Math.round((ms(w.to) - ms(w.from)) / DAY) + 1
  const pTo = iso(ms(w.from) - DAY), pFrom = iso(ms(w.from) - days * DAY)
  const at = (o: ErpOrder) => w.venue === 'all' || (w.venue === 'fairs' ? !rooms.has(venueKey(o.venue)) : venueKey(o.venue) === w.venue)
  const inR = (o: ErpOrder, a: string, b: string) => o.day >= a && o.day <= b
  const here = D.orders.filter(at)
  const cur = here.filter((o) => inR(o, w.from, w.to)), prv = here.filter((o) => inR(o, pFrom, pTo))
  const sum = (L: ErpOrder[]) => L.reduce((t, o) => t + o.total, 0)
  // Only a period the data reaches back to is compared.
  const first = here.reduce((m, o) => (o.day < m ? o.day : m), '9999')
  const chg = (a: number, b: number) => (first <= pFrom && b > 0 ? (a - b) / b : null)
  const svc = (L: ErpOrder[]) => L.reduce((t, o) => t + o.lines.reduce((s, l) => s + (catOf(l) ? 0 : l.a), 0), 0)
  const S = sum(cur), pS = sum(prv), n = cur.length, pn = prv.length

  const bought = cur.map((o) => ({ o, items: boughtIn(o) }))
  const flat = bought.flatMap((x) => x.items)
  const sofas = flat.filter((b) => b.cat === 'Sofa')
  const inCat = flat.filter((b) => w.cat === 'all' || b.cat === w.cat)

  const pairs = bought.flatMap(({ items }) => {
    const I = items.map((i) => i.name).sort()
    return I.flatMap((a, i) => I.slice(i + 1).map((b) => ({ key: a + '|' + b, name: a + ' + ' + b })))
  })

  // Bars: a day each to 14 days, a week to 14 weeks, else a month.
  const unit = days <= 14 ? 'day' : days <= 98 ? 'week' : 'month'
  const bars: { label: string; title: string; amt: number; orders: number }[] = []
  for (let a = w.from; a <= w.to;) {
    const end = unit === 'day' ? a : unit === 'week' ? iso(ms(a) + 6 * DAY) : iso(Date.UTC(Number(a.slice(0, 4)), Number(a.slice(5, 7)), 0))
    const b = end > w.to ? w.to : end
    const L = cur.filter((o) => inR(o, a, b))
    bars.push({ label: unit === 'month' ? MON[Number(a.slice(5, 7)) - 1] : label(a), title: a === b ? label(a) : label(a) + ' – ' + label(b), amt: sum(L), orders: L.length })
    a = iso(ms(b) + DAY)
  }

  const group = (f: (o: ErpOrder) => string) => {
    const m = new Map<string, { name: string; orders: number; amt: number }>()
    for (const o of cur) { const k = f(o); const r = m.get(k) ?? { name: k, orders: 0, amt: 0 }; r.orders++; r.amt += o.total; m.set(k, r) }
    return [...m.values()].map((r) => ({ ...r, share: n ? r.orders / n : 0 })).sort((a, b) => b.amt - a.amt)
  }
  const names = new Map<string, string>()
  for (const o of D.orders) if (venueKey(o.venue) && !names.has(venueKey(o.venue))) names.set(venueKey(o.venue), rooms.get(venueKey(o.venue)) ?? tidyName(venueKey(o.venue)))

  return {
    unit, days, orders: n, sales: S, aov: n ? S / n : 0, services: svc(cur),
    chg: { sales: chg(S, pS), orders: chg(n, pn), aov: chg(n ? S / n : 0, pn ? pS / pn : 0) },
    bars,
    fees: (['Delivery', 'Transport', 'Disposal', 'Other services'] as const).map((name) => {
      const L = cur.map((o) => o.lines.filter((l) => !catOf(l) && l.a !== 0 && feeOf(l) === name)).filter((x) => x.length)
      return { name: name as string, orders: L.length, amt: L.flat().reduce((t, l) => t + l.a, 0), share: n ? L.length / n : 0 }
    }).filter((f) => f.orders),
    fabricAddon: cur.reduce((t, o) => t + (o.fab ?? 0), 0),
    // An order counts an upgrade once, however many of the sofa's modules carry it.
    upgrades: rank(cur.flatMap((o) => [...new Set(o.lines.flatMap((l) => l.up ?? []))].map((u) => ({ key: u, name: u }))), n, 8),
    cats: ERP_CATS.map((c) => {
      const L = flat.filter((b) => b.cat === c)
      return { name: c, orders: bought.filter((x) => x.items.some((i) => i.cat === c)).length, amt: L.reduce((t, b) => t + b.amt, 0) }
    }).filter((c) => c.orders),
    products: rank(inCat.map((b) => ({ key: b.cat + '|' + b.name, name: b.name, sub: b.cat, amt: b.amt })), n, 10),
    layouts: rank(sofas.filter((b) => b.layout).map((b) => ({ key: b.layout, name: b.layout, amt: b.amt })), sofas.length, 8),
    sizes: rank(flat.filter((b) => b.size && (b.cat === 'Mattress' || b.cat === 'Bed frame')).map((b) => ({ key: b.size, name: b.size, amt: b.amt })), flat.filter((b) => b.cat === 'Mattress' || b.cat === 'Bed frame').length, 6),
    fabrics: rank(sofas.flatMap((b) => b.fabrics.map((f) => ({ key: f.split(' ')[0], name: f }))), sofas.length, 8),
    seats: rank(sofas.flatMap((b) => b.seats.map((x) => ({ key: x, name: 'Seat ' + x.replace(/"$/, '') + '"' }))), sofas.length, 6),
    pairs: rank(pairs, n, 6).filter((p) => p.orders > 1),
    states: group((o) => o.state ?? 'Not recorded').slice(0, 8),
    venueRows: group((o) => names.get(venueKey(o.venue)) ?? 'Not recorded'),
    staff: cur.some((o) => o.by) ? group((o) => o.by ?? 'Not recorded').slice(0, 10) : [],
    fairs: [...names.entries()].filter(([id]) => !rooms.has(id)).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  }
}
export type ErpView = ReturnType<typeof erpView>
