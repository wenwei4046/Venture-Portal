// Lead View › AI Agent › Tools (2027-01-02): how the six look-ups (list.ts) answer, each for its own brand alone and none of them able to change
// anything. What one answers is a short sheet, the same for the AI and for whoever tries it on the Tools tab — so what an AI was told can
// always be read. What is not known is said to be not known, and is listed for somebody to fill in. Pure: everything is in the catalogue.

import { fabricWords, featuresAsked, saidOf, type FeatureId } from '@/lib/marketing/fabrics'
import { fold, homesOf, isFilm, rowsSeen, shortSeries, told, type Home, type ProductDoc, type Shot } from '@/lib/marketing/stories'
import { infoBody, isLive, type InfoCard } from '../info'
import { LEVELS, meant, nameless, type About, type Campaign, type Catalogue, type Product, type Promotion } from './catalogue'
import { fileOf } from './files'
import { KINDS, SIZE_OF, toolOf, type Answer, type Missing, type Part, type Source, type Table, type ToolId } from './list'
import { findModule } from './pos-pricing.mjs'
import {
  BED_SIZES, addOnRM, bedQuote, bedSizes, flatPrice, fromPrice, groupsOf, layoutOf, layoutsOf, piecesAsked, piecesWords, seatSizes, seatWords, sizesOf, sofaQuote, type Group, type Layout, type Quote, type Wants,
} from './prices'

// ── What an answer is ────────────────────────────────────────────────────────

const answer = (is: Answer['is'], parts: Part[], rules: string[] = [], missing: Missing[] = []): Answer => ({ is, parts: parts.filter(p => p.lines?.length || p.table?.rows.length || p.media?.length), rules, missing: [...new Map(missing.map(m => [`${m.what} ${m.about}`, m])).values()] })
const lacks = (what: string, about: string): Missing => ({ what, about })
/** What the AI reads, word for word. */
export function wordsOf(a: Answer): string {
  const table = (t: Table) => [t.head, ...t.rows].map(r => `| ${r.join(' | ')} |`).join('\n')
  const part = (p: Part) => [`## ${p.title}`, ...(p.lines ?? []).map(l => `- ${l}`), ...(p.table ? [table(p.table)] : []), ...(p.media ?? []).map(m => `- ${m.id} (${m.kind}): ${m.shows}`)].join('\n')
  return [...a.parts.map(part), ...(a.rules.length ? [`## How to use this\n${a.rules.map(r => `- ${r}`).join('\n')}`] : [])].join('\n\n')
}

// ── What each one is asked ───────────────────────────────────────────────────

/** What was asked, as it came: every part read with care, none trusted to be there. */
export interface Asked { text: (k: string) => string; number: (k: string) => number; one: (k: string) => string }
export const KIND_NAME: Record<string, string> = { SOFA: 'sofa', MATTRESS: 'mattress', BEDFRAME: 'bed frame', DINING: 'dining', ACCESSORY: 'accessory', FABRIC_ACCESSORY: 'sofa accessory' }
const kindOf = (p: Product) => KIND_NAME[p.kind] ?? p.kind.toLowerCase()

// ── Words ────────────────────────────────────────────────────────────────────

const figure = (n: number) => n.toLocaleString('en-MY', { maximumFractionDigits: 2 })
export const rm = (n: number) => `RM${figure(n)}`
/** The POS's short words, as anybody says them. */
const full = (s: string) => s.replace(/\bHB\b/g, 'Headboard').replace(/\bNeylon\b/gi, 'Nylon')
const list = (l: readonly string[], most = 12) => (l.length > most ? `${l.slice(0, most).join(', ')} and ${l.length - most} more` : l.join(', '))
const called = (p: Product) => (p.code && fold(p.code) !== fold(p.name) ? `${p.name} (${p.code})` : p.name)
const inList = (p: Product) => `${called(p)}, ${kindOf(p)}`

/** Nothing written yet, or somebody trying the page out: XXX, test, empty. */
const UNSAID = /^(x{2,}|test(ing)?(\s*\d+|\s+(claude|only|data|text|product|page|photo)\b.*)?|demo|dummy|lorem ipsum.*|empty|blank|null|tb[acd]|to be (advised|confirmed|updated)|coming soon|n\/?a|asd\w*|abc|qwe\w*|123+|[-–—.…?*\s]+)$/i
const MONEY = /(\bRM|\bMYR)\s*\d|\d\s*(ringgit|令吉|马币)|\bpric(e|es|ed|ing)\b|\bharga\b|价钱|价格|價錢|價格/i
/** What Marketing wrote, less any sentence about money ("the price stays the same"): that is the POS's alone to say. '' where nothing was written. */
export function written(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim()
  if (!t || UNSAID.test(t)) return ''
  return MONEY.test(t) ? t.split(/(?<=[.!?。！？])\s*/).filter(x => !MONEY.test(x)).join(' ').trim() : t
}

const ASK_COLLEAGUE = 'What is not here is not known: say a colleague will check it. Never guess.'
const NO_PRICES = 'This brand’s prices are not in the system: say a colleague will give the price. Never say a figure.'
const NO_LIST = (cat: Catalogue) => answer('unknown', [{ title: 'Products', lines: [`${cat.brand.name} has no product list in the system yet.`] }], [ASK_COLLEAGUE], [lacks('product list', cat.brand.name)])

// ── Which product ────────────────────────────────────────────────────────────

/** Like one no longer sold: the same kind, made of the same pieces in the same sizes, the nearest first. */
function likeIt(cat: Catalogue, p: Product): Product[] {
  const has = (x: Product) => new Set([...x.options.pieces, ...x.options.sizes])
  const mine = has(p)
  const near = (x: Product) => { const o = has(x), both = [...o].filter(v => mine.has(v)).length; return both / Math.max(1, mine.size + o.size - both) }
  // A pillow before a mattress protector, a firm mattress before a soft one.
  const wordsOfName = (x: Product) => x.name.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3), own = wordsOfName(p), kin = (x: Product) => Number(wordsOfName(x).some(w => own.includes(w)))
  return cat.products.filter(x => x.on && x.kind === p.kind && (cat.list !== '2990' || fromPrice(cat, x))).sort((a, b) => kin(b) + near(b) - kin(a) - near(a)).slice(0, 3)
}
function stopped(cat: Catalogue, p: Product): Answer {
  const others = cat.products.filter(x => x.on && x !== p && fold(x.name).startsWith(fold(p.name)))
  return answer('off', [
    { title: called(p), lines: [`The ${kindOf(p)} ${called(p)} is no longer sold.`] },
    { title: 'Still sold under that name', lines: others.map(x => `${inList(x)}${priceTail(cat, x)}`) },
    { title: 'The nearest still sold', lines: likeIt(cat, p).map(x => `${inList(x)}${priceTail(cat, x)}`) },
  ], [`Say ${p.name} is no longer sold. Do not describe it, price it or send a photo of it. Offer the nearest one by what the customer needs.`])
}
const priceTail = (cat: Catalogue, p: Product) => { const f = cat.list === '2990' ? fromPrice(cat, p) : null; return f ? `, from ${rm(f.rm)}${f.of ? ` (${f.of})` : ''}` : '' }

/** The one product asked for — or the answer that says why there is not one. */
function one(cat: Catalogue, words: string): Product | Answer {
  if (!cat.list) return NO_LIST(cat)
  const { hits, by } = meant(cat, words), on = hits.filter(p => p.on)
  if (by !== 'like' && on.length === 1) return on[0]
  if (by !== 'like' && hits.length && !on.length) return stopped(cat, hits[0])
  if (on.length) {
    const like = by === 'like'
    return answer('none', [{ title: like ? `Nothing is called ${words}` : `More than one goes by ${words}`, lines: on.slice(0, 5).map(p => `${inList(p)}${priceTail(cat, p)}`) }], [like ? 'These only look like it. Ask the customer whether one of them is meant.' : 'Ask the customer which one.'])
  }
  return answer('none', [{ title: words || 'No product was named', lines: [`There is no product called ${words || 'that'} in ${cat.brand.name}’s list.`] }], ['Ask for the name on the ad or a photo of it, or look for one like it with search_products.'])
}

// ── 1 · Find products ────────────────────────────────────────────────────────

