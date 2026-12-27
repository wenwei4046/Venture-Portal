// Marketing's products (Marketing View v2, 2026-12-27 — note 15; mig 20261227110000): what is said of each of them — its story,
// its spec, its photos, the homes it stands in, the series it belongs to —, how far that is, how a customer sees it, and the one
// card an AI reads. A product of 2990 is a model of its POS; one of Carres is typed here. Only what customers may see is on the
// card: no cost, no margin, no fact hidden from them, no home without its owner's yes. Pure.

import { rowsOf } from './board'
import { sayKind } from './campaigns'
import { tidyFileName } from './library'

// ── Whose ───────────────────────────────────────────────────────────────────

export type BrandId = '2990' | 'carres'
export interface Brand {
  id: BrandId
  /** Its code among Marketing's companies. */
  code: string
  name: string
  pic: string
  /** Its kinds of product, in the order they are looked at. */
  kinds: readonly string[]
  /** What a product costs is told on its pages; Carres's own POS shows none either. */
  priced: boolean
}
export const BRANDS: readonly Brand[] = [
  { id: '2990', code: '2990', name: '2990 Home', pic: '/mkt/perf/2990.webp', kinds: ['SOFA', 'MATTRESS', 'BEDFRAME', 'DINING', 'ACCESSORY', 'FABRIC_ACCESSORY'], priced: true },
  { id: 'carres', code: 'CAR', name: 'Carres', pic: '/mkt/perf/car.webp', kinds: ['MATTRESS', 'BEDFRAME', 'SOFA', 'DINING', 'ACCESSORY'], priced: false },
]
export const brandOf = (v: string | null | undefined): Brand | null => BRANDS.find(b => b.id === v?.trim().toLowerCase() || b.code === v?.trim().toUpperCase()) ?? null

/** Kinds as people say them: "Sofa accessory". */
export const kindName = (k: string) => sayKind(k)[0]
/** The kinds a brand's list is filtered by: its own, then any other there is. */
export const kindsOf = (b: Brand, rows: readonly { kind: string }[]) => [...b.kinds.filter(k => rows.some(r => r.kind === k)), ...new Set(rows.map(r => r.kind).filter(k => !b.kinds.includes(k)))]
/** What is asked of one next, at the foot of the sales view. */
export const askOf = (kind: string) => (kind === 'MATTRESS' || kind === 'BEDFRAME' ? 'Choose size' : kind === 'DINING' ? 'Choose set' : kind === 'ACCESSORY' || kind === 'FABRIC_ACCESSORY' ? 'Add to order' : 'Choose layout')

// ── A product ───────────────────────────────────────────────────────────────

/** A photo or a film of it: its own in the bucket (`path`), one of the Library's (`lib`), or the POS's at its public address (`url`). */
export interface Shot { id: string; path?: string; preview?: string; url?: string; name?: string; size?: number; mime: string; lib?: string; pos?: string; by?: string; at?: string }
/** What its story is told in: a name, a heading, one or two sentences, more behind *Read more*, a photo or a film — or two of
 * them, for the two positions a salesperson switches between (`p1` the first, `m` the second). */
export interface StoryItem { id: string; name: string; h: string; t: string; f: string; two: boolean; b1: string; b2: string; m: string | null; p1: string | null }
export type Lay = 'text' | 'wide' | 'left' | 'right'
/** A section of the long page: an item's by its id, or one written for the page alone (`own`). */
export interface Section { id: string; lay: Lay; tint: boolean; hide: boolean; own?: 'text' | 'pic'; h?: string; t?: string; m?: string | null }
export interface SpecRow { id: string; name: string; v: string }
/** A customer's home, shown to nobody without their yes (`ok`). `lost`: it came from the POS, which has it no more — the yes is
 * the POS's to give back. */
export interface Home extends Shot { area: string; lay: string; say: string; ok: boolean; lost?: true }
/** A story written here and set aside: who wrote on it last, and when. `pos`: somebody changed it in the POS after the POS began to read
 * from here — shown until it is taken over, or left (`left`). */
export interface Aside { id: string; at: string; by: string; pos?: true; left?: true }
/** What SKU Master knows, as it says it. */
export interface Options { sizes: string[]; modules: number | null; divan: string[]; total: string[]; thick: number | null; legs: string[]; fabrics: number | null }
/** One of those facts in words. */
export interface Fact { id: string; name: string; v: string }
/** What its price on the POS's tablets goes by: the series and the price of its own it was last published at here, or the series the
 * POS has it in (`by`). */
