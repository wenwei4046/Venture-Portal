// Lead View › AI Agent › Tools (2027-01-01): what the tools look things up in — one brand's products, prices, stories and General info, as
// `lead_ai_catalogue` answers it (mig 20270102100000). Read whole when something in it changed, kept in between (read.ts). Pure.

import { rowsOf } from '@/lib/marketing/board'
import { fabricBook, type FabricBook } from '@/lib/marketing/fabrics'
import { fold, productFromRow, type ProductDoc } from '@/lib/marketing/stories'
import type { LeadInfo } from '../info'
import { SOFA_PRICE_TIERS, normalizeCompartmentCode, type PriceLevel } from './pos-pricing.mjs'

export type { PriceLevel }
/** Price 1 to Price 6, as the showroom says them: "Price 4" is the POS's PRICE_HTL. */
export const LEVELS: ReadonlyArray<{ level: PriceLevel; name: string; made: string; leather: boolean }> = [
  { level: 'PRICE_1', name: 'Price 1', made: 'value fabric', leather: false }, { level: 'PRICE_2', name: 'Price 2', made: 'ordinary fabric', leather: false },
  { level: 'PRICE_3', name: 'Price 3', made: 'half leather', leather: true }, { level: 'PRICE_HTL', name: 'Price 4', made: 'half leather, thick', leather: true },
  { level: 'PRICE_4', name: 'Price 5', made: 'full leather', leather: true }, { level: 'PRICE_FTL', name: 'Price 6', made: 'full leather, thick', leather: true },
]

export type AddOn = 'none' | 'A' | 'B'
/** One colour a product may be made in. Its code is the supplier's: never said. */
export interface Fabric { code: string; series: string; colour: string; sofa: PriceLevel; bed: PriceLevel; sofaAddOn: AddOn; bedAddOn: AddOn }
/** What a SKU costs, RM: at a seat size (`h`) and a level (`t`) where it has them, and at its PWP price (`w`). */
export interface Price { h: string | null; t: PriceLevel | null; p: number; w: number | null }
export interface Sku { code: string; model: string; name: string; size: string | null; prices: Price[] }
/** A sofa set: pieces sold together at one price, and the cushions that price covers and needs. `order`: the POS takes the lowest that fits. */
export interface SofaSet { id: string; base: string; slots: string[][]; prices: Partial<Record<PriceLevel, Record<string, number>>>; order: number; includes: Array<{ id: string; name: string; qty: number | null }> }
export interface About { id: string; kind: string; name: string; sizes: string[]; pieces: string[]; set: string; slots: string[][]; code: string }
export interface Promotion { id: string; name: string; type: 'pwp' | 'promo' | 'free_gift'; qty: number; buy: About[]; get: About[] }
export interface Extra { label: string; withCorner: boolean; divan: boolean; rm: number }
export interface Options {
  sizes: string[]; fabrics: string[]; pieces: string[]; specials: string[]; divan: string[]; thick: number | null
  /** May be ordered without an arm at each end; in two seat sizes at once; has cushions it cannot be ordered without. */
  armsOptional: boolean; mixed: boolean; needs: string[]
}
export interface Product {
  key: string; name: string; code: string | null; kind: string
  /** On in Modular: sold today. Off: no longer sold. */
  on: boolean
  options: Options
  /** What Marketing published of it; null: nothing. */
  doc: ProductDoc | null
  skus: Sku[]
  sets: SofaSet[]
}
export interface Amounts { A: number; B: number }
export interface DeliveryFee { base: number; second: number | null; rules: Array<{ on: About[]; fee: number | null; second: number | null }> }
export interface OrderAddOn { name: string; about: string; rm: number; per: string; freeFloors: number | null }
/** A campaign Marketing opened to customers, while it runs. `id` of a product as Marketing keeps it: `model:…`, `all`, `all:SOFA`, or none for a name typed. */
export interface Campaign { name: string; kind: string; theme: string; products: Array<{ id: string; name: string }>; from: string; until: string }
/** What an ad is about, as somebody confirmed it on Settings › Ads: all of one kind, or the products named. */
export interface Ad { id: string; name: string; kind: string; products: Array<{ key: string; name: string }> }
/** What Marketing wrote each kind is covered for, once for all of it (Marketing › Product › *Warranty*): told of a product with nothing
 * published too (2027-01-03). `own`: by key, those that do not go by it: somebody wrote one of their own, or took the row off. */