const SHOWN = 5
/** "What do you sell?": each kind, how many of it, from how much. */
function shelves(cat: Catalogue): Answer {
  const on = cat.products.filter(p => p.on), pos = cat.list === '2990'
  const rows = Object.entries(KINDS).flatMap(([kind, all]) => {
    const some = on.filter(p => (all as readonly string[]).includes(p.kind)), from = pos ? some.flatMap(p => { const f = fromPrice(cat, p); return f ? [f.rm] : [] }) : []
    return some.length ? [[kind, String(some.length), ...(pos ? [from.length ? rm(Math.min(...from)) : '-'] : [])]] : []
  })
  return answer('found', [{ title: `What ${cat.brand.name} sells`, table: { head: ['Kind', 'How many', ...(pos ? ['From'] : [])], rows } }], ['Ask which kind they are after, then look again with what they need.', ...(pos ? [] : [NO_PRICES])], pos ? [] : [lacks('price', `every product of ${cat.brand.name}`)])
}
/** What a fabric can do, not what it is called: “anti scratch”, “pet friendly”, 防水. */
const canWords = (l: readonly { says: string }[]) => l.map(f => f.says).join(' and ')
/** The groups less every series that is not written to do all that was asked. */
const thatCan = (cat: Catalogue, groups: Group[], l: readonly { id: FeatureId }[]): Group[] => groups.map(g => ({ ...g, series: g.series.filter(s => l.every(f => saidOf(cat.fabricCan, s.name).can[f.id] === 'yes')) })).filter(g => g.series.length)
const THESE_ALONE = 'What a fabric can do is true of the fabrics it is written of, never of the whole sofa: always name the fabric. Water repellent is not waterproof: never say one for the other. What is not written of a fabric is not known: say a colleague will check.'
/** What is written of each fabric it comes in. */
const fabricLinesCan = (cat: Catalogue, groups: Group[]) => [...new Map(groups.flatMap(g => g.series).map(s => [fold(s.name), s.name])).values()].flatMap(name => { const f = saidOf(cat.fabricCan, name), w = fabricWords(f, written(f.note)); return w ? [`${name}: ${w}`] : [] })
/** The fabrics that fit, by name or by what they can do. */
function fabricsFor(cat: Catalogue, p: Product, words: string): { groups: Group[]; no: boolean; said: Part[]; can: Part[]; rules: string[] } {
  const all = groupsOf(cat, p), asked = featuresAsked(words)
  const tail = (groups: Group[]) => { const lines = fabricLinesCan(cat, groups); return { can: [{ title: 'What its fabrics can do', lines: lines.slice(0, 20) }], rules: lines.length || asked.length ? [THESE_ALONE] : [] } }
  if (!asked.length) { const fits = fabricAsked(all, words); return { groups: fits.groups, no: fits.no, said: fabricSaid(p, words, fits), ...tail(fits.groups) } }
  const groups = thatCan(cat, all, asked), what = canWords(asked)
  return groups.length
    ? { groups, no: false, said: [{ title: `Its fabrics that are ${what}`, lines: [list(groups.flatMap(g => g.series.map(s => s.name)), 20)] }], ...tail(groups) }
    : { groups: all, no: true, said: [{ title: `Whether it is ${what}`, lines: [`Of none of its fabrics is it written that it is ${what}. Neither promise it nor deny it: say a colleague will check.`] }], ...tail(all) }
}
const CAN_DO = /scratch|proof|resist|repel|stain|spill|\bpets?\b|\bcats?\b|\bdogs?\b|\bkids?\b|child|clean|wash|durab|breath|cooling|fade|\banti|friendly|防|耐|抗|易|[宠寵]物|猫|貓|kalis|tahan|mudah/i
function search(cat: Catalogue, a: Asked): Answer {
  if (!cat.list) return NO_LIST(cat)
  const words = nameless(a.text('words')) ? '' : a.text('words'), kind = a.one('kind') as keyof typeof KINDS | 'any', seats = a.number('seats'), shape = a.one('shape'), size = SIZE_OF[a.one('size')], cover = a.text('covered'), budget = a.number('budget')
  // Its two words are two kinds of thing here, and it is neither.
  if (/\bsofa[\s-]?bed\b|\bfuton\b|沙发床|沙發床/i.test(a.text('words')) && !cat.products.some(p => p.on && /sofa[\s-]?bed/i.test(p.name))) return answer('none', [{ title: 'Sofa bed', lines: ['There is none in the list.'] }], ['Say there is no sofa bed in our list now, and ask what it would be for.'])
  const named = words ? meant(cat, words) : null, feel = named ? undefined : /\b(firm|soft)\b/i.exec(a.text('words'))?.[0].toLowerCase()
  if (named && !named.hits.length) return one(cat, words) as Answer
  if (named && named.by !== 'like' && named.hits.every(p => !p.on)) return stopped(cat, named.hits[0])
  const wantsSofa = seats > 0 || shape !== 'any' || !!cover
  const kinds: readonly string[] = kind !== 'any' ? KINDS[kind] : wantsSofa ? KINDS.sofa : feel ? KINDS.mattress : size ? [...KINDS.mattress, ...KINDS['bed frame']] : []
  const asked = featuresAsked(cover), known = asked.length > 0 && cat.products.some(p => p.on && thatCan(cat, groupsOf(cat, p), asked).length)
  const wants: Wants = {
    layout: l => (!seats || l.seats === seats) && (shape === 'any' || (shape === 'recliner' ? l.moves : l.shape === shape)),
    size: code => !size || code === size, group: g => !cover || (known ? thatCan(cat, [g], asked).length > 0 : !fabricAsked([g], cover).no),
  }
  if (!named && !kinds.length && !budget) return shelves(cat)
  const pool = (named ? named.hits : cat.products).filter(p => p.on && (!kinds.length || kinds.includes(p.kind)) && (!feel || p.name.toLowerCase().split(/[\s-]+/).includes(feel)))
  const title = named?.by === 'like' ? `Nothing is called ${words}; these look like it` : 'Products'
  if (cat.list !== '2990') {
    return answer(pool.length ? 'found' : 'none', [{ title, lines: pool.length ? pool.slice(0, SHOWN).map(inList) : ['None.'] }, ...(pool.length > SHOWN ? [{ title: 'More', lines: [`${pool.length - SHOWN} more. Ask what the customer needs to narrow it.`] }] : [])], [NO_PRICES], [lacks('price', `every product of ${cat.brand.name}`)])
  }
  const priced = pool.map(p => ({ p, from: fromPrice(cat, p, wants) }))
  const fit = priced.filter(x => x.from && (!budget || x.from.rm <= budget)).sort((x, y) => x.from!.rm - y.from!.rm || x.p.name.localeCompare(y.p.name))
  // Over the budget, or named and without a price for it: said, never dropped without a word.
  const over = priced.filter(x => x.from && budget > 0 && x.from.rm > budget).sort((x, y) => x.from!.rm - y.from!.rm)
  // Of a kind asked by itself, what is sold without a price is said to be.
  const bare = named || (!fit.length && !over.length && !seats && shape === 'any' && !size && !cover && !budget) ? priced.filter(x => !x.from).map(x => x.p) : []
  // What a fabric can do is written nowhere: that is no “none”.
  if (cover && CAN_DO.test(cover) && !fit.length && !over.length) {
    return answer('unknown', [{ title: `Covered in ${cover}`, lines: ['The system says of no fabric or leather whether it is that.'] }], ['Say a colleague will check. Neither promise it nor deny it of any fabric or leather.'], [lacks('material and comfort', `fabrics: ${cover}`.slice(0, 80))])
  }
  const row = ({ p, from }: (typeof fit)[number]) => [called(p), kindOf(p), rm(from!.rm), from!.of || '-', sizesWords(p) || '-']
  const shown = fit.length ? fit.slice(0, SHOWN) : over.slice(0, 2)
  return answer(shown.length || bare.length ? 'found' : 'none', [
    { title: fit.length || !over.length ? title : `Nothing within ${rm(budget)}; the nearest`, ...(shown.length ? { table: { head: ['Product', 'Kind', 'From', 'For', 'Sizes'], rows: shown.map(row) } } : { lines: bare.length ? [] : ['None sold today is like that.'] }) },
    { title: named?.by === 'like' ? `Nothing is called ${words}; these only look like it, and have no price in the system` : 'Sold, without a price for it in the system', lines: bare.slice(0, SHOWN).map(inList) },
    { title: `The fabrics that are ${canWords(asked)}`, lines: known && shown.length ? fabricLinesCan(cat, shown.flatMap(x => thatCan(cat, groupsOf(cat, x.p), asked))).slice(0, 12) : [] },
    { title: 'More', lines: fit.length > SHOWN ? [`${fit.length - SHOWN} more fit. Ask one thing to narrow it: ${kinds.includes('SOFA') || !kinds.length ? 'how many seats, which shape, the budget' : 'the size, firm or soft, the budget'}.`] : [] },
  ], ['“From” is the least it costs, for what stands beside it. For any other size, layout or fabric use get_product.', ...(known ? [THESE_ALONE] : []), 'No width or length stands here. Where Marketing wrote one, get_product has it under Details; where it did not, ask for the room’s size and say a colleague will check the fit.', ASK_COLLEAGUE], bare.map(p => lacks('price', called(p))))
}
const sizesWords = (p: Product) => (p.kind === 'SOFA' ? seatSizes(p).map(seatWords).filter((x, i, l) => l.indexOf(x) === i).map(x => (x === 'one size' ? x : `seat ${x}`)).join(', ') : bedSizes(p).map(s => s.name).join(', '))