export interface Shown { by: 'here' | 'pos'; series: string | null; price: number | null }
/** Where its story stands on the tablets, once the POS reads from here: there (`on`), on its way, another one there, taken back
 * and not gone yet, turned off in the POS; null: none is there, and none goes. `at`: when the POS asked last; `quiet`: a while ago. */
export interface Tablet { is: 'on' | 'way' | 'other' | 'leaving' | 'off' | null; at: string; quiet: boolean }

/** A product as a list needs it. */
export interface ProductRow {
  key: string
  name: string
  kind: string
  code: string | null
  /** On in its POS; one typed here, on sale. */
  on: boolean
  /** Typed here: its brand's list does not come by itself. */
  typed: boolean
  skus: number
  series: string | null
  /** This design's own price, typed here, where its series says "from". */
  price: number | null
  /** What the POS asks for it, in the series it has it in. */
  asks: { series: string | null; price: number } | null
  rev: number
  /** Something is written of it. */
  told: boolean
  /** Published. */
  live: boolean
  /** What the tablets show of its price; null: nothing yet, or none reads of it (typed here). */
  shown: Shown | null
  /** Its story was changed in the POS, and nobody here has said what of it. */
  heard: boolean
  face: Shot | null
}
/** A product, whole. */
export interface ProductDoc extends ProductRow {
  options: Options
  items: StoryItem[]
  /** null: the long page lays itself out. */
  secs: Section[] | null
  rows: SpecRow[]
  /** The facts customers do not see. */
  off: string[]
  photos: Shot[]
  hero: string | null
  homes: Home[]
  homesOn: boolean
  /** Which story written here stands, by its id; '' while it is the POS's, as it comes in. */
  telling: string
  /** Stories written here that another one took the place of, the newest first. */
  kept: Aside[]
  by: string
  at: string
  /** The POS's own story of it: which telling (`seen`), when, and whether the one here started from that very one. */
  pos: { seen: string; at: string; same: boolean } | null
  /** null until the POS reads its stories from here. */
  tablet: Tablet | null
}

/** `price`: what each of its products costs a customer, or, `from`, the least one does; `own`: typed here, else as the POS asks it;
 * `asks`: what the POS itself asks for it, which is what its tablets show. */
export interface Series { id: string; no: number | null; name: string; text: string; tone: string; feat: string; price: number | null; own: boolean; asks: number | null; from: boolean; shade: number; rev: number; by: string; at: string }
export interface NameGroup { name: string; items: string[] }
/** A brand's page: which of Marketing's companies it is (its files in the Library), its series, its products, the names an item
 * of a story is offered, by kind. `tablets`: when its POS asked for its stories last; null while it does not read them from here. */
export interface Shop { co: string; feed: boolean; tablets: string | null; series: Series[]; names: Record<string, NameGroup[]>; rows: ProductRow[] }

// ── What each kind is asked in its spec, until somebody writes it otherwise ──

