// Marketing's products (Marketing View v2, 2026-12-27 — note 15; mig 20261227110000): what is said of each of them — its story,
// its spec, its photos, the homes it stands in, the series it belongs to —, how far that is, how a customer sees it, and the one
// card an AI reads. A product of 2990 is a model of its POS; one of Carres is typed here. Only what customers may see is on the
// card: no cost, no margin, no fact hidden from them, no home nobody pressed *Use* on. Pure.

import { clothsFromRow, fabricsFromRow, type Cloth, type Fabrics } from './fabrics'
import dayjs from 'dayjs'
import { rowsOf } from './board'
import { calledName } from './called'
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
  /** What a product costs is told on its pages, as its POS asks it; Carres's shows none either. */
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
/** What its parts make of a sofa (`shapeOf`, deliveries.ts). */
export const SHAPES = ['L-shape', '2-seater', '3-seater', 'Corner'] as const
export type HomeShape = (typeof SHAPES)[number]
/** What is known of a home it stands in: from its delivery, put right by Marketing. Every one may be missing. `parts`: the sofa's own, left to
 * right, as the ERP has them. */
export interface HomeFacts {
  layout?: string; shape?: HomeShape; seatSize?: string; fabricCode?: string; colour?: string; leg?: string; homeType?: string; town?: string
  /** 2026-12. */
  deliveredMonth?: string
  parts?: string[]
}
/** A home it stands in, shown to nobody until somebody pressed *Use* (`ok`, 2027-01-01; before, its owner was asked). `lost`: it came from the
 * POS, which has it no more — that is the POS's to give back. `from`: the driver's photo it is made of. With `facts`, `area` and `lay` are
 * what they say of the town and the layout. */
export interface Home extends Shot { area: string; lay: string; say: string; ok: boolean; lost?: true; from?: string; facts?: HomeFacts; /** One of the best: it stands first wherever homes are shown, and an AI sends it first. */ pin?: true }
/** A story written here and set aside: who wrote on it last, and when. */
export interface Aside { id: string; at: string; by: string }
/** What SKU Master knows, as it says it. */
/** `pieces`: a sofa's, by their codes in the POS. `sets`: the sofas it is sold as there at one price (its combos), each by its pieces. `cloths`: the fabric series it comes in. */
export interface Options { sizes: string[]; pieces?: string[]; sets?: string[][]; cloths?: Cloth[]; modules: number | null; divan: string[]; total: string[]; thick: number | null; legs: string[]; fabrics: number | null }
/** One of those facts in words. */
export interface Fact { id: string; name: string; v: string }
/** What the POS's tablets go by: the series it was last published in — picked here, or the one the POS has it in (`by`) —, and whether it
 * had a story then. */
export interface Shown { by: 'here' | 'pos'; series: string | null; story: boolean; held?: true }
/** Where what is published of it stands on the tablets, once the POS reads from here: there (`on`), on its way, not taken there (`other`),
 * taken back and not gone yet, turned off in the POS; null: nothing is there, and nothing goes. `at`: when the POS asked last; `quiet`: a
 * while ago. */
export interface Tablet { is: 'on' | 'way' | 'other' | 'leaving' | 'off' | null; at: string; quiet: boolean }
/** Whether the POS's catalogue has the very photo that stands here — or none, where none stands here. `asked`: when the Houzs ERP, which the POS has its
 * catalogue from, asked last; `quiet`: a while ago. */