// ── 2 · One product ──────────────────────────────────────────────────────────

const LAYOUTS_SHOWN = 12
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const levelWords = (g: Group) => { const l = LEVELS.find(x => x.level === g.level)!; return `${l.name}, ${l.made}` }

/** Customers ask for beige, and no fabric is called that, but Sand and Cream are: what colours near each other go by. */
const SHADES: ReadonlyArray<readonly string[]> = [
  ['beige', 'cream', 'sand', 'sandy', 'oat', 'ivory', 'khaki', 'wheat', 'biscotti', 'biscuit', 'desert', 'nude'], ['grey', 'gray', 'silver', 'ash', 'fog', 'charcoal', 'iron', 'stone', 'smoke'], ['white', 'ivory', 'pearl', 'snow'],
  ['brown', 'caramel', 'mocha', 'espresso', 'coffee', 'chocolate', 'taupe', 'bronze', 'oak', 'walnut', 'wood', 'tan'], ['green', 'olive', 'forest', 'mint', 'sage', 'moss', 'emerald'], ['blue', 'navy', 'sky', 'aegean', 'aqua', 'teal', 'denim'],
  ['black', 'ink', 'charcoal', 'shadow'], ['red', 'maroon', 'rosewood', 'wine', 'burgundy'], ['yellow', 'gold', 'amber', 'mustard'], ['orange', 'amber', 'peach', 'rust', 'terracotta'], ['pink', 'peach', 'rose', 'blush'],
]
/** The fabrics that fit what was said: a series, a colour, leather. `no`: it does not come in that, and these are all it comes in. `near`: no colour goes by that name, and these are near it. */
function fabricAsked(groups: Group[], words: string): { groups: Group[]; no: boolean; near?: string[] } {
  const w = fold(words)
  if (!w) return { groups, no: false }
  // "Full leather" is both of them, the thick one too: a customer who says it has to hear of both.
  const level = LEVELS.find(l => (fold(l.made) === w && !l.leather) || fold(l.name) === w)
  const byKind = level ? groups.filter(g => g.level === level.level) : /^(thick)?(half|full)?(thick)?leather(thick)?$/.test(w) || w === 'kulit'
    ? groups.filter(g => { const made = LEVELS.find(l => l.level === g.level)!; return made.leather && (!w.includes('half') || made.made.startsWith('half')) && (!w.includes('full') || made.made.startsWith('full')) && (!w.includes('thick') || made.made.includes('thick')) })
    : /^(fabric|cloth|kain|ordinary|normal)/.test(w) ? groups.filter(g => !LEVELS.find(l => l.level === g.level)!.leather) : null
  if (byKind) return byKind.length ? { groups: byKind, no: false } : { groups, no: true }
  // A name as a word of what was said, or a long one inside it: a series called D is not in "friendly".
  const said = words.split(/[\s,/()-]+/).map(fold), isSaid = (name: string) => { const n = fold(name); return n === w || said.includes(n) || (n.length > 3 && w.includes(n)) }
  const narrowed = (keep: (s: Group['series'][number]) => boolean) => groups.map(g => ({ ...g, series: g.series.filter(keep) })).filter(g => g.series.length)
  const bySeries = narrowed(s => isSaid(s.name) || (w.length > 3 && fold(s.name).startsWith(w)))
  const hit = bySeries.length ? bySeries : narrowed(s => s.colours.some(c => isSaid(c) || c.split(/\s+/).map(fold).includes(w)))
  if (hit.length) return { groups: hit, no: false }
  const shades = SHADES.filter(f => said.some(x => f.includes(x))).flat(), isNear = (c: string) => c.split(/\s+/).some(x => shades.includes(fold(x))), like = shades.length ? narrowed(s => s.colours.some(isNear)) : []
  return like.length ? { groups: like, no: false, near: [...new Set(like.flatMap(g => g.series.flatMap(s => s.colours.filter(isNear))))] } : { groups, no: true }
}
/** What is said first of a fabric that was asked for and is not there as it was asked. */
const fabricSaid = (p: Product, words: string, { no, near }: { no: boolean; near?: string[] }): Part[] => (no ? [{ title: 'That fabric', lines: [`${p.name} does not come in ${words}. These are the fabrics it comes in.`] }]
  : near ? [{ title: 'That colour', lines: [`No colour of ${p.name} is called ${words}. Near it, by their names: ${list(near, 12)}.`] }] : [])
/** The sofas that fit what was said: pieces, a number of seats, a shape. null: it is sold as none like that. */
function layoutsAsked(cat: Catalogue, p: Product, words: string): Layout[] | null {
  const all = layoutsOf(cat, p)
  if (!words) return all
  const codes = piecesAsked(p, words)
  if (codes) {
    const sorted = (l: string[]) => l.map(c => piecesWords([c])).sort().join()
    return [all.find(l => l.codes.join() === codes.join()) ?? all.find(l => l.round !== 'one' && sorted(l.codes) === sorted(codes)) ?? layoutOf(codes, null, false)]
  }
  const w = words.toLowerCase(), n = Number(/(\d+)\s*-?\s*(seat|pax|people|person)/.exec(w)?.[1] ?? 0)
  const shape = /corner/.test(w) ? 'corner' : /\bl\b|l[\s-]?shape|chaise/.test(w) ? 'L-shape' : /straight/.test(w) ? 'straight' : null
  const moves = /reclin|power|electric|motor/.test(w)
  if (!n && !shape && !moves) return null
  const fit = all.filter(l => (!n || l.seats === n) && (!shape || l.shape === shape) && (!moves || l.moves))
  // "3-seater" is a straight one, where there is one.
  const straight = shape ? [] : fit.filter(l => l.shape === 'straight')
  return straight.length ? straight : fit.length ? fit : null
}
/** Sizes that cost the same share a line. */
const sameRows = (rows: Array<{ size: string; cells: string[] }>) => rows.reduce<Array<{ sizes: string[]; cells: string[] }>>((out, r) => {
  const same = out.find(o => o.cells.join() === r.cells.join())
  if (same) same.sizes.push(r.size)
  else out.push({ sizes: [r.size], cells: r.cells })
  return out
}, [])
const cell = (q: Quote) => ('rm' in q ? figure(q.rm) : '-')
/** Its pieces, and which side its chaise or its long side may be on: what is sold on one side alone is never promised on the other. */
const piecesSaid = (l: Layout) => `${piecesWords(l.codes)}${l.shape === 'straight' || l.round === 'alike' ? '' : l.round === 'either' ? ', either side' : ', this way round only'}`
/** A figure nobody can be told is worth a line: a fabric it comes in, without a price. */
const empty = (rows: string[][], at: number) => rows.length > 0 && rows.every(r => r[at] === '-')

