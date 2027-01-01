// Lead View › AI Agent › Tools: what a 2990's Home product costs a customer, worked out as its POS does (2027-01-01). A sofa goes through
// the POS's own rules, carried over as they stand (pos-pricing.mjs): the sets it is sold in first, then the fabric's price level, then the
// fabric's add-on. What the POS would not sell, or would price two ways, has no price here: nobody is told a figure it might not be. Pure.

import { fold } from '@/lib/marketing/stories'
import {
  analyzeSofa, canonicalConversion, completeWithoutArms, computeSofaPrice, detectBundle, fabricTierAddon, findModule, groupSofas, mirrorCode, modulesIn, resolveFabricTierOverride, sofaCompartmentsFromPriceBook,
  sofaModulePriceBookFromSkus, standing, ways, type Cell, type PriceLevel, type Pricing, type SetRow,
} from './pos-pricing.mjs'
import { LEVELS, type AddOn, type Catalogue, type Price, type Product, type SofaSet } from './catalogue'

/** The fabrics of a product that cost the same: one price level, one add-on. */
export interface Group { level: PriceLevel; addOn: AddOn; series: Array<{ name: string; colours: string[] }> }
/** One sofa it is sold as. `codes`: its pieces, left to right as one faces it, standing one way round. */
export interface Layout {
  codes: string[]
  name: string
  shape: 'straight' | 'L-shape' | 'corner'
  /** 0: not known. */
  seats: number
  /** It has a power or a recliner seat. */
  moves: boolean
  /** alike: the same whichever way one looks at it. either: made the other way round too, at the same price in every size and fabric. one: this price is for this way round alone. */
  round: 'alike' | 'either' | 'one'
  set: SofaSet | null
}
/** RM, or why there is none: no such sofa, a piece without a price, or cushions it cannot be sold without. */
export type Quote = { rm: number } | { no: 'shape' | 'price' | 'cushions' }

const sen = (rm: number) => Math.round(rm * 100)
/** What is worked out once of a catalogue stays with it, and goes with it. */
const kept = <K extends object, V>(make: (k: K) => V) => { const at = new WeakMap<K, V>(); return (k: K) => { let v = at.get(k); if (v === undefined) at.set(k, v = make(k)); return v } }

// ── The fabrics it comes in ──────────────────────────────────────────────────

/** Only what Modular ticks for it and is still made; the ones that cost the same together, cheapest level first. */
export function groupsOf(cat: Catalogue, p: Product): Group[] {
  const bed = p.kind === 'BEDFRAME', by = new Map<string, Group>()
  for (const code of p.options.fabrics) {
    const f = cat.fabrics.get(code)
    if (!f) continue
    const level = bed ? f.bed : f.sofa, addOn = bed ? f.bedAddOn : f.sofaAddOn, key = `${level} ${addOn}`
    const g = by.get(key) ?? by.set(key, { level, addOn, series: [] }).get(key)!
    const s = g.series.find(x => x.name === f.series) ?? (g.series.push({ name: f.series, colours: [] }), g.series.at(-1)!)
    if (f.colour && !s.colours.includes(f.colour)) s.colours.push(f.colour)
  }
  const rank = (g: Group) => LEVELS.findIndex(l => l.level === g.level) * 10 + ['none', 'A', 'B'].indexOf(g.addOn)
  return [...by.values()].sort((a, b) => rank(a) - rank(b))
}

// ── A sofa ───────────────────────────────────────────────────────────────────

const HEIGHT = /^\d/
/** Its seat sizes, smallest first; 24 where Modular ticks none, as the POS has it. */
export const seatSizes = (p: Product) => (p.options.sizes.length ? [...new Set(p.options.sizes)].sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0)) : ['24'])
export const seatWords = (size: string) => (HEIGHT.test(size) ? size.split('_').map(s => `${parseFloat(s)}″`).join(' + ') : 'one size')