export interface PosPhotoIs { in: boolean; asked: string; quiet: boolean }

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
  /** What the POS asks for this very design, where its series says "from". */
  asks: number | null
  rev: number
  /** Something is written of it. */
  told: boolean
  /** …a story among it. */
  story: boolean
  /** Published. */
  live: boolean
  /** null: nothing of it was published yet, or no tablet reads of it (typed here). */
  shown: Shown | null
  /** The picture a list knows it by (`listed`); of a whole product, its story's (`faceOf`). */
  face: Shot | null
}
/** A product, whole. */
export interface ProductDoc extends ProductRow {
  /** The photo its POS shows of it in its catalogue (2027-01-02, mig 20270110100000): always a file of its own, and none of its story's. It waits for no
   * *Publish*. One typed here is in no POS: it has none. */
  posPhoto: Shot | null
  /** null: nobody here ever said which, it is typed here, or the ERP is not told yet. */
  posPhotoIs: PosPhotoIs | null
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
  /** What its kind is covered for: said where its own Warranty says nothing (`rowsSeen`). */
  warranty: string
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

/** `price`: what the POS asks for each of its products, or, `from`, the least it does; one made here has none. */
export interface Series { id: string; no: number | null; name: string; text: string; tone: string; feat: string; price: number | null; from: boolean; shade: number; rev: number; by: string; at: string }
export interface NameGroup { name: string; items: string[] }
/** What each kind of a brand's products is covered for (31 Dec 2026, mig 20261231070000): written once, and said by every product of the
 * kind that says nothing else. `rev`: the count all of them are saved on. */
export interface Warranties { rev: number; of: Record<string, string>; by: string; at: string }
/** A brand's page: which of Marketing's companies it is (its files in the Library), its series, its products, the names an item
 * of a story is offered and the warranty, by kind. */
export interface Shop { co: string; feed: boolean; series: Series[]; names: Record<string, NameGroup[]>; warranty: Warranties; fabrics: Fabrics; rows: ProductRow[] }

// ── What each kind is asked in its spec, until somebody writes it otherwise ──

// The same names on every product of a kind (Loo, 2 January 2027: where a product is from, how large it is, how it sits), so that one is
// never missed, two can be held side by side, and Lead View's AI knows what each line is about. What is written in them is free.
const REST = ['Size', 'Material', 'Colour', 'Made in', 'Care', 'Warranty']
const ASKS: Record<string, readonly string[]> = {
  SOFA: ['Size', 'Seat feel', 'Seat height and depth', 'Material', 'Frame', 'Foam', 'Legs', 'Storage', 'Made in', 'Care', 'Warranty'],
  MATTRESS: ['Feel', 'Suitable for', 'Springs', 'Foam', 'Cover', 'Edge support', 'Trial', 'Made in', 'Care', 'Warranty'],
  BEDFRAME: ['Overall size', 'Headboard', 'Material', 'Frame', 'Storage', 'Max mattress thickness', 'Made in', 'Care', 'Warranty'],
  FABRIC_ACCESSORY: ['Size', 'Fits which sofa', 'Material', 'Made in', 'Care', 'Warranty'],
}
/** How a measure is written, so that each figure is read with its unit. */
const HINTS: Record<string, string> = {
  size: 'W … cm × D … cm × H … cm', 'overall-size': 'Queen: W … cm × L … cm × H … cm', 'seat-height-and-depth': 'Height … cm, depth … cm', 'max-mattress-thickness': '… cm',
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** Its rows, empty: each with the id its name gives it, so that two people who begin at once begin the same ones. */
export const asksOf = (kind: string): SpecRow[] => (ASKS[kind] ?? REST).map(name => ({ id: slug(name), name, v: '' }))
/** One of its kind's own rows: its name stays as every other product has it. */
export const isAsked = (kind: string, r: Pick<SpecRow, 'name'>) => (ASKS[kind] ?? REST).includes(r.name)
// What is filled in last, and by few: folded away until asked for (the same day: "UI 能够简化吗？要清楚明了").
const LATER: Record<string, readonly string[]> = {
  SOFA: ['Seat height and depth', 'Frame', 'Foam', 'Legs', 'Care'], MATTRESS: ['Foam', 'Cover', 'Edge support', 'Care'], BEDFRAME: ['Frame', 'Max mattress thickness', 'Care'], FABRIC_ACCESSORY: ['Care'],
}
export const isLater = (kind: string, name: string) => (LATER[kind] ?? []).includes(name)
/** Its kind's rows that it does not have: begun before there was one, or taken off. */
export const notAsked = (d: { kind: string; rows: readonly SpecRow[] }): SpecRow[] => asksOf(d.kind).filter(a => !d.rows.some(r => r.id === a.id || sameWords(r.name, a.name)))
/** One of them put back, in its place among the others. */
export function withAsked(kind: string, rows: readonly SpecRow[], add: SpecRow): SpecRow[] {
  if (rows.some(r => r.id === add.id || sameWords(r.name, add.name))) return [...rows]
  const order = asksOf(kind).map(a => a.name), at = order.indexOf(add.name)
  const next = at < 0 ? -1 : rows.findIndex(r => order.indexOf(r.name) > at)
  return next < 0 ? [...rows, add] : [...rows.slice(0, next), add, ...rows.slice(next)]
}
export const hintOf = (kind: string, r: Pick<SpecRow, 'name'>): string | undefined => (kind === 'SOFA' && r.name === 'Size' ? `3-seater: ${HINTS.size}` : isAsked(kind, r) ? HINTS[slug(r.name)] : undefined)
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
/** The seats a sofa comes with, and the sizes of a bed, as they are said. */
export const seatInches = (o: Pick<Options, 'sizes'>) => inches(o.sizes)
export const bedSizesOf = (o: Pick<Options, 'sizes'>) => [...SIZES.filter(([k]) => o.sizes.includes(k)).map(x => x[1]), ...real(o.sizes).filter(v => !SIZES.some(([k]) => k === v))]
const range = (l: readonly number[]) => (l.length > 2 ? `${inch(l[0])} to ${inch(l[l.length - 1])}` : l.map(inch).join(', '))

/** What a sofa's pieces make, as a customer says it: "1-seater, 2-seater, 3-seater, L-shape, Corner". Up to three seats: more is a matter of adding pieces.
 * '' where none of them is known. */
export function comesAs(pieces: readonly string[]): string {
  // Power and recliner seat as many as the plain one; an arm of another width too.
  const plain = pieces.map(p => p.toUpperCase().replace(/\((?:P|R)\)/g, '').replace(/\s/g, ''))
  const ends = (side: string) => plain.flatMap(p => { const m = /^(\d)[AB]\((LHF|RHF)\)$/.exec(p); return m?.[2] === side ? [Number(m[1])] : [] }), left = ends('LHF'), right = ends('RHF')
  const seats = new Set([...plain.flatMap(p => (/^\d(?:\.5)?S$/.test(p) ? [parseFloat(p)] : [])), ...left.flatMap(l => right.map(r => l + r)).filter(n => n <= 3)])
  return [...[...seats].sort((a, b) => a - b).map(n => `${n}-seater`), ...(plain.some(p => /^L\(/.test(p)) ? ['L-shape'] : []), ...(plain.includes('CNR') ? ['Corner'] : [])].join(', ')
}

/** One sofa by its pieces, as its size is told apart: "3-seater", "L-shape", "L-shape for 4" where it is larger than the usual one, "6 ft + 7 ft".
 * Power and recliner are as large as plain. Several whole sofas in one set are as many layouts. */
function layoutsOfSet(pieces: readonly string[]): string[] {
  const plain = pieces.map(p => p.toUpperCase().replace(/\((?:P|R|LHF|RHF)\)/g, '').replace(/\s/g, ''))
  const wholes = plain.filter(p => /^\d(?:\.\d)?S$/.test(p))
  if (wholes.length) return wholes.map(p => `${parseFloat(p)}-seater`)
  const long = plain.flatMap(p => { const m = /^(\d+(?:\.\d+)?)FT$/.exec(p); return m ? [`${m[1]} ft`] : p === 'CURVE' ? ['curve'] : [] })
  if (long.length) { const w = long.sort().join(' + '); return [w.charAt(0).toUpperCase() + w.slice(1)] }
  const chaise = plain.filter(p => p === 'L').length, corner = plain.includes('CNR')
  const seats = plain.reduce((n, p) => n + Number(/^(\d)(?:A|B|NA)$/.exec(p)?.[1] ?? 0), 0) + chaise + (corner ? 1 : 0)
  if (!seats) return []
  const name = corner ? (seats > 4 ? `Corner for ${seats}` : 'Corner') : chaise ? (seats > 3 ? `L-shape for ${seats}` : 'L-shape') : `${seats}-seater`
  return [plain.includes('CONSOLE') ? `${name} with console` : name]
}
/** The layouts it is sold as at one price, small to large, straight ones first. */
export function soldAs(o: Pick<Options, 'sets'>): string[] {
  const at = (l: string) => (/^Corner/.test(l) ? 200 : /^L-shape/.test(l) ? 100 : 0) + (parseFloat(l.replace(/^\D+/, '')) || 0) + (/console/.test(l) ? 0.1 : 0)
  return [...new Set((o.sets ?? []).flatMap(layoutsOfSet))].sort((a, b) => at(a) - at(b))
}

/** Its facts, in the order they are read; one SKU Master has nothing of is not there. */
export function factsOf(d: { kind: string; options: Options }): Fact[] {
  const { sizes, pieces, modules, divan, total, thick, legs, fabrics } = d.options
  const size = d.kind === 'SOFA' ? inches(sizes).map(inch).join(', ')
    : bedSizesOf(d.options).join(', ')
  const comes = comesAs(pieces ?? []) || soldAs(d.options).join(', ')
  const bare = real(legs).filter(v => !/\d/.test(v)).map(v => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase())
  const leg = [...bare.filter(v => v === 'No leg'), ...inches(legs).map(inch), ...bare.filter(v => v !== 'No leg')].join(', ')
  return ([
    ['sizes', d.kind === 'SOFA' ? 'Seat size' : 'Size', size], comes ? ['modules', 'Modular', comes] : ['modules', 'Modules', modules ? String(modules) : ''], ['thick', 'Thickness', thick ? `${thick} cm` : ''],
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
const shownFrom = (v: unknown): Shown | null => (isObj(v) && (v.by === 'here' || v.by === 'pos') ? { by: v.by, series: str(v.series) || null, story: v.story === true, ...(v.held === true ? { held: true as const } : {}) } : null)
const STANDS: readonly Tablet['is'][] = ['on', 'way', 'other', 'leaving', 'off']
const tabletFrom = (v: unknown): Tablet | null => (isObj(v) ? { is: STANDS.find(x => x === v.is) ?? null, at: str(v.at), quiet: v.quiet === true } : null)
const posPhotoFrom = (v: unknown): PosPhotoIs | null => (isObj(v) ? { in: v.in === true, asked: str(v.asked), quiet: v.quiet === true } : null)
const LAYS: readonly Lay[] = ['text', 'wide', 'left', 'right']
const secOf = (x: Row): Section => ({
  id: str(x.id), lay: LAYS.find(l => l === x.lay) ?? 'text', tint: x.tint === true, hide: x.hide === true,
  ...(x.own === 'text' || x.own === 'pic' ? { own: x.own, h: str(x.h), t: str(x.t), m: str(x.m) || null } : {}),
})
const lineOf = (r: Row): Omit<ProductRow, 'face'> => ({
  key: str(r.key), name: str(r.name).replace(/\s+/g, ' ').trim(), kind: str(r.kind) || 'OTHER', code: str(r.code) || null, on: r.on === true, typed: r.typed === true, skus: num(r.skus) ?? 0,
  series: str(r.series) || null, asks: num(r.asks), rev: num(r.rev) ?? 0, told: r.told === true, story: r.story === true, live: r.live === true, shown: shownFrom(r.shown),
})
export const rowFromRow = (r: Row): ProductRow => ({ ...lineOf(r), face: isObj(r.face) ? { ...shotOf(r.face), mime: str(r.face.mime) || 'image/jpeg' } : null })

const SAID = ['layout', 'seatSize', 'fabricCode', 'colour', 'leg', 'homeType', 'town'] as const
/** What is known of a home, always in the same order, without what says nothing; undefined: nothing is. */
export function homeFacts(v: unknown): HomeFacts | undefined {
  if (!isObj(v)) return undefined
  const facts: HomeFacts = {}
  for (const k of SAID) if (str(v[k]).trim()) facts[k] = str(v[k])
  const shape = SHAPES.find(x => x === v.shape)
  if (shape) facts.shape = shape
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(str(v.deliveredMonth))) facts.deliveredMonth = str(v.deliveredMonth)
  if (strings(v.parts).length) facts.parts = strings(v.parts)
  return Object.keys(facts).length ? facts : undefined
}
export function homeFromRow(h: Row): Home {
  const facts = homeFacts(h.facts)
  return {
    ...shotOf(h), area: str(h.area), lay: str(h.lay), say: str(h.say), ok: h.ok === true, ...(h.lost === true ? { lost: true as const } : {}), ...(str(h.from) ? { from: str(h.from) } : {}), ...(facts ? { facts } : {}), ...(h.pin === true ? { pin: true as const } : {}),
  }
}

export function productFromRow(v: unknown): ProductDoc | null {
  if (!isObj(v) || !str(v.key)) return null
  const o = isObj(v.options) ? v.options : {}
  const pos = isObj(v.pos) ? v.pos : null
  const line = lineOf(v)
  const doc = {
    ...line,
    options: { sizes: strings(o.sizes), pieces: strings(o.pieces), sets: (Array.isArray(o.sets) ? o.sets : []).map(strings).filter(x => x.length), cloths: clothsFromRow(o.cloths), modules: num(o.modules), divan: strings(o.divan), total: strings(o.total), thick: num(o.thick), legs: strings(o.legs), fabrics: num(o.fabrics) },
    items: rowsOf(v.items).map(itemOf), secs: Array.isArray(v.secs) ? rowsOf(v.secs).map(secOf) : null,
    rows: Array.isArray(v.rows) ? rowsOf(v.rows).map(r => ({ id: str(r.id), name: str(r.name), v: str(r.v) })) : asksOf(line.kind),
    off: strings(v.off), photos: rowsOf(v.photos).map(shotOf), hero: str(v.hero) || null,
    homes: rowsOf(v.homes).map(homeFromRow), homesOn: v.homesOn !== false, warranty: str(v.warranty),
    telling: str(v.telling), kept: rowsOf(v.kept).map((k): Aside => ({ id: str(k.id), at: str(k.at), by: calledName(str(k.by)) })),
    by: calledName(str(v.by)), at: str(v.at), pos: pos && str(pos.seen) ? { seen: str(pos.seen), at: str(pos.at), same: pos.same === true } : null, tablet: tabletFrom(v.tablet),
    posPhoto: isObj(v.posPhoto) ? shotOf(v.posPhoto) : null, posPhotoIs: posPhotoFrom(v.posPhotoIs),
  }
  return { ...doc, story: storyOf(doc), face: faceOf(doc) }
}

export const seriesFromRow = (s: Row): Series => ({
  id: str(s.id), no: num(s.no), name: str(s.name), text: str(s.text), tone: str(s.tone), feat: str(s.feat), price: num(s.price), from: s.from === true, shade: num(s.shade) ?? 0, rev: num(s.rev) ?? 1, by: calledName(str(s.by)), at: str(s.at),
})
export const groupsFromRow = (v: unknown): NameGroup[] => rowsOf(v).map(g => ({ name: str(g.name), items: strings(g.items) }))
export const warrantiesFromRow = (v: unknown): Warranties => {
  const w = isObj(v) ? v : {}
  return { rev: num(w.rev) ?? 0, of: Object.fromEntries(Object.entries(isObj(w.of) ? w.of : {}).filter((x): x is [string, string] => typeof x[1] === 'string')), by: calledName(str(w.by)), at: str(w.at) }
}
export const EMPTY_SHOP: Shop = { co: '', feed: false, series: [], names: {}, warranty: warrantiesFromRow(null), fabrics: fabricsFromRow(null), rows: [] }
export function shopFromRow(v: unknown): Shop {
  if (!isObj(v)) return EMPTY_SHOP
  return {
    co: isObj(v.co) ? str(v.co.id) : '', feed: v.feed === true, series: rowsOf(v.series).map(seriesFromRow), rows: rowsOf(v.rows).map(rowFromRow),
    names: Object.fromEntries(Object.entries(isObj(v.names) ? v.names : {}).map(([k, g]) => [k, groupsFromRow(g)])), warranty: warrantiesFromRow(v.warranty), fabrics: fabricsFromRow(v.fabrics),
  }
}

// ── How far it is ───────────────────────────────────────────────────────────

/** No info: nothing is written yet. Draft: only Marketing sees it. Published: it may be told — by Marketing and its AI, and on 2990's
 * tablets once the POS reads from here; a story of the POS's by itself, what is written here once somebody says so. */
export type Is = 'none' | 'draft' | 'live'
export const IS: Record<Is, { name: string; rank: number }> = { none: { name: 'No info', rank: 0 }, draft: { name: 'Draft', rank: 1 }, live: { name: 'Published', rank: 2 } }
/** An item says something once it has a name and its short text. */
export const filled = (x: Pick<StoryItem, 'name' | 't'>) => !!(x.name.trim() && x.t.trim())
export const storyOf = (d: Pick<ProductDoc, 'items'>) => d.items.some(filled)
export const toldOf = (d: Pick<ProductDoc, 'items' | 'rows'>) => storyOf(d) || d.rows.some(r => !!r.v.trim())
export const isOf = (p: Pick<ProductRow, 'told' | 'live'>): Is => (!p.told ? 'none' : p.live ? 'live' : 'draft')

export const isFilm = (f: Pick<Shot, 'mime'>) => f.mime.startsWith('video/')
export const shotBy = (d: Pick<ProductDoc, 'photos'>, id: string | null | undefined): Shot | null => (id ? d.photos.find(p => p.id === id) ?? null : null)
/** The picture it is known by: the main one, else the first its story shows, else its first. */
export function faceOf(d: Pick<ProductDoc, 'photos' | 'hero' | 'items'>): Shot | null {
  const drawn = (id: string | null) => { const f = shotBy(d, id); return f && !isFilm(f) ? f : null }
  return drawn(d.hero) ?? d.items.map(x => drawn(x.m)).find(Boolean) ?? d.photos.find(f => !isFilm(f)) ?? null
}
/** The picture a list knows it by: of 2990's the photo its POS shows — none there, none here —; of one typed here, which is in no POS, its main photo. */
export const listed = (d: Pick<ProductDoc, 'posPhoto' | 'typed' | 'photos' | 'hero' | 'items'>): Shot | null => (d.typed ? faceOf(d) : d.posPhoto)
/** What a list says of a product as it stands now. */
export const rowOf = (d: ProductDoc): ProductRow => ({
  key: d.key, name: d.name, kind: d.kind, code: d.code, on: d.on, typed: d.typed, skus: d.skus, series: d.series, asks: d.asks, rev: d.rev, told: toldOf(d), story: storyOf(d), live: d.live, shown: d.shown, face: listed(d),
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
/** What a product costs a customer, as the POS asks it: this design's own price where its series says "From", else its series'; '' where
 * none is known. */
export const priceWords = (p: Pick<ProductRow, 'asks'>, s: Series | null) => (s?.from && p.asks ? `RM ${rm(p.asks)}` : seriesPrice(s))
/** The figure alone, as a page sets it: large, its RM small before it. */
export function priceFigure(p: Pick<ProductRow, 'asks'>, s: Series | null): { rm: string; figure: string } | null {
  const words = priceWords(p, s)
  return !words ? null : s?.from ? { rm: '', figure: words } : { rm: 'RM', figure: words.slice(3) }
}
/** The words of a series name a price, and it is not the one the POS has for it: "RM2,990", where that asks RM 3,990. */
export const otherPrice = (words: string, s: Pick<Series, 'price'>) =>
  !!s.price && [...words.matchAll(/\bRM\s*(\d[\d,]*(?:\.\d+)?)/gi)].some(m => Number(m[1].replace(/,/g, '')) !== s.price)
/** Which colours a story of it wears, and its tile (`globals.css`, data-pv): the POS's own for its three series, Carres's for
 * all of Carres; a series made here has a tile of the next colour, its stories the plain look. */
export const lookOf = (b: BrandId, s: Series | null) => (b === 'carres' ? 'car' : s?.no === 2 || s?.no === 3 ? String(s.no) : '0')
export const tileOf = (s: Series | null) => (!s ? 'none' : s.no === 2 || s.no === 3 ? String(s.no) : s.no ? '0' : `s${s.shade % 4}`)

// ── On the POS's tablets (round 2, 2026-12-27 — mig 20261227223000) ─────────────────────────────────────────────────────

/** The POS's number of a series; 0 for none, and for one it does not know. */
const posNo = (id: string | null, all: readonly Series[]) => { const no = all.find(s => s.id === id)?.no ?? 0; return no <= 3 ? no : 0 }
/** What the tablets go by once *Publish* is pressed as it stands. */
export const shownNow = (d: Pick<ProductDoc, 'series' | 'items'>): Shown => ({ by: 'here', series: d.series, story: storyOf(d) })
const moved = (p: Pick<ProductRow, 'live' | 'shown' | 'series'>, all: readonly Series[]) => p.live && !!p.shown && posNo(p.series, all) !== posNo(p.shown.series, all)
/** Published, and since put in another series, or given its first story — or its spec was a draft when the POS's story became ours
 * (`held`): the tablets go on showing what they show until it is published again. */
export const waits = (p: Pick<ProductRow, 'live' | 'shown' | 'series' | 'story'>, all: readonly Series[]) => moved(p, all) || (p.live && !!p.shown && ((p.story && !p.shown.story) || !!p.shown.held))
/** The series a customer is told it is in: while another one waits for *Publish*, the one the tablets have it in. */
export const toldIn = (p: Pick<ProductRow, 'live' | 'shown' | 'series'>, all: readonly Series[]): Series | null => all.find(s => s.id === (moved(p, all) ? p.shown!.series : p.series)) ?? null
/** What a tablet shows of it (`mkt_product_news`): the price that goes with its story — none in a series the POS does not know —, or its
 * spec alone. */
const shows = (p: Pick<ProductRow, 'asks'>, at: Pick<Shown, 'series' | 'story'>, all: readonly Series[]) =>
  (!at.story ? 'its spec' : (posNo(at.series, all) && priceWords(p, all.find(s => s.id === at.series) ?? null)) || 'no price')

/** What stands beside Publish of the tablets, in two short lines: what they will show, before it is pressed; where it stands, once the
 * POS reads from here — never that it is on its way while the POS does not ask. null: nothing is to be said. `when`: a time as the page
 * writes one. Of a product that is not published they have at most the homes it stands in, which wait for no *Publish*. */
export function tabletWords(d: ProductDoc, all: readonly Series[], when: (at: string) => string): [string, string] | null {
  if (d.typed) return null
  const asked = d.tablet?.quiet ? `The POS last asked ${when(d.tablet.at)}` : ''
  if (d.tablet?.is === 'leaving') return asked ? ['Still on the tablets', asked] : ['Leaving', 'the tablets']
  if (!d.story && !d.rows.some(r => r.name.trim() && r.v.trim())) {
    switch (d.live ? null : d.tablet?.is) {
      case 'on': return ['Its homes on the tablets', d.tablet!.at ? when(d.tablet!.at) : '']
      case 'way': return asked ? ['Its homes not on the tablets yet', asked] : ['Its homes on their way', 'to the tablets']
      case 'other': return ['Its homes not on the tablets', '']
      case 'off': return ['Off in the POS', '']
      default: return null
    }
  }
  const to = shows(d, d, all)
  if (!d.live) return ['The tablets will show', d.tablet?.is === 'on' ? `${to}, now its homes` : to]
  if (waits(d, all)) {
    const now = shows(d, { series: d.shown!.series, story: d.shown!.story && d.story }, all)
    if (d.shown!.held && posNo(d.series, all) === posNo(d.shown!.series, all)) return ['Its spec', 'waits for Publish']
    // At the same price: it is the series that changes.
    const named = (id: string | null) => (posNo(id, all) ? shortSeries(all.find(s => s.id === id)!.name) : NO_SERIES)
    return ['The tablets will show', to === now ? `${named(d.series)}, now ${named(d.shown!.series)}` : `${to}, now ${now}`]
  }
  switch (d.tablet?.is) {
    case 'on': return ['On the tablets', d.tablet.at ? when(d.tablet.at) : '']
    case 'way': return asked ? ['Not on the tablets yet', asked] : ['On its way', 'to the tablets']
    case 'other': return ['Not on the tablets', '']
    case 'off': return ['Off in the POS', '']
    default: return null
  }
}

/** What is said of its photo while the POS has another one: that it is on its way, or, taken off here, that the POS shows it still — and, while nobody asks for it, since when (`tip`). */
export const photoWords = (d: Pick<ProductDoc, 'posPhoto' | 'posPhotoIs'>, when: (at: string) => string): { words: string; tip?: string } | null => {
  const is = d.posPhotoIs
  if (!is || is.in) return null
  const words = !d.posPhoto ? 'Photo still in the POS' : is.quiet ? 'Photo not in the POS yet' : 'Photo on its way'
  return { words, ...(is.quiet && is.asked ? { tip: `Last asked ${when(is.asked)}` } : {}) }
}

/** What stands under a product's name while it is looked for. */
export const findsProduct = (p: ProductRow) => `${p.name} ${p.code ?? ''} ${kindName(p.kind)}`.toLowerCase()
/** A name as anybody writes it: "AM-9015", "am 9015" and "AM9015" are one; letters of any language count (`mkt_product_word`). */
export const fold = (s: string) => s.toLowerCase().replace(/[\s\x20-\x2f\x3a-\x60\x7b-\xbf\u2010-\u2027]+/g, '')
/** The product somebody means: by its id, its name or its code, however it is written. */
export function meantBy(rows: readonly ProductRow[], word: string): ProductRow | null {
  const w = fold(word)
  return rows.find(r => r.key === word.toLowerCase()) ?? (w ? rows.find(r => fold(r.name) === w) ?? rows.find(r => r.code && fold(r.code) === w) ?? null : null)
}
/** How a product is named in an address: by its name while no other goes by it, else by its id. */
export const wordFor = (rows: readonly ProductRow[], p: Pick<ProductRow, 'key' | 'name'>) => (meantBy(rows, p.name)?.key === p.key && rows.filter(r => fold(r.name) === fold(p.name)).length === 1 ? p.name : p.key)
/** `deliveries`: the photos drivers took of them (Product › From deliveries). */
export const productHref = (b: BrandId | null, more: { model?: string; series?: string; deliveries?: boolean } = {}) => {
  const q = new URLSearchParams(Object.entries({ brand: b ?? undefined, ...more, deliveries: more.deliveries ? '1' : undefined }).filter((x): x is [string, string] => !!x[1])).toString()
  return `/marketing/product${q ? `?${q}` : ''}`
}

// ── As customers see it ─────────────────────────────────────────────────────

const has = (s: string) => !!s.trim()
export const told = (d: Pick<ProductDoc, 'items'>) => d.items.filter(filled)
export const sameWords = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** A spec's rows as they are read: the first called Warranty, where nobody wrote it, says what its kind is covered for (`given`) —
 * `mkt_product_rows_seen`, held to the same cases (tests/member-sql/marketing-warranty.json). It makes no product one that is told of:
 * how far it is goes by what was written of it (`toldOf`). */
export function rowsSeen(d: Pick<ProductDoc, 'rows' | 'warranty'>): (SpecRow & { given?: true })[] {
  const at = has(d.warranty) ? d.rows.findIndex(r => sameWords(r.name, 'Warranty')) : -1
  return at < 0 || has(d.rows[at].v) ? d.rows : d.rows.map((r, i) => (i === at ? { ...r, v: d.warranty, given: true as const } : r))
}
/** The facts they see: SKU Master's that are not hidden, then what Marketing filled in. */
export const specsOf = (d: ProductDoc): Fact[] => [...factsOf(d).filter(f => !d.off.includes(f.id)), ...rowsSeen(d).filter(r => has(r.name) && has(r.v))]
/** The homes they see: only those in use, the pinned ones first. */
export const homesOf = (d: Pick<ProductDoc, 'homes' | 'homesOn'>) => (d.homesOn ? pinnedFirst(d.homes.filter(h => h.ok)) : [])
/** Pinned first, the rest in the order they have — as the database keeps them (`mkt_homes_pinned_first`). */
export const pinnedFirst = <H extends Pick<Home, 'pin'>>(homes: readonly H[]): H[] => [...homes.filter(h => h.pin), ...homes.filter(h => !h.pin)]
/** What is known of a home, one of before among them: what its area and layout say. */
export const knownOfHome = (h: Pick<Home, 'area' | 'lay' | 'facts'>): HomeFacts => h.facts ?? homeFacts({ town: h.area, layout: h.lay }) ?? {}
export const sofaWords = (s: Pick<HomeFacts, 'layout' | 'colour'>) => [s.layout, s.colour].map(x => x?.trim()).filter(Boolean).join(' · ')
export const placeWords = (f: Pick<HomeFacts, 'homeType' | 'town'>) => [f.homeType, f.town].map(x => x?.trim()).filter(Boolean).join(', ')
/** What a customer reads of a home: its sofa, and where it stands since when. `open`: on a link, which anybody may open — condo or landed alone, neither the town nor the
 * month (Loo, 2027-01-01; nobody is asked any more whether we may). */
export function homeWords(h: Pick<Home, 'area' | 'lay' | 'facts'>, open = false): [sofa: string, place: string] {
  const { deliveredMonth: month, ...f } = knownOfHome(h)
  return [sofaWords(f) || 'A customer’s home', open ? f.homeType?.trim() ?? '' : [placeWords(f), month ? dayjs(`${month}-01`).format('MMM YYYY') : ''].filter(Boolean).join(' · ')]
}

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
    { name: 'Spec', list: rowsSeen(d).filter(r => has(r.name)).map(r => either(has(r.v), r.name.trim(), r.v.trim(), { to: 'row', id: r.id })) },
    { name: 'Story', list: d.items.length ? d.items.map(x => either(filled(x), x.name.trim() || 'No name yet', '', { to: 'item', id: x.id })) : ['About', 'Featured'].map(name => ({ name, gap: true as const, goal: { to: 'start', name } })) },
    { name: 'Photos', list: d.photos.length ? d.photos.map((f, i) => ({ name: `${isFilm(f) ? 'Video' : 'Photo'} ${i + 1}`, shot: f, goal: { to: 'photos' } as const })) : [{ name: 'Photo', gap: true, goal: { to: 'photos' } }] },
    { name: 'Homes', list: good.length ? good.map((h, i) => ({ name: [`Home ${i + 1}`, sofaWords(knownOfHome(h))].filter(Boolean).join(', '), shot: h, goal: { to: 'homes' } as const })) : [{ name: 'Customer’s home', gap: true, goal: { to: 'homes' } }] },
  ].filter(p => p.list.length) as KnownPart[]
  const all = parts.flatMap(p => p.list.map(k => ({ ...k, part: p.name }))).filter(k => !k.off)
  const gaps = all.filter(k => k.gap)
  // An item is named to an AI once it says something. Until one does, all that is missing is a story.
  const says = (k: (typeof gaps)[number]) => (k.goal?.to === 'item' ? (d.items.some(filled) ? [] : [k.part]) : [k.part === k.name ? k.name : `${k.part}: ${k.name}`])
  return { parts, on: all.length - gaps.length, all: all.length, missing: [...new Set(gaps.flatMap(says))] }
}
/** Turned on and off in its POS; one typed here, on sale or not. */
export const onWords = (p: Pick<ProductRow, 'on' | 'typed'>) => `${p.on ? 'On' : 'Off'} ${p.typed ? 'sale' : 'in POS'}`

/** A home as an AI reads it, without what nobody knows of it. `photo`: which one it is — the id of the home, whose file is the version customers see. */
function homeCard(h: Home) {
  const f = knownOfHome(h)
  const all = { layout: f.layout, shape: f.shape, seat_size: f.seatSize, colour: f.colour, fabric_code: f.fabricCode, legs: f.leg, home: f.homeType, town: f.town, delivered: f.deliveredMonth, said: h.say }
  return { photo: h.id, ...(h.pin ? { preferred: true } : {}), ...(Object.fromEntries(Object.entries(all).flatMap(([k, v]) => (v?.trim() ? [[k, v.trim()]] : []))) as Partial<Record<keyof typeof all, string>>) }
}
/** The card itself, as an agent reads it and as it is copied: the same for every product of every brand. */
export function aiCard(d: ProductDoc, series: Series | null, b: Brand) {
  const line = (s: string) => s.trim() || null
  const no = (id: string | null) => d.photos.findIndex(f => f.id === id) + 1 || null
  return {
    brand: b.name, product: d.name, kind: kindName(d.kind), ...(d.code ? { code: d.code } : {}), on_sale: d.on, for_customers: d.live,
    series: series ? { name: shortSeries(series.name), description: line(series.text), tone: line(series.tone), features: line(series.feat) } : null,
    price: b.priced ? priceWords(d, series) || null : 'not shown, ask the showroom',
    options: Object.fromEntries(factsOf(d).filter(f => !d.off.includes(f.id)).map(f => [f.name, f.v])),
    spec: Object.fromEntries(rowsSeen(d).filter(r => has(r.name)).map(r => [r.name.trim(), line(r.v)])),
    story: told(d).map(x => ({ item: x.name.trim(), heading: line(x.h), text: x.t.trim(), read_more: line(x.f), ...(x.two ? { positions: [x.b1.trim() || 'Position 1', x.b2.trim() || 'Position 2'] } : {}), photo: no(x.m) })),
    photos: d.photos.map((f, i) => ({ photo: i + 1, main: f.id === d.face?.id, video: isFilm(f), shows: told(d).filter(x => x.m === f.id || (x.two && x.p1 === f.id)).map(x => x.name.trim()) })),
    homes: homesOf(d).map(homeCard),
    missing: knownOf(d, series, b).missing,
    rules: [
      'Say only what is on this card.', 'If it is under missing, say we will check. Never guess a size, a material, a warranty or a price.', 'Only when for_customers is true may a customer be told the story.',
      'The homes are real ones this product was delivered to. Each was put in use by Marketing and may be shown to a customer, also when for_customers is false. No other photo of a home may.',
      'Homes marked preferred are the ones Marketing likes best. Send those before any other, unless the customer asked for something they do not show.',
      'Say the layout and the colour of a home as they are written here. When the customer asked for another, say that this one is different, and how.',
      'To a customer say condo or landed at most: never the town, the month, a name, an address or an order number.',
    ],
  }
}
export type AiCard = ReturnType<typeof aiCard>