function fabricLines(cat: Catalogue, p: Product, groups: Group[], colours: boolean): string[] {
  return groups.map((g, i) => {
    const usual = addOnRM(cat, p, g.addOn), corner = p.options.pieces.includes('CNR') ? addOnRM(cat, p, g.addOn, ['CNR']) : usual
    const add = usual || corner ? ` with a fabric add-on of ${rm(usual)}${corner !== usual ? ` (${rm(corner)} on a corner sofa)` : ''}` : ''
    const say = (s: Group['series'][number]) => { const real = s.colours.map(written).filter(Boolean); return colours && real.length ? `${s.name} in ${list(real, 20)}` : `${s.name}${real.length > 1 ? ` (${real.length} colours)` : ''}` }
    return `${LETTERS[i]}: ${levelWords(g)}${add}: ${g.series.map(say).join(', ')}`
  })
}

/** A sofa's prices: every sofa it is sold as, in every size and every fabric it comes in. */
function sofaParts(cat: Catalogue, p: Product, a: Asked, missing: Missing[]): { parts: Part[]; rules: string[] } {
  const { groups, no, said, can, rules: ofFabric } = fabricsFor(cat, p, a.text('fabric'))
  const parts: Part[] = [...said], rules: string[] = [...ofFabric]
  const asked = a.text('layout'), pieces = /^(single )?pieces?$|^parts?$|^modules?$/i.test(asked)
  const layouts = pieces ? [] : layoutsAsked(cat, p, asked)
  const notAs = { title: 'That sofa', lines: [`${p.name} is not sold as ${asked} at a price in the system. These are the sofas it is sold as.`] }, place = parts.length
  const sizeAsked = a.text('size').replace(/["″”“']|\s|inch(es)?|in$/gi, ''), sizes = seatSizes(p)
  const sized = (s: string) => !sizeAsked || s.split('_').some(x => parseFloat(x) === parseFloat(sizeAsked)) || !sizes.some(x => parseFloat(x) === parseFloat(sizeAsked))
  if (sizeAsked && !sizes.some(x => parseFloat(x) === parseFloat(sizeAsked))) parts.push({ title: 'That seat size', lines: [`${p.name} does not come with a ${sizeAsked}″ seat. It comes in ${list(sizes.map(seatWords))}.`] })

  const shown = (layouts ?? layoutsOf(cat, p)).slice(0, LAYOUTS_SHOWN), left = (layouts ?? layoutsOf(cat, p)).slice(LAYOUTS_SHOWN)
  const rows = shown.flatMap(l => sameRows(sizesOf(p, l).filter(sized).map(s => ({ size: seatWords(s), cells: groups.map(g => cell(sofaQuote(cat, p, l, s, g))) })))
    .filter(r => r.cells.some(c => c !== '-')).map(r => [l.name, piecesSaid(l), r.sizes.join(', '), ...r.cells]))
  if (!layouts && rows.length) parts.splice(place, 0, notAs)
  const bare = groups.flatMap((g, i) => (empty(rows, i + 3) || !rows.length ? [g] : []))
  parts.push({ title: 'Seat sizes', lines: [list(sizes.map(seatWords))] }, { title: 'Fabrics it comes in', lines: fabricLines(cat, p, groups, !!a.text('fabric') && !no) }, ...can)
  if (rows.length) parts.push({ title: 'Price of the whole sofa in RM, by fabric; an add-on is in it already', table: { head: ['Sofa', 'Pieces', 'Seat size', ...groups.map((_, i) => LETTERS[i])], rows, rm: 3 } })
  if (pieces) {
    const levels = LEVELS.filter(l => groups.some(g => g.level === l.level))
    const each = p.options.pieces.filter(c => findModule(c)).flatMap(c => sameRows(sizes.filter(sized).map(s => ({ size: seatWords(s), cells: levels.map(l => { const at = p.skus.find(k => fold(k.code) === fold(`${p.code}-${c}`))?.prices.find(x => x.h === s && x.t === l.level); return at ? figure(at.p) : '-' }) })))
      .filter(r => r.cells.some(x => x !== '-')).map(r => [piecesWords([c]), r.sizes.join(', '), ...r.cells]))
    // Its left and its right cost the same but for a slip: then both are shown.
    const rows = each.filter((r, i) => each.findIndex(x => x.join() === r.join()) === i)
    parts.push({ title: 'Single pieces in RM, before a fabric add-on', table: { head: ['Piece', 'Seat size', ...levels.map(l => l.name)], rows, rm: 2 } })
    rules.push('A whole sofa is not always the sum of its pieces. For a sofa’s price ask with its layout.')
  } else if (!rows.length) {
    const why = p.options.needs.length && !layoutsOf(cat, p).length ? 'It needs cushions chosen with it.' : 'No price is in the system for what was asked.'
    parts.push({ title: 'Price', lines: [`${why} Say a colleague will give the price.`] })
    missing.push(lacks('price', `${called(p)}${asked ? ` as ${asked}` : ''}`))
  } else if (bare.length && !sizeAsked) missing.push(lacks('price', `${called(p)} in ${list(bare.map(levelWords))}`))
  if (left.length) parts.push({ title: 'Also sold as', lines: [...left.map(l => l.name), 'Ask again with the layout for their prices.'] })
  const specials = p.options.specials.flatMap(s => { const at = cat.extras.filter(x => !x.divan && fold(x.label) === fold(s)), usual = at.find(x => !x.withCorner), corner = at.find(x => x.withCorner); return usual || corner ? [`${full(s)}: ${usual ? rm(usual.rm) : ''}${corner ? `${usual ? ' (' : ''}${rm(corner.rm)} on a corner sofa${usual ? ')' : ''}` : ''}`] : [] })
  parts.push({ title: 'Extras it can have, on top', lines: specials })
  if (new Set(rows.map(r => r[0])).size < new Set(rows.map(r => r[1])).size) rules.push('Where two sofas seat as many, say the cheaper one first.')
  if (rows.some(r => /(side|only)$/.test(r[1]))) rules.push('Pieces stand left to right as one faces the sofa. “Either side”: its chaise or its long side may be on the left or the right, at the same price. “This way round only”: not on the other side at that price.')
  rules.push('Say a price only as it stands in the table, with the size and the fabric it is for. “-” is not sold: never give another figure in its place.')
  return { parts, rules }
}

function bedParts(cat: Catalogue, p: Product, a: Asked, missing: Missing[]): { parts: Part[]; rules: string[] } {
  const want = a.text('size').toLowerCase().replace(/\s*(size|bed)$/, ''), code = SIZE_OF[want] ?? BED_SIZES.find(s => s.code.toLowerCase() === want)?.code
  const sizes = bedSizes(p), some = code ? sizes.filter(s => s.code === code) : sizes
  const parts: Part[] = code && !some.length ? [{ title: 'That size', lines: [`${p.name} is not sold in ${want}.`] }] : []
  const at = some.length ? some : sizes
  if (!sizes.length) { missing.push(lacks('price', called(p))); return { parts: [{ title: 'Price', lines: ['No price is in the system. Say a colleague will give the price.'] }], rules: [] } }
  if (p.kind === 'MATTRESS') {
    parts.push({ title: 'Price in RM', table: { head: ['Size', 'Price'], rows: at.map(s => [s.name, figure(flatPrice(s.prices) ?? 0)]).filter(r => r[1] !== '0'), rm: 1 } })
    if (p.options.thick) parts.push({ title: 'Thickness', lines: [`${p.options.thick} cm`] })
    return { parts, rules: [] }
  }
  const { groups, no, said, can, rules: ofFabric } = fabricsFor(cat, p, a.text('fabric'))
  parts.push(...said)
  const rows = at.map(s => [s.name, ...groups.map(g => cell(bedQuote(cat, p, s, g)))]).filter(r => r.slice(1).some(c => c !== '-'))
  parts.push({ title: 'Fabrics it comes in', lines: fabricLines(cat, p, groups, !!a.text('fabric') && !no) }, ...can)
  if (rows.length) parts.push({ title: 'Price in RM, by fabric; an add-on is in it already. The mattress is not in it', table: { head: ['Size', ...groups.map((_, i) => LETTERS[i])], rows, rm: 1 } })
  else { parts.push({ title: 'Price', lines: ['No price is in the system for the fabrics it comes in. Say a colleague will give the price.'] }); missing.push(lacks('price', called(p))) }
  const inch = (s: string) => parseFloat(s)
  const divan = cat.extras.filter(x => x.divan && p.options.divan.some(d => inch(d) === inch(x.label))), byRm = [...new Set(divan.map(x => x.rm))].sort((x, y) => x - y)
  const plain = p.options.divan.filter(d => !divan.some(x => inch(x.label) === inch(d))).map(d => `${inch(d)}″`)
  const specials = p.options.specials.flatMap(s => { const x = cat.extras.find(e => !e.divan && !e.withCorner && fold(e.label) === fold(s)); return x ? [`${full(s)}: ${rm(x.rm)}`] : [] })
  parts.push({ title: 'Extras it can have, on top', lines: [...(plain.length && divan.length ? [`Base height ${list(plain)}: no extra`] : []), ...byRm.map(r => `Base height ${list(divan.filter(x => x.rm === r).map(x => `${inch(x.label)}″`))}: ${rm(r)}`), ...specials] })
  return { parts, rules: [...ofFabric, 'Say a price only as it stands in the table, with the size it is for. “-” is not sold.'] }
}

/** The frame of a 2990's sofa is covered for life, the frame alone (Loo, 2027-01-01). The rest is as Marketing wrote it, of the product or once for its kind, or a colleague's to say. */
const FRAME = 'Frame: lifetime warranty. That is the frame alone.'
const UNWRITTEN = 'Not written. Say a colleague will check.', REST_UNWRITTEN = 'Foam, fabric, leather and moving parts: not written. Say a colleague will check.'
const COVER = /warrant|guarantee|保修|保养期|质保|質保|jaminan|waranti/i
/** Its lines as they were typed; a heading and what stands under it are one. */
const typed = (v: string) => v.replace(/([:：])\s*\n+/g, '$1 ').split('\n')
/** It gives the frame a number of years: a second answer, beside the owner's. */
const timesFrame = (v: string) => typed(v).flatMap(l => l.split(/[,，;；。]|\.\s/)).some(x => /frame|structur|rangka|骨架|框架|结构|結構/i.test(x) && /[\d一二两兩三四五六七八九十]\s*-?\s*(years?|yrs?|months?|年|个月|個月|tahun|bulan)/i.test(x) && !/life\s*-?\s*time|seumur hidup|终身|終身/i.test(x))
/** What it says of money is left out, as everywhere, and that it does is said: a trial with a charge is no free one. */
const coverLines = (r: { name: string; v: string }) => {
  const [first, ...more] = typed(r.v).map(written).filter(Boolean)
  return [...(first ? [`${r.name.trim()}: ${first}`, ...more] : []), ...(MONEY.test(r.v) ? ['Something of money is written with it: say a colleague will tell that part.'] : [])]
}
const ONE_TRIAL = 'Of a trial say what stands here and no more: whether money is given back or the product is exchanged is a colleague’s to tell, unless it is written.'
const ofTrial = (lines: readonly string[]) => (lines.some(l => /\btrials?\b|试睡|試睡|\b(per)?cubaan\b/i.test(l)) ? [ONE_TRIAL] : [])
/** What one product, or a whole kind, is covered for; `left`: what nobody wrote, '' for nothing. */
function covered(cat: Catalogue, kind: string, rows: ReadonlyArray<{ name: string; v: string }>): { said: string[]; left: string } {
  const frame = cat.list === '2990' && kind === 'SOFA', said = rows.flatMap(coverLines)
  // Two answers for its frame: neither is said until Marketing puts it right.
  if (frame && rows.some(r => timesFrame(r.v))) return { said: ['Two answers are written for its frame: say a colleague will check.'], left: UNWRITTEN }
  return { said: [...(frame ? [FRAME] : []), ...said], left: said.length ? '' : frame ? REST_UNWRITTEN : UNWRITTEN }
}
/** As Marketing wrote it once for all of a kind. */
const ofKind = (cat: Catalogue, kind: string) => covered(cat, kind, [{ name: 'Warranty', v: cat.warranty.of[kind] ?? '' }])
/** One product's: as its card has it. With nothing published it goes by its kind's (Loo, 2027-01-02: “need read”), unless somebody began one of its own, which is nobody's to tell yet. */
const warrantyOf = (cat: Catalogue, p: Product) => (p.doc?.live ? covered(cat, p.kind, rowsSeen(p.doc).filter(r => COVER.test(r.name))) : cat.warranty.own.has(p.key) ? covered(cat, p.kind, []) : ofKind(cat, p.kind))
/** No longer than that, in whole sentences where there are any. */
const cut = (s: string, most: number) => (s.length <= most ? s : /^[\s\S]*(?:[.!?](?=\s|$)|[。！？])/.exec(s.slice(0, most))?.[0] ?? `${s.slice(0, most).replace(/\s+\S*$/, '')}…`)
function storyParts(cat: Catalogue, p: Product, missing: Missing[]): Part[] {
  const d = p.doc?.live ? p.doc : null, series = d?.series ? cat.series.get(d.series) : undefined
  const items = d ? told(d).flatMap(x => { const t = written(x.t), h = written(x.h), more = written(x.f); return t ? [`${x.name.trim()}: ${cut([h && !t.startsWith(h) ? `${h.replace(/[.。]$/, '')}.` : '', t, more].filter(Boolean).join(' '), 900)}`] : [] }) : []
  const spec = d ? rowsSeen(d).flatMap(r => (!COVER.test(r.name) && written(r.name) && written(r.v) ? [`${r.name.trim()}: ${written(r.v.trim().replace(/\s*\n+\s*/g, '; '))}`] : [])) : []
  const about = series ? [[written(series.text), written(series.features)].filter(Boolean).join(' ')].filter(Boolean).map(t => `${shortSeries(series.name)} series: ${t}`) : []
  if (!items.length) missing.push(lacks('material and comfort', called(p)))
  const warranty = warrantyOf(cat, p)
  if (warranty.left) missing.push(lacks('warranty', called(p)))
  return [
    { title: 'What it is like', lines: [...items, ...about, ...(items.length || about.length ? [] : ['Nothing is published of its story, its materials or its feel. Say a colleague will tell, or invite the customer to try it.'])] },
    { title: 'Details', lines: spec }, { title: 'Warranty', lines: [...warranty.said, ...(warranty.left ? [warranty.left] : [])] },
  ]
}
/** "Arrus" is a Firm and a Soft: their prices side by side, for the customer to choose. */
function mattressesOf(cat: Catalogue, a: Asked): Answer | null {
  const m = meant(cat, a.text('product')), on = m.hits.filter(p => p.on)
  if (cat.list !== '2990' || m.by === 'like' || on.length < 2 || on.length > 3 || on.some(p => p.kind !== 'MATTRESS')) return null
  const want = a.text('size').toLowerCase().replace(/\s*(size|bed)$/, ''), code = SIZE_OF[want]
  const rows = on.flatMap(p => bedSizes(p).filter(s => !code || s.code === code).flatMap(s => { const n = flatPrice(s.prices); return n ? [[called(p), s.name, figure(n)]] : [] }))
  // Most have their kind's warranty, and so the same.
  const cover = on.map(p => warrantyOf(cat, p).said), same = cover.every(c => c.join() === cover[0].join()) ? cover[0] : []
  return rows.length ? answer('found', [{ title: on.map(called).join(', '), lines: [`Mattresses of ${cat.brand.name}, sold today. Ask the customer which one.`] }, { title: 'Price in RM', table: { head: ['Product', 'Size', 'Price'], rows, rm: 2 } }, { title: 'Warranty of each of them', lines: same }],
    [`For what one of them is like${same.length ? ' or its thickness' : ', its thickness or its warranty'}, ask with its whole name.`, ...ofTrial(same), ASK_COLLEAGUE]) : null
}
function product(cat: Catalogue, a: Asked): Answer {
  const two = mattressesOf(cat, a)
  if (two) return two
  const p = one(cat, a.text('product'))
  if ('is' in p) return p
  const missing: Missing[] = [], priced = cat.list === '2990'
  const { parts, rules } = !priced ? { parts: [{ title: 'Price', lines: ['Not in the system. Say a colleague will give the price.'] }], rules: [NO_PRICES] }
    : p.kind === 'SOFA' ? sofaParts(cat, p, a, missing) : p.kind === 'MATTRESS' || p.kind === 'BEDFRAME' ? bedParts(cat, p, a, missing) : flatParts(p, missing)
  if (!priced) missing.push(lacks('price', `every product of ${cat.brand.name}`))
  const told = storyParts(cat, p, missing)
  return answer('found', [{ title: called(p), lines: [`${kindOf(p)[0].toUpperCase()}${kindOf(p).slice(1)} of ${cat.brand.name}. Sold today.`] }, ...parts, ...told], [...rules, ...ofTrial([...warrantyOf(cat, p).said, ...told.flatMap(x => x.lines ?? [])]), ASK_COLLEAGUE], missing)
}
function flatParts(p: Product, missing: Missing[]): { parts: Part[]; rules: string[] } {
  const rows = p.skus.flatMap(s => { const n = flatPrice(s.prices); return n ? [[s.size ?? 'One size', figure(n)]] : [] })
  if (!rows.length) { missing.push(lacks('price', called(p))); return { parts: [{ title: 'Price', lines: ['No price is in the system. Say a colleague will give the price.'] }], rules: [] } }
  return { parts: [{ title: 'Price in RM', table: { head: ['Size', 'Price'], rows, rm: 1 } }], rules: [] }
}

// ── 3 · Photos and a video ───────────────────────────────────────────────────

/** What a home says to anybody who asks: the sofa in it, and condo or landed. Never the town, the month or whose it is. */
type HomeSaid = Home & { facts?: { homeType?: string; colour?: string } }
const homeShows = (h: HomeSaid) => ['In a customer’s home', h.facts?.homeType?.trim().toLowerCase(), written(h.lay), written(h.facts?.colour ?? '')].filter(Boolean).join(', ')
function shotsOf(p: Product): Array<{ f: Shot; shows: string }> {
  const d: ProductDoc | null = p.doc
  if (!d) return []
  const items = told(d)
  const mine = !d.live ? [] : d.photos.map(f => {
    const of = items.filter(x => x.m === f.id || (x.two && x.p1 === f.id)).filter(x => written(x.h) || !/^about$/i.test(x.name.trim())).map(x => [x.name.trim(), written(x.h)].filter(Boolean).join(': '))
    return { f, main: f.id === d.face?.id, shows: of.length ? of.join('; ') : f.id === d.face?.id ? `The ${p.name} itself` : `The ${p.name}, another picture` }
  }).sort((a, b) => Number(b.main) - Number(a.main))
  const homes = homesOf(d).map(h => ({ f: h, shows: homeShows(h) }))
  // What Marketing pinned goes before everything else (Loo, 2027-01-02: "ai if want to send to customer … will send this prefer photo first").
  return [...homes.filter(h => h.f.pin), ...mine, ...homes.filter(h => !h.f.pin)]
}
function media(cat: Catalogue, a: Asked): Answer {
  const p = one(cat, a.text('product'))
  if ('is' in p) return p
  const film = a.one('show') === 'video', all = shotsOf(p).filter(x => isFilm(x.f) === film), id = fold(p.code ?? p.name)
  const words = a.text('of').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !/^(the|and|for|its|can|see|how)$/.test(w))
  const hits = (x: { shows: string }) => words.filter(w => x.shows.toLowerCase().includes(w)).length
  const ready = all.flatMap((x, i) => { const file = fileOf(x.f); return file ? [{ shows: x.shows, media: { id: `${id}-${film ? 'v' : 'p'}${i + 1}`, kind: film ? 'video' as const : 'photo' as const, shows: x.shows, ...file } }] : [] }).sort((x, y) => hits(y) - hits(x))
  const heavy = all.length - ready.length, what = film ? 'video' : 'photos'
  if (!ready.length) {
    return answer('none', [{ title: called(p), lines: [`No ${film ? 'video' : 'photo'} of it may be sent${heavy ? ': what there is, is too large to arrive' : ' yet'}.`] }],
      [`Say there is no ${film ? 'video' : 'photo'} to send. Never send another product’s in its place. Invite the customer to see it in the showroom.`], [lacks(heavy ? `smaller ${film ? 'video (25 MB or less)' : 'photo (8 MB or less)'}` : film ? 'video' : 'photos', called(p))])
  }
  const some = ready.slice(0, film ? 1 : 3)
  return answer('found', [{ title: `${called(p)}, ${what}`, media: some.map(x => x.media) }, ...(ready.length > some.length ? [{ title: 'More', lines: [`${ready.length - some.length} more. Say what the customer wants to see to get another.`] }] : [])],
    ['Send only these, by their id, and say only what stands beside each one.'], [])
}

// ── 4 · Promotions ───────────────────────────────────────────────────────────

const sizeName = (code: string) => BED_SIZES.find(s => s.code === code.toUpperCase())?.name ?? code
/** What a promotion is about, in words: a product by the name it goes by today. Nothing where it is no longer sold. */
function itemWords(cat: Catalogue, x: About): string {
  const p = cat.products.find(m => m.key === x.id) ?? cat.products.find(m => m.skus.some(s => s.code === x.code) || (x.code && m.code === x.code))
  if (!p && (x.id || x.code)) return x.code && !x.id ? x.name : ''
  if (p && !p.on) return ''
  const of = [x.sizes.length ? x.sizes.map(sizeName).join(' or ') : '', x.pieces.length ? `with ${x.pieces.map(c => (c === 'CNR' ? 'a corner piece' : c)).join(' or ')}` : '', x.slots.length ? `as ${piecesWords(x.slots.map(s => s[0]))}` : ''].filter(Boolean)
  const name = p?.name || (x.kind ? `any ${KIND_NAME[x.kind] ?? x.kind.toLowerCase()}` : '')
  return name && of.length ? `${name} (${of.join(', ')})` : name
}
const namesOf = (cat: Catalogue, l: About[]) => l.map(x => itemWords(cat, x)).filter(Boolean)
const anyOf = (l: string[]) => (l.length > 1 ? `any one of ${list(l, 20)}` : l[0] ?? '')
/** “any one of the mattresses AKKA-FIRM, AKKA-SOFT”: the names alone say nothing of what they are. */
const SAID_KIND: Record<string, string> = { sofa: 'sofas', mattress: 'mattresses', 'bed frame': 'bed frames' }
const withKind = (cat: Catalogue, l: string[]) => {
  const of = (name: string) => { const p = cat.products.find(x => x.on && (name === x.name || name.startsWith(`${x.name} (`))), k = p ? kindOf(p) : ''; return k in SAID_KIND ? k : '' }
  const kinds = [...new Set(l.map(of))]
  if (kinds.length === 1) return !kinds[0] ? anyOf(l) : l.length > 1 ? `any one of the ${SAID_KIND[kinds[0]]} ${list(l, 20)}` : `the ${kinds[0]} ${l[0]}`
  return anyOf(l.map(n => `${n}${of(n) ? `, ${of(n)}` : ''}`))
}
/** What is got, and at what price: the special one where it is less than the usual, and, of a `promo`, free where it has none. */
function gets(cat: Catalogue, x: Promotion): string {
  if (x.type === 'free_gift') return x.get.map(g => itemWords(cat, g)).filter(Boolean).map(n => `${x.qty} × ${n}`).join(', ')
  const by = new Map<string, string[]>()
  for (const g of x.get) {
    const p = cat.products.find(m => m.key === g.id), name = itemWords(cat, g)
    if (!p || !name) continue
    const sizes = (bedSizes(p).length ? bedSizes(p).map(s => ({ name: s.name, prices: s.prices })) : p.skus.map(s => ({ name: s.size ?? '', prices: s.prices }))).filter(s => !g.sizes.length || g.sizes.some(c => s.name.startsWith(sizeName(c))))
    const own = sizes.flatMap(s => { const y = s.prices.find(v => v.w); return y?.w ? [{ name: s.name.replace(/,.*/, ''), w: y.w, less: y.w < y.p }] : [] }), special = own.filter(s => s.less)
    if (!own.length) { if (x.type === 'promo') by.set('free', [...(by.get('free') ?? []), name]); continue }
    for (const w of new Set(special.map(s => s.w))) {
      const at = special.filter(s => s.w === w).map(s => s.name), not = sizes.map(s => s.name.replace(/,.*/, '')).filter(n => !at.includes(n))
      by.set(rm(w), [...(by.get(rm(w)) ?? []), !not.length || !at.some(Boolean) ? name : `${name} (${not.length < at.length ? `not ${not.join(' or ')}` : at.join(', ')})`])
    }
  }
  const at = [...by].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([price, of]) => `${withKind(cat, of)} ${price === 'free' ? 'free' : `at ${price}`}`)
  return at.length ? `${x.qty > 1 ? `${x.qty} times: ` : ''}${at.join(', or ')}` : ''
}
/** “Any promotion on mattresses?” asks of a kind, not of a product. */
const KIND_ASKED: ReadonlyArray<[string, RegExp]> = [['SOFA', /^(?:an?\s+|any\s+|the\s+)?sofas?$|^沙[发發]$/i], ['MATTRESS', /^(?:an?\s+|any\s+|the\s+)?mattress(?:es)?$|^tilam$|^床[垫墊]$/i], ['BEDFRAME', /^(?:an?\s+|any\s+|the\s+)?bed(?:\s?frame)?s?$|^katil$|^床架?$/i]]
function promotions(cat: Catalogue, a: Asked): Answer {
  if (cat.list !== '2990') return answer('unknown', [{ title: 'Promotions', lines: [`No promotion of ${cat.brand.name} is in the system.`] }], ['Say a colleague will tell what is on. Never say a discount.'], [lacks('promotions', cat.brand.name)])
  const words = a.text('product'), kind = KIND_ASKED.find(([, re]) => re.test(words))?.[0], m = words && !kind ? meant(cat, words) : null
  // "Arrus" is Firm and Soft: both are asked for, and mostly on the same terms.
  const all = kind ? cat.products.filter(x => x.on && x.kind === kind) : m && m.by !== 'like' ? m.hits.filter(x => x.on) : []
  if (words && !kind && (!all.length || all.length > 4)) { const why = one(cat, words); if ('is' in why) return why }
  const p = all.length ? { names: kind ? `a ${KIND_NAME[kind]}` : all.map(called).join(', ') } : null
  const isIt = (x: About) => all.some(p => x.id === p.key || p.skus.some(s => s.code === x.code) || (!x.id && !x.code && !x.set && x.kind === p.kind) || (!!x.set && p.sets.some(s => s.id === x.set)))
  // Of one product: what it earns, and what it is got with.
  const on = !p ? cat.promotions : cat.promotions.flatMap(x => { const buy = x.buy.filter(isIt), get = x.get.filter(isIt); return buy.length ? [{ ...x, buy }] : get.length ? [{ ...x, get }] : [] })
  // The same gifts with several products are one line.
  const gifts = new Map<string, { who: string[]; what: string[] }>()
  for (const x of on.filter(g => g.type === 'free_gift')) {
    const who = namesOf(cat, x.buy), what = gets(cat, x), key = who.join()
    if (key && what) gifts.set(key, { who, what: [...(gifts.get(key)?.what ?? []), what] })
  }
  const together = new Map<string, string[]>()
  for (const { who, what } of gifts.values()) { const key = [...what].sort().join(' and '); together.set(key, [...new Set([...(together.get(key) ?? []), ...who])]) }
  const lines = [
    ...on.filter(x => x.type !== 'free_gift').flatMap(x => { const who = withKind(cat, namesOf(cat, x.buy)), what = gets(cat, x); return who && what ? [`Buy ${who}: for each, get ${what}`] : [] }),
    ...[...together].map(([what, who]) => `Buy ${withKind(cat, who)}: free with each, ${what}`),
  ]
  const shown = lines.slice(0, 10)
  return lines.length ? answer('found', [{ title: p ? `Promotions with ${p.names}` : 'Promotions on today', lines: shown }, ...(lines.length > 10 ? [{ title: 'More', lines: [`${lines.length - 10} more. Ask with a product’s name.`] }] : [])],
    ['Say what to buy and what is got, as it stands here. Promise no other discount, and no date it ends on: none is in the system. Nothing says whether two of them go together, or the size of a mattress that is got free: a colleague confirms that.',
      // “Buy our sofas and …” is untrue of those that are not in it.
      ...(shown.some(l => /^Buy any one of the /.test(l)) ? ['Where products are named, it is for those alone: say “selected sofas” or “selected mattresses”, or name them, never “our sofas” or “any mattress”.'] : [])])
    : answer('none', [{ title: p ? `Promotions with ${p.names}` : 'Promotions on today', lines: ['None.'] }], ['Say there is no promotion on it now. Promise none.'])
}