export interface KindWarranty { of: Record<string, string>; own: Set<string> }

export interface Catalogue {
  v: string
  brand: { id: string; name: string }
  /** Which product list is this brand's: the 2990 POS, Carres's own, or none yet. */
  list: '2990' | 'carres' | null
  today: string
  products: Product[]
  fabrics: Map<string, Fabric>
  /** What Marketing wrote each fabric series can do. */
  fabricCan: FabricBook
  /** What a fabric's add-on A or B comes to: on any sofa, on one with this piece, on this very product. `null`: nothing was said of it. */
  addOns: { sofa: Amounts; bed: Amounts; withPiece: Map<string, { A: number | null; B: number | null }>; ofModel: Map<string, { A: number | null; B: number | null }> }
  extras: Extra[]
  promotions: Promotion[]
  delivery: DeliveryFee | null
  orderAddOns: OrderAddOn[]
  series: Map<string, { name: string; text: string; features: string }>
  warranty: KindWarranty
  campaigns: Campaign[]
  ads: Ad[]
  info: LeadInfo
  /** When each source last changed here. */
  at: { prices: string | null; products: string | null; stories: string | null; warranty: string | null; info: string | null }
}

type Row = Record<string, unknown>
const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()) : [])
const levelOf = (v: unknown) => SOFA_PRICE_TIERS.find(l => l === v) ?? null
const addOnOf = (v: unknown): AddOn => (v === 'A' || v === 'B' ? v : 'none')
/** Names as the lists write them, with the spaces of one line. */
const line = (v: unknown) => str(v).replace(/\s+/g, ' ')
const slotsOf = (v: unknown) => (Array.isArray(v) ? v.map(s => (Array.isArray(s) ? strings(s) : strings([s])).map(normalizeCompartmentCode)).filter(s => s.length) : [])
const aboutOf = (v: unknown): About[] => rowsOf(v).map(x => ({
  id: str(x.modelId), kind: str(x.category), name: line(x.model) || line(x.name), sizes: strings(x.sizes), pieces: strings(x.compartments).map(normalizeCompartmentCode), set: str(x.comboId), slots: slotsOf(x.modules), code: str(x.code),
}))

const optionsOf = (o: Row): Options => ({
  sizes: strings(o.sizes), fabrics: strings(o.fabrics), pieces: strings(o.compartments).map(normalizeCompartmentCode), specials: strings(o.specials), divan: strings(o.divan_heights),
  thick: num(o.mattress_thickness_cm), armsOptional: o.arms_optional === true, mixed: o.mixed_seat_sizes === true, needs: strings(o.sofa_accessories_needed),
})