const rowsFor = kept((p: Product) => p.skus.map(s => ({
  code: s.code, sellPriceSen: null, seatHeightPrices: s.prices.flatMap(x => (x.h && x.t ? [{ height: x.h, tier: x.t, priceSen: 0, sellingPriceSen: sen(x.p) }] : [])),
})))
const inSen = (by: Record<string, number> | undefined) => Object.fromEntries(Object.entries(by ?? {}).map(([h, rm]) => [h, sen(rm)]))
/** Its sets, in the order the POS takes them: that order is the feed's, so their start days say nothing more. */
const setsFor = kept((p: Product) => p.sets.map((s): SetRow => ({
  id: s.id, baseModel: s.base, modules: s.slots, tier: 'PRICE_2', customerId: null, effectiveFrom: '2000-01-01', createdAt: String(1_000_000 - s.order).padStart(7, '0'),
  ...(s.includes.length ? { accessories: s.includes.map(i => ({ modelId: i.id, qty: i.qty ?? 0 })) } : {}),
  pricesByHeight: inSen(s.prices.PRICE_2), tierPrices: Object.fromEntries(LEVELS.filter(l => l.level !== 'PRICE_2' && s.prices[l.level]).map(l => [l.level, { pricesByHeight: inSen(s.prices[l.level]) }])),
})))
const books = kept((p: Product) => { const at = new Map<string, Pick<Pricing, 'compartments' | 'compartmentsAt'>>(); return (size: string) => {
  let b = at.get(size)
  if (!b) {
    const book = sofaModulePriceBookFromSkus(rowsFor(p), p.code ?? '', size)
    at.set(size, b = { compartments: sofaCompartmentsFromPriceBook(book), compartmentsAt: s => sofaCompartmentsFromPriceBook(book.at!(s)) })
  }
  return b
} })
const pricingOf = (p: Product, size: string, level: PriceLevel): Pricing => ({ ...books(p)(size), bundles: [], reclinerUpgradeSen: 0, combos: setsFor(p), fabricTier: level, comboHeight: size, baseModel: '' })

/** One sofa that can be ordered: its pieces join, with an arm at each end where the product needs one. */
function whole(p: Product, cells: Cell[], size: string): 'yes' | 'bare' | null {
  if (groupSofas(cells, size).length !== 1) return null
  const a = analyzeSofa(cells, size)
  return a.closed ? 'yes' : p.options.armsOptional && completeWithoutArms({ group: cells, violations: a.violations }) ? 'bare' : null
}
const makes = (p: Product, size: string) => (codes: string[]) => { const cells = standing(codes, size); return !!cells && !!whole(p, cells, size) }

let ids = 0
/** What its pieces come to at a level, without the fabric's add-on. */
export function sofaPrice(p: Product, codes: string[], size: string, level: PriceLevel, set: SofaSet | null = null): Quote {
  if (size.includes('_')) {
    // Two seat sizes in one sofa: sold as that set alone, and only where Modular lets this product mix them.
    const rm = p.options.mixed ? set?.prices[level]?.[size] : undefined
    return rm ? { rm } : { no: 'price' }
  }
  const cells = codes.every(c => findModule(c)) ? standing(codes, size) : null
  const stands = cells && whole(p, cells, size)
  if (!cells || !stands) return { no: 'shape' }
  const cushions = set?.includes ?? []
  if (p.options.needs.length && !cushions.length) return { no: 'cushions' }
  const pricing = {
    ...pricingOf(p, size, level), ...(cushions.length ? { accessories: cushions.flatMap(i => Array.from({ length: i.qty ?? 0 }, () => ({ id: `c${ids++}`, modelId: i.id, cellId: cells[0].id!, priceSen: 0 }))) } : {}),
  }
  const total = (at: Cell[]) => {
    const r = computeSofaPrice(at, size, pricing)
    // Cushions are paid for by the set that covers them, or the sofa is not that set.
    return r.unpricedCellIds.length || r.total <= 0 || (cushions.length && !r.groups.some(g => g.comboIds.includes(set!.id))) ? null : r.total
  }
  const asLaid = total(cells)
  // A sofa put together by hand is written in its standard pieces where that is the same sofa (1A + 1A as 2A).
  const bundle = stands === 'yes' && !cushions.length ? detectBundle(codes) : null
  const standard = bundle && canonicalConversion(cells, bundle, size, () => `c${ids++}`)
  const byHand = (standard && total(standard)) ?? asLaid
  if (asLaid === null && byHand === null) return { no: 'price' }
  // As a set of this name and as pieces put together it may come to two figures: then neither is said.
  return asLaid !== null && asLaid !== byHand && setNamed(p, codes) ? { no: 'price' } : { rm: (byHand ?? asLaid!) / 100 }
}
/** Is a set of it called exactly by these pieces? The tablet then offers both. */
const setNamed = (p: Product, codes: string[]) => p.sets.some(s => s.slots.every(x => x.length === 1) && s.slots.map(x => x[0]).join() === codes.join())