// ── 5 · Campaigns ────────────────────────────────────────────────────────────

/** What a customer gets, or pays: the POS's to say, so no word of it is taken from a campaign. */
const GIVES = /\d(\.\d+)?\s?(%|折)|半[价價]|\b(half[- ]?price|free|f\.?o\.?c|percuma|gratis|vouchers?|baucar|rebates?|rebat|discounts?|diskaun|\d+\s?off|buy\s?\d|beli\s?\d|cash\s?back)\b|[送赠贈]|免[运運]?[费費]|包[运運]|[优優]惠券|折扣|减价|減價/i
const plainly = (s: string) => { const t = written(s); return t && !GIVES.test(t) && !/\bRM|\d{4,}/i.test(t.replace(/\b20\d\d\b|\b2990\W?s\b/gi, '')) ? t : '' }
const A_CAMPAIGN: Record<string, string> = { promotion: 'A promotion', launch: 'A launch', fair: 'A fair', festive: 'A festive campaign', branding: 'A campaign' }
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dated = (d: string) => `${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1] ?? ''} ${d.slice(0, 4)}`
/** Those with Marketing's switch on, on the days they run: what, on which products, until when. What one gives stands in the promotions or nowhere. */
function campaigns(cat: Catalogue): Answer {
  if (!cat.campaigns.length) return answer('none', [{ title: 'Campaigns', lines: ['No campaign is open to be told to customers.'] }], ['Do not name a campaign or an event. For what is on, use get_promotions.'])
  const on = (c: Campaign) => c.products.flatMap(x => {
    if (x.id === 'all') return ['everything in the showroom']
    const kind = /^all:(.+)$/.exec(x.id)?.[1], p = x.id.startsWith('model:') ? cat.products.find(m => m.key === x.id.slice(6)) : null
    return kind ? [`every ${KIND_NAME[kind] ?? kind.toLowerCase()}`] : x.id.startsWith('model:') ? (p?.on ? [called(p)] : []) : plainly(x.name) ? [plainly(x.name)] : []
  })
  return answer('found', cat.campaigns.map(c => {
    const what = on(c)
    return { title: plainly(c.name) || A_CAMPAIGN[c.kind] || 'A campaign', lines: [...(plainly(c.theme) ? [`What it is about: ${plainly(c.theme)}`] : []), ...(what.length ? [`On: ${list(what)}`] : []), `From ${dated(c.from)} to ${dated(c.until)}`] }
  }), ['Say what is on and until when. What a customer gets with it, or saves, stands in get_promotions and nowhere else: where it is not there, a colleague in the showroom will tell them.'])
}