const REST = ['Size', 'Material', 'Colour', 'Care', 'Warranty']
const ASKS: Record<string, readonly string[]> = {
  SOFA: ['Size', 'Material', 'Frame', 'Foam', 'Legs', 'Storage', 'Care', 'Warranty'],
  MATTRESS: ['Feel', 'Springs', 'Foam', 'Cover', 'Edge support', 'Care', 'Warranty'],
  BEDFRAME: ['Headboard', 'Material', 'Frame', 'Storage', 'Care', 'Warranty'],
  FABRIC_ACCESSORY: ['Size', 'Fits which sofa', 'Material', 'Care', 'Warranty'],
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** Its rows, empty: each with the id its name gives it, so that two people who begin at once begin the same ones. */
export const asksOf = (kind: string): SpecRow[] => (ASKS[kind] ?? REST).map(name => ({ id: slug(name), name, v: '' }))
/** What a story's item is offered where its brand's list has none for the kind. */
export const PLAIN_NAMES: readonly NameGroup[] = [{ name: 'Introduction', items: ['About', 'Featured', 'Background'] }, { name: 'Material', items: ['Material'] }]
/** Two positions come with their names when the item's own says which. */
export function twoOf(name: string): [string, string] | null {
  const t = name.toLowerCase()
  if (/head/.test(t)) return ['Headrest back', 'Headrest forward']
  if (/push/.test(t)) return ['Upright', 'Pushed back']
  if (/inclin/.test(t)) return ['Upright', 'Lowered']
  return /reclin|foot/.test(t) ? ['Upright', 'Reclined'] : null
}

// ── What SKU Master knows, in words ─────────────────────────────────────────

const SIZES: readonly [string, string][] = [['S', 'Single'], ['SS', 'Super single'], ['Q', 'Queen'], ['K', 'King'], ['SK', 'Super king']]
const real = (l: readonly string[]) => l.filter(v => v.trim() && !/^default$/i.test(v.trim()))
/** Inches, however their sign was typed: `17“`, `4"`, 30. */
const inches = (l: readonly string[]) => [...new Set(real(l).map(v => parseFloat(v)).filter(n => Number.isFinite(n)))].sort((a, b) => a - b)
const inch = (n: number) => `${n}″`
const range = (l: readonly number[]) => (l.length > 2 ? `${inch(l[0])} to ${inch(l[l.length - 1])}` : l.map(inch).join(', '))

/** Its facts, in the order they are read; one SKU Master has nothing of is not there. */
export function factsOf(d: { kind: string; options: Options }): Fact[] {
  const { sizes, modules, divan, total, thick, legs, fabrics } = d.options
  const size = d.kind === 'SOFA' ? inches(sizes).map(inch).join(', ')
    : [...SIZES.filter(([k]) => sizes.includes(k)).map(x => x[1]), ...real(sizes).filter(v => !SIZES.some(([k]) => k === v))].join(', ')
  const bare = real(legs).filter(v => !/\d/.test(v)).map(v => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase())
  const leg = [...bare.filter(v => v === 'No leg'), ...inches(legs).map(inch), ...bare.filter(v => v !== 'No leg')].join(', ')
  return ([
    ['sizes', d.kind === 'SOFA' ? 'Seat size' : 'Size', size], ['modules', 'Modules', modules ? String(modules) : ''], ['thick', 'Thickness', thick ? `${thick} cm` : ''],
    ['divan', 'Divan height', range(inches(divan))], ['total', 'Total height', range(inches(total))], ['legs', 'Leg height', leg],
    ['fabrics', 'Fabric', fabrics ? `${fabrics} colour${fabrics === 1 ? '' : 's'}` : ''],
  ] as const).filter(x => x[2]).map(([id, name, v]) => ({ id, name, v }))
}

// ── As the database answers ─────────────────────────────────────────────────

type Row = Record<string, unknown>
const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

const shotOf = (p: Row): Shot => ({
  id: str(p.id), mime: str(p.mime),
  ...Object.fromEntries((['path', 'preview', 'url', 'name', 'lib', 'pos', 'by', 'at'] as const).flatMap(k => (str(p[k]) ? [[k, str(p[k])]] : []))), ...(num(p.size) ? { size: num(p.size)! } : {}),
})
const itemOf = (x: Row): StoryItem => ({ id: str(x.id), name: str(x.name), h: str(x.h), t: str(x.t), f: str(x.f), two: x.two === true, b1: str(x.b1), b2: str(x.b2), m: str(x.m) || null, p1: str(x.p1) || null })
const shownFrom = (v: unknown): Shown | null => (isObj(v) && (v.by === 'here' || v.by === 'pos') ? { by: v.by, series: str(v.series) || null, price: num(v.price) } : null)
const STANDS: readonly Tablet['is'][] = ['on', 'way', 'other', 'leaving', 'off']
const tabletFrom = (v: unknown): Tablet | null => (isObj(v) ? { is: STANDS.find(x => x === v.is) ?? null, at: str(v.at), quiet: v.quiet === true } : null)
const asksFrom = (v: unknown): ProductRow['asks'] => (isObj(v) && num(v.price) ? { series: str(v.series) || null, price: num(v.price)! } : null)
const LAYS: readonly Lay[] = ['text', 'wide', 'left', 'right']
const secOf = (x: Row): Section => ({
  id: str(x.id), lay: LAYS.find(l => l === x.lay) ?? 'text', tint: x.tint === true, hide: x.hide === true,
  ...(x.own === 'text' || x.own === 'pic' ? { own: x.own, h: str(x.h), t: str(x.t), m: str(x.m) || null } : {}),
})
const lineOf = (r: Row): Omit<ProductRow, 'face'> => ({
  key: str(r.key), name: str(r.name).replace(/\s+/g, ' ').trim(), kind: str(r.kind) || 'OTHER', code: str(r.code) || null, on: r.on === true, typed: r.typed === true, skus: num(r.skus) ?? 0,
  series: str(r.series) || null, price: num(r.price), asks: asksFrom(r.asks), rev: num(r.rev) ?? 0, told: r.told === true, live: r.live === true,
  shown: shownFrom(r.shown), heard: r.heard === true,
})
export const rowFromRow = (r: Row): ProductRow => ({ ...lineOf(r), face: isObj(r.face) ? { ...shotOf(r.face), mime: str(r.face.mime) || 'image/jpeg' } : null })

export function productFromRow(v: unknown): ProductDoc | null {
  if (!isObj(v) || !str(v.key)) return null
  const o = isObj(v.options) ? v.options : {}
  const pos = isObj(v.pos) ? v.pos : null
  const line = lineOf(v)
  const doc = {
    ...line,
    options: { sizes: strings(o.sizes), modules: num(o.modules), divan: strings(o.divan), total: strings(o.total), thick: num(o.thick), legs: strings(o.legs), fabrics: num(o.fabrics) },
    items: rowsOf(v.items).map(itemOf), secs: Array.isArray(v.secs) ? rowsOf(v.secs).map(secOf) : null,
    rows: Array.isArray(v.rows) ? rowsOf(v.rows).map(r => ({ id: str(r.id), name: str(r.name), v: str(r.v) })) : asksOf(line.kind),
    off: strings(v.off), photos: rowsOf(v.photos).map(shotOf), hero: str(v.hero) || null,
    homes: rowsOf(v.homes).map((h): Home => ({ ...shotOf(h), area: str(h.area), lay: str(h.lay), say: str(h.say), ok: h.ok === true, ...(h.lost === true ? { lost: true } : {}) })), homesOn: v.homesOn !== false,
    telling: str(v.telling), kept: rowsOf(v.kept).map((k): Aside => ({ id: str(k.id), at: str(k.at), by: str(k.by), ...(k.pos === true ? { pos: true } : {}), ...(k.left === true ? { left: true } : {}) })),
    by: str(v.by), at: str(v.at), pos: pos && str(pos.seen) ? { seen: str(pos.seen), at: str(pos.at), same: pos.same === true } : null, tablet: tabletFrom(v.tablet),
  }
  return { ...doc, face: faceOf(doc) }
}

export const seriesFromRow = (s: Row): Series => ({
  id: str(s.id), no: num(s.no), name: str(s.name), text: str(s.text), tone: str(s.tone), feat: str(s.feat), price: num(s.price), own: s.own === true, asks: num(s.asks), from: s.from === true, shade: num(s.shade) ?? 0, rev: num(s.rev) ?? 1, by: str(s.by), at: str(s.at),
})
export const groupsFromRow = (v: unknown): NameGroup[] => rowsOf(v).map(g => ({ name: str(g.name), items: strings(g.items) }))
export const EMPTY_SHOP: Shop = { co: '', feed: false, tablets: null, series: [], names: {}, rows: [] }
export function shopFromRow(v: unknown): Shop {
  if (!isObj(v)) return EMPTY_SHOP
  return {
    co: isObj(v.co) ? str(v.co.id) : '', feed: v.feed === true, tablets: str(v.tablets) || null, series: rowsOf(v.series).map(seriesFromRow), rows: rowsOf(v.rows).map(rowFromRow),
    names: Object.fromEntries(Object.entries(isObj(v.names) ? v.names : {}).map(([k, g]) => [k, groupsFromRow(g)])),
  }
}

// ── How far it is ───────────────────────────────────────────────────────────

/** No info: nothing is written yet. Draft: only Marketing sees it. Published: it may be told — by Marketing and its AI, and on 2990's
 * tablets once the POS reads from here; a story of the POS's by itself, what is written here once somebody says so. */
export type Is = 'none' | 'draft' | 'live'
export const IS: Record<Is, { name: string; rank: number }> = { none: { name: 'No info', rank: 0 }, draft: { name: 'Draft', rank: 1 }, live: { name: 'Published', rank: 2 } }
/** An item says something once it has a name and its short text. */
export const filled = (x: Pick<StoryItem, 'name' | 't'>) => !!(x.name.trim() && x.t.trim())
export const toldOf = (d: Pick<ProductDoc, 'items' | 'rows'>) => d.items.some(filled) || d.rows.some(r => !!r.v.trim())
export const isOf = (p: Pick<ProductRow, 'told' | 'live'>): Is => (!p.told ? 'none' : p.live ? 'live' : 'draft')

export const isFilm = (f: Pick<Shot, 'mime'>) => f.mime.startsWith('video/')
export const shotBy = (d: Pick<ProductDoc, 'photos'>, id: string | null | undefined): Shot | null => (id ? d.photos.find(p => p.id === id) ?? null : null)
/** The picture it is known by: the main one, else the first its story shows, else its first. */
export function faceOf(d: Pick<ProductDoc, 'photos' | 'hero' | 'items'>): Shot | null {
  const drawn = (id: string | null) => { const f = shotBy(d, id); return f && !isFilm(f) ? f : null }
  return drawn(d.hero) ?? d.items.map(x => drawn(x.m)).find(Boolean) ?? d.photos.find(f => !isFilm(f)) ?? null
}
/** What a list says of a product as it stands now. */
export const rowOf = (d: ProductDoc): ProductRow => ({
  key: d.key, name: d.name, kind: d.kind, code: d.code, on: d.on, typed: d.typed, skus: d.skus, series: d.series, price: d.price, asks: d.asks, rev: d.rev, told: toldOf(d), live: d.live, shown: d.shown, heard: d.heard, face: faceOf(d),
})

/** At most this many (`mkt_product_shots`, `mkt_product_items`). */
export const MAX_PHOTOS = 80
export const MAX_ITEMS = 60
export const productPath = (fileName: string, uuid: string) => `product/${uuid}/${tidyFileName(fileName)}`

// ── Series ──────────────────────────────────────────────────────────────────

const rm = (n: number) => n.toLocaleString('en-MY', { maximumFractionDigits: 2 })
/** "Beyond": a list says a series without its brand's name in front. */
export const shortSeries = (name: string) => name.trim().replace(/^2990\W?s\s+/i, '') || 'No name yet'
export const NO_SERIES = 'Non-series'
/** "RM 3,990", "From RM 4,990"; '' for one that sets no price. */
export const seriesPrice = (s: Series | null) => (s?.price ? `${s.from ? 'From ' : ''}RM ${rm(s.price)}` : '')
type Priced = Pick<ProductRow, 'price' | 'asks'>
/** What a product costs a customer. In a series that says "From": its own price, typed here, else the POS's. In any other: the one
 * all of its products have, as the POS asks it for this one until somebody types it. null: none is known, or only from what. The
 * POS's counts while the product stands in the series the POS has it in; put in another here, that one says what it costs. */
export function priceOf(p: Priced, s: Series | null): number | null {
  const asks = p.asks && p.asks.series === (s?.id ?? null) ? p.asks.price : null
  return (s?.from ? p.price ?? asks : s?.own ? s.price : asks ?? s?.price) || null
}
export const priceWords = (p: Priced, s: Series | null) => { const n = priceOf(p, s); return n ? `RM ${rm(n)}` : seriesPrice(s) }
/** The figure alone, as a page sets it: large, its RM small before it. */
export function priceFigure(p: Priced, s: Series | null): { rm: string; figure: string } | null {
  const n = priceOf(p, s)
  if (n) return s?.from ? { rm: '', figure: `RM ${rm(n)}` } : { rm: 'RM', figure: rm(n) }
  return s?.price ? { rm: '', figure: seriesPrice(s) } : null
}
/** Its own price is under what its series starts from: it may not be published so. */
export const tooLow = (p: Pick<ProductRow, 'price'>, s: Series | null) => !!s?.from && !!s.price && p.price !== null && p.price < s.price
/** Which colours a story of it wears, and its tile (`globals.css`, data-pv): the POS's own for its three series, Carres's for
 * all of Carres; a series made here has a tile of the next colour, its stories the plain look. */
export const lookOf = (b: BrandId, s: Series | null) => (b === 'carres' ? 'car' : s?.no === 2 || s?.no === 3 ? String(s.no) : '0')
export const tileOf = (s: Series | null) => (!s ? 'none' : s.no === 2 || s.no === 3 ? String(s.no) : s.no ? '0' : `s${s.shade % 4}`)

// ── On the POS's tablets (round 2, 2026-12-27 — mig 20261227223000) ─────────────────────────────────────────────────────

type Placed = Pick<ProductRow, 'series' | 'price'>
/** Its series and its price as one word: what whoever presses Publish read (`mkt_product_stamp`). */
export const stampOf = (p: Placed) => `${p.series ?? ''}|${p.price ?? ''}`
/** …and back: what the tablets will go by once it is taken. */
export function shownAt(stamp: string): Shown {
  const [series, price] = stamp.split('|')
  return { by: 'here', series: series || null, price: price ? Number(price) : null }
}
const NO_PRICE = 'no price'
/** The POS's number of its series; 0 in none it knows. */
const posNo = (p: Placed, all: readonly Series[]) => { const no = all.find(s => s.id === p.series)?.no ?? 0; return no <= 3 ? no : 0 }
/** What a tablet shows of its price (`mkt_product_price_words`): the POS's own for each of its three series, whatever was typed here
 * — a design's own where the series says "From" —, and none in any other. */
export function tabletPrice(p: Placed, all: readonly Series[]): string {
  const s = posNo(p, all) ? all.find(x => x.id === p.series)! : null
  const own = s?.from ? p.price : null
  const n = own ?? s?.asks
  return n ? `${s?.from && own === null ? 'From ' : ''}RM ${rm(n)}` : NO_PRICE
}
/** Published, and put in another series or at another price since: the tablets go on showing what they show until it is published at
 * that. */
export const waits = (p: Pick<ProductRow, 'live' | 'shown' | 'series' | 'price'>, all: readonly Series[]) =>
  p.live && !!p.shown && (posNo(p, all) !== posNo(p.shown, all) || tabletPrice(p, all) !== tabletPrice(p.shown, all))

/** What stands beside Publish of the tablets, in two short lines: what they will show, before it is pressed; where the story stands,
 * once the POS reads from here — never that it is on its way while the POS does not ask. null: nothing is to be said. `when`: a time as
 * the page writes one. */
export function tabletWords(d: ProductDoc, all: readonly Series[], when: (at: string) => string): [string, string] | null {
  if (d.typed) return null
  const asked = d.tablet?.quiet ? `The POS last asked ${when(d.tablet.at)}` : ''
  if (d.tablet?.is === 'leaving') return asked ? ['Still on the tablets', asked] : ['Leaving', 'the tablets']
  if (!d.items.some(filled)) return null
  if (!d.live) return ['The tablets will show', tabletPrice(d, all)]
  if (waits(d, all)) return ['The tablets will show', `${tabletPrice(d, all)}, now ${tabletPrice(d.shown!, all)}`]
  switch (d.tablet?.is) {
    case 'on': return ['On the tablets', d.tablet.at ? when(d.tablet.at) : '']
    case 'way': return asked ? ['Not on the tablets yet', asked] : ['On its way', 'to the tablets']
    case 'other': return ['Not on the tablets', '']
    case 'off': return ['Off in the POS', '']
    default: return null
  }
}

/** What stands under a product's name while it is looked for. */
export const findsProduct = (p: ProductRow) => `${p.name} ${p.code ?? ''} ${kindName(p.kind)}`.toLowerCase()
/** A name as anybody writes it: "AM-9015", "am 9015" and "AM9015" are one; letters of any language count (`mkt_product_word`). */
const fold = (s: string) => s.toLowerCase().replace(/[\s\x20-\x2f\x3a-\x60\x7b-\xbf\u2010-\u2027]+/g, '')
/** The product somebody means: by its id, its name or its code, however it is written. */
export function meantBy(rows: readonly ProductRow[], word: string): ProductRow | null {
  const w = fold(word)
  return rows.find(r => r.key === word.toLowerCase()) ?? (w ? rows.find(r => fold(r.name) === w) ?? rows.find(r => r.code && fold(r.code) === w) ?? null : null)
}
/** How a product is named in an address: by its name while no other goes by it, else by its id. */
export const wordFor = (rows: readonly ProductRow[], p: Pick<ProductRow, 'key' | 'name'>) => (meantBy(rows, p.name)?.key === p.key && rows.filter(r => fold(r.name) === fold(p.name)).length === 1 ? p.name : p.key)
export const productHref = (b: BrandId | null, more: { model?: string; series?: string } = {}) => {
  const q = new URLSearchParams(Object.entries({ brand: b ?? undefined, ...more }).filter((x): x is [string, string] => !!x[1])).toString()
  return `/marketing/product${q ? `?${q}` : ''}`
}

// ── As customers see it ─────────────────────────────────────────────────────

const has = (s: string) => !!s.trim()
export const told = (d: Pick<ProductDoc, 'items'>) => d.items.filter(filled)
/** The facts they see: SKU Master's that are not hidden, then what Marketing filled in. */
export const specsOf = (d: ProductDoc): Fact[] => [...factsOf(d).filter(f => !d.off.includes(f.id)), ...d.rows.filter(r => r.name.trim() && r.v.trim())]
/** The homes they see: only with a yes. */
export const homesOf = (d: Pick<ProductDoc, 'homes' | 'homesOn'>) => (d.homesOn ? d.homes.filter(h => h.ok) : [])
export const homeWords = (h: Pick<Home, 'area' | 'lay'>) => [h.area.trim(), h.lay.trim()].filter(Boolean).join(', ') || 'A customer’s home'

/** The long page's sections: laid out by hand, with every newer item after them; else words and pictures by themselves — a
 * picture of its own takes a side, left and right in turn, words alone are tinted every other time. */
export function arrange(d: Pick<ProductDoc, 'items' | 'secs' | 'hero' | 'photos'>): Section[] {
  const kept = (d.secs ?? []).filter(e => e.own || d.items.some(x => x.id === e.id))
  const cover = faceOf(d)?.id ?? null
  let pics = kept.filter(e => e.lay === 'left' || e.lay === 'right').length
  let words = 0
  return [...kept, ...d.items.filter(x => !kept.some(e => e.id === x.id)).map((x): Section => {
    const word = !x.m || x.m === cover
    return { id: x.id, lay: word ? 'text' : pics++ % 2 ? 'right' : 'left', tint: word && words++ % 2 === 0, hide: false }
  })]
}
/** A section as its page shows it: with the item it tells, none where it is written for the page alone. */
export interface Laid extends Section { item: StoryItem | null }
/** What its page shows, in order: an item once it says something. The first one's words stand on the cover of Carres already. */
export function laid(d: Pick<ProductDoc, 'items' | 'secs' | 'hero' | 'photos'>, b: BrandId): Laid[] {
  const [first] = told(d)
  const onCover = (e: Section, x: StoryItem) => b === 'carres' && x === first && has(x.h) && !has(x.f) && e.lay === 'text'
  return arrange(d).map((e): Laid => ({ ...e, item: e.own ? null : d.items.find(x => x.id === e.id) ?? null })).filter(e => e.own || (!!e.item && filled(e.item) && !onCover(e, e.item)))
}
/** What heads it: the first item's heading, where its look is the plain one, else its name. */
export const leadOf = (d: Pick<ProductDoc, 'items' | 'name'>, plain: boolean) => (plain && told(d)[0]?.h.trim()) || d.name
export const sameWords = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** A title as large as its longest word lets it be (Merriweather's letters are about .62 of its size). */
export const titleSize = (words: string, most: number, room: number) => Math.max(30, Math.min(most, Math.floor(room / (Math.max(1, ...words.split(/\s+/).map(w => w.length)) * 0.62))))

// ── What an AI reads ────────────────────────────────────────────────────────

/** Where a part of the card is filled in. */
export type Goal =
  | { to: 'item'; id: string } | { to: 'start'; name: string } | { to: 'row'; id: string } | { to: 'spec' } | { to: 'photos' } | { to: 'homes' }
  | { to: 'series' } | { to: 'about'; field: 'text' | 'tone' | 'feat' }
export interface Known {
  name: string
  v?: string
  /** Not written yet: pressed, it leads to its place. */
  gap?: true
  /** Not told on purpose; neither known nor missing. */
  off?: true
  shot?: Shot
  goal?: Goal
}
export interface KnownPart { name: string; list: Known[] }
export interface Knowledge { parts: KnownPart[]; on: number; all: number; missing: string[] }

/** The same parts in the same order for every product of every brand, with what is still missing among them. */
export function knownOf(d: ProductDoc, series: Series | null, b: Brand): Knowledge {
  const either = (ok: boolean, name: string, v: string, goal: Goal): Known => (ok ? { name, ...(v ? { v } : {}), goal } : { name, gap: true, goal })
  const price = b.priced ? priceWords(d, series) : ''
  const good = homesOf(d)
  const parts: KnownPart[] = [
    { name: 'Product', list: [{ name: d.name }, { name: kindName(d.kind) }, { name: b.name }, ...(d.code ? [{ name: 'Code', v: d.code }] : []), { name: onWords(d) }] },
    { name: 'Series', list: series
      ? [{ name: shortSeries(series.name), goal: { to: 'series' } }, ...([['text', 'Description'], ['tone', 'Tone'], ['feat', 'Features']] as const).map(([k, name]) => either(has(series[k]), name, '', { to: 'about', field: k }))]
      : [{ name: 'Series', gap: true, goal: { to: 'series' } }] },
    { name: 'Price', list: [b.priced ? either(!!price, price || 'Price', '', { to: 'series' }) : { name: 'Not shown', off: true }] },
    { name: 'Options', list: factsOf(d).filter(f => !d.off.includes(f.id)).map(f => ({ name: f.name, v: f.v, goal: { to: 'spec' } as const })) },
    { name: 'Spec', list: d.rows.filter(r => has(r.name)).map(r => either(has(r.v), r.name.trim(), r.v.trim(), { to: 'row', id: r.id })) },
    { name: 'Story', list: d.items.length ? d.items.map(x => either(filled(x), x.name.trim() || 'No name yet', '', { to: 'item', id: x.id })) : ['About', 'Featured'].map(name => ({ name, gap: true as const, goal: { to: 'start', name } })) },
    { name: 'Photos', list: d.photos.length ? d.photos.map((f, i) => ({ name: `${isFilm(f) ? 'Video' : 'Photo'} ${i + 1}`, shot: f, goal: { to: 'photos' } as const })) : [{ name: 'Photo', gap: true, goal: { to: 'photos' } }] },
    { name: 'Homes', list: good.length ? good.map((h, i) => ({ name: `Home ${i + 1}`, shot: h, goal: { to: 'homes' } as const })) : [{ name: 'Customer’s home', gap: true, goal: { to: 'homes' } }] },
  ].filter(p => p.list.length) as KnownPart[]
  const all = parts.flatMap(p => p.list.map(k => ({ ...k, part: p.name }))).filter(k => !k.off)
  const gaps = all.filter(k => k.gap)
  // An item is named to an AI once it says something. Until one does, all that is missing is a story.
  const says = (k: (typeof gaps)[number]) => (k.goal?.to === 'item' ? (d.items.some(filled) ? [] : [k.part]) : [k.part === k.name ? k.name : `${k.part}: ${k.name}`])
  return { parts, on: all.length - gaps.length, all: all.length, missing: [...new Set(gaps.flatMap(says))] }
}
/** Turned on and off in its POS; one typed here, on sale or not. */
export const onWords = (p: Pick<ProductRow, 'on' | 'typed'>) => `${p.on ? 'On' : 'Off'} ${p.typed ? 'sale' : 'in POS'}`

/** The card itself, as an agent reads it and as it is copied: the same for every product of every brand. */
export function aiCard(d: ProductDoc, series: Series | null, b: Brand) {
  const line = (s: string) => s.trim() || null
  const no = (id: string | null) => d.photos.findIndex(f => f.id === id) + 1 || null
  return {
    brand: b.name, product: d.name, kind: kindName(d.kind), ...(d.code ? { code: d.code } : {}), on_sale: d.on, for_customers: d.live,
    series: series ? { name: shortSeries(series.name), description: line(series.text), tone: line(series.tone), features: line(series.feat) } : null,
    price: b.priced ? priceWords(d, series) || null : 'not shown, ask the showroom',
    options: Object.fromEntries(factsOf(d).filter(f => !d.off.includes(f.id)).map(f => [f.name, f.v])),
    spec: Object.fromEntries(d.rows.filter(r => has(r.name)).map(r => [r.name.trim(), line(r.v)])),
    story: told(d).map(x => ({ item: x.name.trim(), heading: line(x.h), text: x.t.trim(), read_more: line(x.f), ...(x.two ? { positions: [x.b1.trim() || 'Position 1', x.b2.trim() || 'Position 2'] } : {}), photo: no(x.m) })),
    photos: d.photos.map((f, i) => ({ photo: i + 1, main: f.id === d.face?.id, video: isFilm(f), shows: told(d).filter(x => x.m === f.id || (x.two && x.p1 === f.id)).map(x => x.name.trim()) })),
    homes: homesOf(d).map(h => ({ area: line(h.area), layout: line(h.lay), said: line(h.say) })),
    missing: knownOf(d, series, b).missing,
    rules: ['Say only what is on this card.', 'If it is under missing, say we will check. Never guess a size, a material, a warranty or a price.', 'Only when for_customers is true may a customer be told the story.'],
  }
}
export type AiCard = ReturnType<typeof aiCard>