/** What the fabric adds to one sofa or bed frame, RM: a special amount for this product, or for a piece it has, comes in place of the usual. */
export function addOnRM(cat: Catalogue, p: Product, addOn: AddOn, codes: string[] = []): number {
  if (addOn === 'none') return 0
  const { sofa, bed, withPiece, ofModel } = cat.addOns
  const own = ofModel.get(fold(p.code ?? '')) ?? ofModel.get(fold(p.name)) ?? null
  const two = (x: { A: number | null; B: number | null }) => ({ tier2Delta: x.A, tier3Delta: x.B })
  const special = p.kind === 'BEDFRAME' ? own && two(own) : resolveFabricTierOverride(codes, own && two(own), new Map([...withPiece].map(([c, x]) => [c, two(x)])))
  return fabricTierAddon(p.kind === 'BEDFRAME' ? 'BEDFRAME' : 'SOFA', addOn === 'A' ? 'PRICE_2' : 'PRICE_3', { sofaTier2Delta: sofa.A, sofaTier3Delta: sofa.B, bedframeTier2Delta: bed.A, bedframeTier3Delta: bed.B }, special)
}
/** What a customer pays for it in these fabrics. */
export function sofaQuote(cat: Catalogue, p: Product, l: Pick<Layout, 'codes' | 'set'>, size: string, g: Pick<Group, 'level' | 'addOn'>): Quote {
  const q = sofaPrice(p, l.codes, size, g.level, l.set)
  return 'rm' in q ? { rm: q.rm + addOnRM(cat, p, g.addOn, l.codes) } : q
}

// ── The sofas it is sold as ──────────────────────────────────────────────────

const bare = (code: string) => code.replace(/\((LHF|RHF)\)/, '')
/** "2A + L": its pieces as the showroom writes them, without which end is which. */
export const piecesWords = (codes: string[]) => codes.map(bare).join(' + ')
const hasOf = (codes: string[], re: RegExp) => codes.filter(c => re.test(c)).length