/** What the ad a customer came from is about, in words; '' for one nobody confirmed. */
export function adWords(cat: Catalogue, id: string | null | undefined): string {
  const ad = id ? cat.ads.find(a => a.id === id) : undefined
  if (!ad) return ''
  const named = ad.products.flatMap(x => { const p = cat.products.find(m => m.key === x.key); return p ? [p.on ? called(p) : `${called(p)} (no longer sold)`] : x.name ? [x.name] : [] })
  return named.length ? `${ad.kind}: ${list(named)}` : `${ad.kind}, no one product`
}

// ── 6 · Showrooms, instalments, delivery ─────────────────────────────────────

const HOURS = /\d\s*[.:]?\s*\d{0,2}\s*(am|pm)\b|\d{1,2}\s*[:.]\s*\d{2}\s*[-–—]\s*\d|营业|營業|waktu operasi/i
/** Bold letters out of the maths alphabet, as people paste them: read as the letters they are. Nothing else is touched. */
const plain = (s: string) => s.replace(/[\u{1D400}-\u{1D7FF}]/gu, c => c.normalize('NFKC'))
function store(cat: Catalogue, a: Asked): Answer {
  const about = a.one('about')
  const cards = (kind: (cat: { kind: string; label: string }) => boolean) => cat.info.cards.filter(c => isLive(c, cat.today) && infoBody(c)).filter(c => { const k = cat.info.cats.find(x => x.id === c.catId); return !!k && kind(k) })
  const lines = (c: InfoCard) => plain(infoBody(c)).split('\n').map(l => l.trim()).filter(Boolean)
  if (about === 'instalments') {
    const on = cards(k => /payment|instal/i.test(k.label))
    return on.length ? answer('found', on.slice(0, 3).map(c => ({ title: plain(c.name) || 'Instalments', lines: lines(c) })), ['Say only the banks, months and rates here. Whether somebody is approved is the bank’s to say.'])
      : answer('unknown', [{ title: 'Instalments', lines: ['Nothing is written of them.'] }], [ASK_COLLEAGUE], [lacks('instalments', cat.brand.name)])
  }
  if (about === 'delivery') return delivery(cat)
  if (about === 'warranty') {
    const kinds = Object.keys(KIND_NAME).filter(k => cat.products.some(p => p.on && p.kind === k)).map(k => ({ name: KIND_NAME[k], ...ofKind(cat, k) })), known = kinds.filter(k => k.said.length), bare = kinds.filter(k => !k.said.length)
    return answer(known.length ? 'found' : 'unknown', [
      ...known.map(k => ({ title: `Warranty, ${k.name}`, lines: [...k.said, ...(k.left ? [k.left] : [])] })),
      { title: known.length ? 'Warranty, the others' : 'Warranty', lines: bare.length ? [`Nothing general is written for ${list(bare.map(k => k.name))}.`] : known.length ? [] : ['Nothing general is written of it.'] },
    ], ['This is what a whole kind goes by, and one product may have its own: where the customer named one, look at it with get_product before you say its warranty.', ...ofTrial(known.flatMap(k => k.said)), ASK_COLLEAGUE])
  }
  const on = cards(k => k.kind === 'showroom'), shown = on.slice(0, 6), bare = shown.filter(c => !HOURS.test(plain(infoBody(c))))
  return on.length ? answer('found', shown.map(c => ({ title: plain(c.name), lines: [...lines(c), ...(bare.includes(c) ? ['Opening hours: not written. Say a colleague will confirm them.'] : [])] })), ['Say an address, its hours and its link exactly as they stand here.'], bare.map(c => lacks('opening hours', plain(c.name))))
    : answer('unknown', [{ title: 'Showrooms', lines: ['None is written.'] }], [ASK_COLLEAGUE], [lacks('showrooms', cat.brand.name)])
}
function delivery(cat: Catalogue): Answer {
  const f = cat.delivery
  const rules = ['Only when the customer asks about delivery. Say the showroom colleague confirms the fee. Never offer, promise or hint at free delivery.']
  if (!f) return answer('unknown', [{ title: 'Delivery', lines: ['No delivery fee is in the system.'] }], ['Say a colleague will tell the delivery fee. Never offer free delivery.'], [lacks('delivery fee', cat.brand.name)])
  const same = new Map<string, string[]>()
  for (const r of f.rules) { const who = namesOf(cat, r.on); if (who.length) { const key = `${rm(r.fee ?? f.base)}${(r.second ?? f.second) !== null ? `, and ${rm((r.second ?? f.second)!)} as the second delivery` : ''}`; same.set(key, [...(same.get(key) ?? []), ...who]) } }
  const per = (x: (typeof cat.orderAddOns)[number]) => (x.per === 'floor_item' ? ` for each item and each floor${x.freeFloors !== null ? ` above floor ${x.freeFloors}` : ''}` : x.per === 'piece' ? ' each' : '')
  return answer('found', [
    { title: 'Standard delivery fee', lines: [`${rm(f.base)} for an order.`, ...(f.second !== null ? [`A sofa does not come together with a mattress or a bed frame: the second delivery is ${rm(f.second)}.`] : []), ...[...same].map(([fee, who]) => `${list(who, 20)}: ${fee}.`)] },
    { title: 'What can be added', lines: cat.orderAddOns.map(x => `${x.name}: ${rm(x.rm)}${per(x)}`) },
  ], rules)
}