/** As the database answers it. A part that cannot be read is not there: nothing is made up for it. */
export function catalogueOf(raw: unknown): Catalogue | null {
  if (!isRow(raw) || !isRow(raw.brand) || !str(raw.v)) return null
  const pos = isRow(raw.pos) ? raw.pos : {}, at = isRow(raw.at) ? raw.at : {}, info = isRow(raw.info) ? raw.info : {}, warranty = isRow(raw.warranty) ? raw.warranty : {}
  const list = raw.list === '2990' ? '2990' : raw.list === 'CAR' ? 'carres' : null
  const today = str(raw.today)
  const docs = new Map(rowsOf(raw.docs).flatMap(d => { const doc = productFromRow(d); return doc ? [[doc.key, doc] as const] : [] }))

  const skus = rowsOf(pos.skus).map((s): Sku => ({
    code: str(s.c), model: str(s.m), name: line(s.n), size: str(s.s) || null,
    prices: rowsOf(s.l).flatMap(p => { const rm = num(p.p); return rm && rm > 0 ? [{ h: str(p.h) || null, t: levelOf(p.t), p: rm, w: num(p.w) }] : [] }),
  }))
  const sets = rowsOf(pos.sets).flatMap((c): SofaSet[] => {
    // One that starts later is not sold yet.
    if (str(c.f) > today) return []
    const prices = Object.fromEntries(Object.entries(isRow(c.l) ? c.l : {}).flatMap(([t, by]) => {
      const level = levelOf(t)
      return level && isRow(by) ? [[level, Object.fromEntries(Object.entries(by).filter((x): x is [string, number] => typeof x[1] === 'number' && x[1] > 0))]] : []
    }))
    return [{ id: str(c.id), base: str(c.b), slots: slotsOf(c.m), prices, order: num(c.o) ?? 999_999, includes: rowsOf(c.i).map(i => ({ id: str(i.modelId), name: line(i.model), qty: num(i.qty) })) }]
  }).sort((a, b) => a.order - b.order)

  const models: Product[] = list === 'carres'
    ? rowsOf(raw.list_rows).map(p => ({ key: str(p.key), name: line(p.name), code: str(p.code) || null, kind: str(p.kind) || 'OTHER', on: p.on === true, options: optionsOf({}), doc: null, skus: [], sets: [] }))
    : rowsOf(pos.models).map(m => ({ key: str(m.id), name: line(m.name), code: str(m.code) || null, kind: str(m.kind) || 'OTHER', on: m.on === true, options: optionsOf(isRow(m.o) ? m.o : {}), doc: null, skus: [], sets: [] }))
  const products = models.filter(p => p.key && p.name).map(p => ({
    ...p, doc: docs.get(p.key) ?? null, skus: skus.filter(s => s.model === p.key), sets: p.kind === 'SOFA' && p.code ? sets.filter(s => s.base === p.code) : [],
  }))

  const amounts = (on: string, ref?: string) => {
    const mine = rowsOf(pos.addOns).filter(f => str(f.on) === on && (ref === undefined || str(f.ref) === ref))
    const of = (tier: string) => mine.map(f => (f.tier === tier ? num(f.price) : null)).find(x => x !== null) ?? null
    return { A: of('PRICE_2'), B: of('PRICE_3') }
  }
  const plain = (on: string): Amounts => { const a = amounts(on); return { A: a.A ?? 0, B: a.B ?? 0 } }
  const refs = (on: string) => [...new Set(rowsOf(pos.addOns).filter(f => str(f.on) === on).map(f => str(f.ref)))].filter(Boolean)
  const fee = isRow(pos.delivery) ? pos.delivery : null
  return {
    v: str(raw.v), brand: { id: str(raw.brand.id), name: line(raw.brand.name) }, list, today, products,
    fabrics: new Map(rowsOf(pos.fabrics).filter(f => str(f.code)).map(f => [str(f.code), {
      code: str(f.code), series: line(f.series) || line(f.name), colour: line(f.name), sofa: levelOf(f.sofaLevel) ?? 'PRICE_2', bed: levelOf(f.bedframeLevel) ?? 'PRICE_2', sofaAddOn: addOnOf(f.sofaAddOn), bedAddOn: addOnOf(f.bedframeAddOn),
    }])),
    addOns: {
      sofa: plain('sofa'), bed: plain('bedframe'), withPiece: new Map(refs('sofa with').map(r => [normalizeCompartmentCode(r), amounts('sofa with', r)])), ofModel: new Map(refs('model').map(r => [fold(r), amounts('model', r)])),
    },
    extras: rowsOf(pos.extras).flatMap(x => { const rm = num(x.price); return rm && str(x.label) ? [{ label: line(x.label), withCorner: /\bCNR\b/i.test(str(x.when)), divan: str(x.group) === 'divanHeights', rm }] : [] }),
    promotions: rowsOf(pos.promotions).flatMap(p => (p.type === 'pwp' || p.type === 'promo' || p.type === 'free_gift' ? [{ id: str(p.id), name: line(p.name), type: p.type, qty: num(p.qty) ?? 1, buy: aboutOf(p.buy), get: aboutOf(p.get) }] : [])),
    delivery: fee && num(fee.base) !== null ? { base: num(fee.base)!, second: num(fee.cross), rules: rowsOf(fee.rules).map(r => ({ on: aboutOf(r.on), fee: num(r.fee), second: num(r.cross) })) } : null,
    orderAddOns: rowsOf(pos.orderAddOns).flatMap(a => { const rm = num(a.price); return rm && str(a.name) ? [{ name: line(a.name), about: line(a.about), rm, per: str(a.per), freeFloors: num(a.freeFloors) }] : [] }),
    series: new Map(rowsOf(raw.series).map(s => [str(s.id), { name: line(s.name), text: str(s.text), features: str(s.feat) }])),
    // Its lines as they were typed.
    fabricCan: fabricBook(raw.fabricFeatures),
    warranty: { of: Object.fromEntries(Object.entries(isRow(warranty.of) ? warranty.of : {}).filter((x): x is [string, string] => typeof x[1] === 'string' && !!x[1].trim())), own: new Set(strings(warranty.own)) },
    campaigns: rowsOf(raw.campaigns).filter(c => line(c.name)).map(c => ({ name: line(c.name), kind: str(c.kind), theme: line(c.theme), products: rowsOf(c.products).filter(p => line(p.name)).map(p => ({ id: str(p.id), name: line(p.name) })), from: str(c.from), until: str(c.until) })),
    ads: rowsOf(raw.ads).filter(a => str(a.id) && str(a.kind)).map(a => ({ id: str(a.id), name: line(a.name), kind: str(a.kind), products: rowsOf(a.products).filter(p => str(p.key)).map(p => ({ key: str(p.key), name: line(p.name) })) })),
    info: { cats: rowsOf(info.cats) as unknown as LeadInfo['cats'], cards: rowsOf(info.cards) as unknown as LeadInfo['cards'] },
    at: { prices: str(at.prices) || null, products: str(at.products) || null, stories: str(at.stories) || null, warranty: str(warranty.at) || null, info: str(at.info) || null },
  }
}