const otherWay = (codes: readonly string[]) => [...codes].reverse().map(mirrorCode)
export function layoutOf(codes: string[], set: SofaSet | null, either: boolean): Layout {
  const seated = codes.filter(c => !/^(Console|STOOL|HEADREST)$/i.test(c))
  const chaise = hasOf(seated, /^L(\(|$)/), corner = hasOf(seated, /^CNR$/)
  // Sold by its length, which says nothing of how many sit on it: 0 is not known.
  const lengths = seated.filter(c => /FT$|^CURVE$/.test(c)).map(c => (c === 'CURVE' ? 'curved' : `${parseFloat(c)} ft`))
  const seats = lengths.length ? 0 : seated.reduce((n, c) => n + Number((findModule(c) as { cushions?: number } | undefined)?.cushions ?? 0), 0)
  const power = hasOf(seated, /\(P\)/), recline = hasOf(seated, /\(R\)/)
  const also = [
    power ? `${power} power seat${power > 1 ? 's' : ''}` : '', recline ? `${recline} recliner seat${recline > 1 ? 's' : ''}` : '', hasOf(codes, /^Console$/i) ? 'with a console' : '', hasOf(codes, /^STOOL$/i) ? 'with a stool' : '',
    set?.includes.length ? 'with its cushions' : '',
  ].filter(Boolean)
  const name = lengths.length ? `${lengths.join(' + ')} sofa` : corner ? `Corner sofa for ${seats}` : chaise ? `L-shape for ${seats} (${seats - chaise}-seater and a chaise)` : `${seats}-seater`
  return { codes, set, round: otherWay(codes).join() === codes.join() ? 'alike' : either ? 'either' : 'one', seats, moves: power + recline > 0, shape: corner ? 'corner' : chaise ? 'L-shape' : 'straight', name: [name, ...also].join(', ') }
}
/** One sofa whichever way round it stands, and whichever of two alike pieces it is written with. */
const alike = (codes: string[], set: SofaSet | null) => [...codes.map(bare)].sort().join('+') + (set?.includes.length ? ' cushions' : '')

const [L, R] = [(c: string) => `${c}(LHF)`, (c: string) => `${c}(RHF)`]
/** The everyday sofas, asked for where no set is one: a 2-seater, a 3-seater, an L, a corner. */
const EVERYDAY: readonly string[][] = [
  ['1S'], ['2S'], ['3S'], ['1S(P)'], ['1S(R)'], [L('1A'), R('1A')], [L('1A'), '1NA', R('1A')], [L('2A'), R('1A')], [L('2A'), R('2A')], [L('2A'), R('L')], [L('1A'), '1NA', R('L')], [L('2A'), '1NA', R('L')], [L('2A'), '2NA', R('L')],
  [L('1A'), 'CNR', R('1A')], [L('1A'), 'CNR', R('2A')], [L('2A'), 'CNR', R('2A')], [L('1A(P)'), R('1A(P)')], [L('1A(R)'), R('1A(R)')], [L('1A(P)'), '1NA', R('1A(P)')], [L('1A(R)'), '1NA', R('1A(R)')],
]
const SHAPES = ['straight', 'L-shape', 'corner']
const shelf = new WeakMap<Catalogue, Map<string, Layout[]>>()
/** Every sofa of it that has a price in a fabric it comes in: its sets, its whole units, then the everyday ones. Small to large, straight ones first. */
export function layoutsOf(cat: Catalogue, p: Product): Layout[] {
  const on = shelf.get(cat) ?? shelf.set(cat, new Map()).get(cat)!
  const had = on.get(p.key)
  if (had) return had
  const sizes = seatSizes(p), fits = makes(p, sizes[0]), groups = groupsOf(cat, p), out = new Map<string, Layout>()
  const made = (codes: string[]) => codes.every(c => p.options.pieces.includes(c))
  const costs = (codes: string[], set: SofaSet | null) => sizesOf(p, { set }).flatMap(s => groups.map(g => { const q = sofaQuote(cat, p, { codes, set }, s, g); return 'rm' in q ? q.rm : 0 }))
  const put = (codes: string[], set: SofaSet | null) => {
    const key = alike(codes, set)
    if (out.has(key) || !made(codes)) return
    const mine = costs(codes, set), other = otherWay(codes), round = other.join() !== codes.join() && made(other) ? costs(other, set) : []
    const same = round.length > 0 && round.join() === mine.join()
    if (mine.some(Boolean)) out.set(key, layoutOf(codes, set, same))
    // Its left and its right at two prices: each stands on its own, its pieces told left to right.
    if (!same && round.some(Boolean)) out.set(mine.some(Boolean) ? `${key} other` : key, layoutOf(other, set, false))
  }
  for (const s of p.sets) {
    const [codes] = ways(s.slots, fits, 1)
    if (codes) put(codes, s.includes.length || Object.values(s.prices).some(by => Object.keys(by).some(h => h.includes('_'))) ? s : null)
  }
  for (const codes of EVERYDAY) if (codes.every(c => p.options.pieces.includes(c)) && fits(codes)) put(codes, null)
  const list = [...out.values()].sort((a, b) => Number(a.moves) - Number(b.moves) || SHAPES.indexOf(a.shape) - SHAPES.indexOf(b.shape) || a.seats - b.seats || a.codes.length - b.codes.length)
  on.set(p.key, list)
  return list
}
/** The seat sizes a sofa may be asked in: the product's, or the two sizes of a set that mixes them. */
export function sizesOf(p: Product, l: Pick<Layout, 'set'>): string[] {
  const mixed = [...new Set(Object.values(l.set?.prices ?? {}).flatMap(by => Object.keys(by).filter(h => h.includes('_'))))]
  return mixed.length ? mixed : seatSizes(p)
}

/** The pieces somebody wrote — "2A + L", "1A(LHF)+1NA+1A(RHF)" — as a sofa of this product, or null: not pieces, or no sofa it can be. */
export function piecesAsked(p: Product, words: string): string[] | null {
  const has = p.options.pieces, size = seatSizes(p)[0], fits = makes(p, size)
  const exact = modulesIn(words, has)
  if (exact && exact.every(c => has.includes(c)) && fits(exact)) return exact
  const said = words.split(/\s*(?:\+|,|&|\band\b)\s*/i).map(w => w.trim().replace(/\s+/g, '').replace(/\(?(LHF|RHF)\)?$/i, '')).filter(Boolean)
  if (!said.length || said.length > 5) return null
  // Without which end is which: whichever way they make one sofa.
  const slots = said.map(w => has.filter(c => fold(bare(c)) === fold(w)))
  return slots.every(s => s.length) ? ways(slots, fits, 1)[0] ?? null : null
}

// ── A bed, a mattress, anything else ─────────────────────────────────────────

const BED: Record<string, string> = { S: 'Single', SS: 'Super single', Q: 'Queen', K: 'King', SK: 'Super king' }
export const BED_SIZES = Object.entries(BED).map(([code, name]) => ({ code, name }))
export interface Sized { code: string; name: string; prices: Price[] }
/** The bed sizes it is sold in, small to large: those Modular ticks, and has a price for. */
export const bedSizes = (p: Product): Sized[] => BED_SIZES.flatMap(({ code, name }) => {
  if (p.options.sizes.length && !p.options.sizes.some(s => s.toUpperCase() === code)) return []
  const sku = p.skus.find(s => new RegExp(`\\(${code}\\)`, 'i').test(s.code) && s.prices.length)
  return sku ? [{ code, name: sku.size ? `${name}, ${sku.size.replace(/^(\d+)X(\d+)CM$/i, '$1 × $2 cm').replace(/FT$/i, ' ft')}` : name, prices: sku.prices }] : []
})
export function bedQuote(cat: Catalogue, p: Product, s: Sized, g: Pick<Group, 'level' | 'addOn'>): Quote {
  const at = s.prices.find(x => x.t === g.level)
  return at ? { rm: at.p + addOnRM(cat, p, g.addOn) } : { no: 'price' }
}
/** One price for all of it: a mattress size, a cushion, a dining chair. */
export const flatPrice = (prices: readonly Price[]) => prices.find(x => !x.t && !x.h)?.p ?? null

// ── From how much ────────────────────────────────────────────────────────────

export interface From { rm: number; of: string }
/** Which of it is asked for: a sofa like this, this bed size, a fabric or leather like this. */
export interface Wants { layout?: (l: Layout) => boolean; size?: (code: string) => boolean; group?: (g: Group) => boolean }
/** The least it costs, and for what. null: what is asked for has no price here. */
export function fromPrice(cat: Catalogue, p: Product, { layout: shaped = () => true, size: sized = () => true, group: made = () => true }: Wants = {}): From | null {
  let best: From | null = null
  const take = (rm: number, of: () => string) => { if (!best || rm < best.rm) best = { rm, of: of() } }
  if (p.kind === 'SOFA') {
    const groups = groupsOf(cat, p).filter(made)
    for (const l of layoutsOf(cat, p).filter(shaped)) for (const size of sizesOf(p, l)) for (const g of groups) {
      const q = sofaQuote(cat, p, l, size, g)
      if ('rm' in q) take(q.rm, () => [l.name, HEIGHT.test(size) ? `seat ${seatWords(size)}` : '', LEVELS.find(x => x.level === g.level)!.made].filter(Boolean).join(', '))
    }
  } else if (p.kind === 'BEDFRAME') {
    for (const s of bedSizes(p).filter(x => sized(x.code))) for (const g of groupsOf(cat, p).filter(made)) { const q = bedQuote(cat, p, s, g); if ('rm' in q) take(q.rm, () => s.name) }
  } else if (p.kind === 'MATTRESS') {
    for (const s of bedSizes(p).filter(x => sized(x.code))) { const rm = flatPrice(s.prices); if (rm) take(rm, () => s.name) }
  } else for (const s of p.skus) { const rm = flatPrice(s.prices); if (rm) take(rm, () => '') }
  return best
}