// ── Where each reads ─────────────────────────────────────────────────────────

export function readsOf(cat: Catalogue, id: ToolId): Source[] {
  const on = cat.products.filter(p => p.on), priced = on.filter(p => p.skus.length), n = (x: number, one: string, more = `${one}s`) => `${x.toLocaleString('en')} ${x === 1 ? one : more}`
  const pos = cat.list === '2990', kinds = Object.keys(KIND_NAME).filter(k => cat.warranty.of[k]).map(k => KIND_NAME[k])
  const cover = { from: 'Marketing, warranty by kind', has: kinds.length ? `Written for ${kinds.join(', ')}` : 'None written', at: kinds.length ? cat.at.warranty : null }
  if (id === 'get_store_info') {
    const cards = (kind: (k: { kind: string; label: string }) => boolean) => cat.info.cards.filter(c => isLive(c, cat.today) && cat.info.cats.some(k => k.id === c.catId && kind(k))).length
    return [
      { from: 'General info, showrooms', has: n(cards(k => k.kind === 'showroom'), 'showroom'), at: cat.at.info }, { from: 'General info, instalments', has: n(cards(k => k.kind !== 'showroom'), 'card'), at: cat.at.info },
      cover, { from: pos ? '2990 POS, delivery fee' : 'Delivery fee', has: cat.delivery ? `${rm(cat.delivery.base)} an order` : 'None in the system', at: cat.delivery ? cat.at.prices : null },
    ]
  }
  if (id === 'get_campaigns') return [{ from: 'Marketing, campaigns', has: cat.campaigns.length ? `${n(cat.campaigns.length, 'campaign')} open to customers today` : 'None open to customers', at: null }]
  if (!cat.list) return [{ from: 'Products', has: 'None in the system', at: null }]
  if (id === 'get_promotions') return [{ from: pos ? '2990 POS, promotions' : 'Promotions', has: pos ? `${n(cat.promotions.length, 'promotion')} on` : 'None in the system', at: pos ? cat.at.prices : null }]
  const told = { from: 'Marketing, products', has: `${n(on.filter(p => p.doc?.live).length, 'story', 'stories')} published of ${on.length}`, at: cat.at.stories }
  if (id === 'get_product_media') {
    const files = on.flatMap(p => shotsOf(p)), homes = on.reduce((sum, p) => sum + (p.doc ? homesOf(p.doc).length : 0), 0), films = files.filter(x => isFilm(x.f)).length
    return [{ from: 'Marketing, products', has: `${n(files.length - films - homes, 'photo')}, ${n(films, 'video')}`, at: cat.at.stories }, { from: 'Customers’ homes in use', has: n(homes, 'photo'), at: cat.at.stories }]
  }
  const list = { from: pos ? '2990 POS, Modular' : 'Marketing, products', has: `${n(on.length, 'product')} sold, ${cat.products.length - on.length} no longer`, at: cat.at.products }
  const prices = { from: pos ? '2990 POS, price list' : 'Prices', has: pos ? `${priced.length} with a price, ${on.length - priced.length} without` : 'None in the system', at: pos ? cat.at.prices : null }
  return id === 'get_product' ? [list, prices, told, cover] : [list, prices]
}

const RUN: Record<ToolId, (cat: Catalogue, asked: Asked) => Answer> = { search_products: search, get_product: product, get_product_media: media, get_promotions: promotions, get_campaigns: campaigns, get_store_info: store }
/** One look-up. Whatever comes as its arguments is read as text or a whole number, short, and as one of the choices where there are some. */
export function look(cat: Catalogue, id: ToolId, input: unknown): Answer {
  const t = toolOf(id)!, row = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const text = (k: string) => { const v = row[k]; return (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').replace(/\s+/g, ' ').trim().slice(0, 120) }
  return RUN[id](cat, {
    text, number: k => { const n = Math.trunc(Number(row[k])); return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000) : 0 },
    one: k => { const f = t.fields[k], all = f && 'enum' in f ? f.enum ?? [] : []; return all.find(x => x.toLowerCase() === text(k).toLowerCase()) ?? all[0] ?? '' },
  })
}