// ── Which product somebody means ─────────────────────────────────────────────

/** How many letters differ, at most `most + 1`. */
function apart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    row = next
  }
  return row[b.length]
}
const names = (p: Product) => [fold(p.name), ...(p.code ? [fold(p.code)] : [])].filter(Boolean)
/** Said with a product and no part of its name. */
const SAID_WITH = new Set(['sofa', 'sofas', 'mattress', 'mattresses', 'bed', 'beds', 'bedframe', 'frame', 'seater', 'seat', 'leather', 'fabric', 'the', 'model', 'set', 'queen', 'king', 'single', 'super', 'size', 'shape', 'chair', 'soft', 'firm', 'tilam', 'katil', 'kerusi', '沙发', '床褥', '床垫', '床架',
  'matress', 'mattres', 'price', 'photo', 'photos', 'video', 'promo', 'promotion', 'warranty', 'colour', 'color', 'with', 'for', 'and', 'please'])
const wordsIn = (s: string) => s.split(/[\s,/()]+/).map(fold).filter(Boolean)
/** "3 seater sofa": words, and no name among them. */
export const nameless = (words: string) => wordsIn(words).every(w => w.length < 3 || SAID_WITH.has(w))

/**
 * The products somebody means, by name or by code, old or new, however it is written. `name`: it is the name or the code. `part`: a part of
 * it, which several may share. `like`: it only looks like one, and the customer is asked. One still sold comes before one that is not.
 */
export function meant(cat: Pick<Catalogue, 'products'>, words: string): { hits: Product[]; by: 'name' | 'part' | 'like' } {
  const soldFirst = (l: Product[]) => [...l].sort((a, b) => Number(b.on) - Number(a.on))
  const all = fold(words)
  if (!all) return { hits: [], by: 'like' }
  const exact = cat.products.filter(p => names(p).includes(all))
  if (exact.length) return { hits: soldFirst(exact), by: 'name' }
  // "Sellat L shape", "the 2392 sofa": a name among other words, of one word or two.
  const said = wordsIn(words)
  const pairs = said.slice(1).map((w, i) => said[i] + w)
  const within = cat.products.filter(p => names(p).some(n => n.length > 2 && (pairs.includes(n) || said.includes(n))))
  if (within.length) return { hits: soldFirst(within), by: 'name' }
  // "AKKA" is AKKA-FIRM or AKKA-SOFT: the start of a name, or a whole word of it.
  const own = said.filter(w => w.length > 2 && !SAID_WITH.has(w))
  const has = (p: Product, w: string) => names(p).some(n => n.startsWith(w)) || p.name.split(/[\s-]+/).map(fold).includes(w)
  // “Latex pillow” is the one with both words in its name, sold or not, before every pillow there is.
  const some = cat.products.filter(p => own.some(w => has(p, w))), whole = own.length > 1 ? some.filter(p => own.every(w => has(p, w))) : [], part = whole.length ? whole : some
  // "Carres Hushy", where nothing has a Hushy in it, is a name of its own that only shares a word.
  if (part.length) return { hits: soldFirst(part), by: own.some(w => w.length > 3 && !part.some(p => has(p, w))) ? 'like' : 'part' }
  const like = cat.products.filter(p => own.some(w => w.length > 3 && !/\d/.test(w) && names(p).some(n => n.length > 3 && !/\d/.test(n) && apart(w, n, n.length > 5 ? 2 : 1) <= (n.length > 5 ? 2 : 1))))
  return { hits: soldFirst(like), by: 'like' }
}
