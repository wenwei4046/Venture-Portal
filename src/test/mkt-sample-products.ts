import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The handoff's own products (docs/design_handoff_marketing_view_v2/design/Product.dc.html: 2990's models and Carres's as they
// stood on 25 December, the one story told so far, the three series), answered as the database answers them — mkt_product_list()
// and mkt_product(), migs 20261227110000, 20261227223000, 20261231070000 and 20270110100000 (each of 2990's has its photo in the POS, the design's one of it) — so that a page drawn with them can be held against pictures 15a–15f and
// 18k. A picture keeps the name of the design's own.

export type Row = Record<string, unknown>
type Line = [id: string, name: string, code: string, cat: string, on: number, pic: string, skus: number, facts: [string, string][]]

const root = join(process.cwd(), 'docs/design_handoff_marketing_view_v2')
const page = readFileSync(join(root, 'design/Product.dc.html'), 'utf8').replace(/\r\n/g, '\n')
const lines = (from: string, to: string): Line[] => page.slice(page.indexOf(from), page.indexOf(to)).split('\n').flatMap(l => (/^\s*\["[0-9a-f]{8}"/.test(l) ? [JSON.parse(l.trim().replace(/,$/, '')) as Line] : []))
const LINES = { 2990: lines('shops = {', 'carres: { name:'), carres: lines('carres: { name:', '// ── The series:') }
const KINDS: Record<string, string> = { Sofa: 'SOFA', Mattress: 'MATTRESS', Bedframe: 'BEDFRAME', Dining: 'DINING', Accessory: 'ACCESSORY', 'Sofa accessory': 'FABRIC_ACCESSORY' }
/** A text of the design's class, as JavaScript writes it between single quotes. */
const said = (from: string, key: string) => {
  const at = page.indexOf(from)
  const [, words] = new RegExp(`${key}: '((?:[^'\\\\]|\\\\.)*)'`).exec(page.slice(at)) ?? []
  return JSON.parse(`"${(words ?? '').replace(/\\'/g, "'").replace(/"/g, '\\"')}"`) as string
}

export const productKey = (id: string) => `${id}-0000-4000-8000-000000000000`
export const SERIES_IDS = { signature: 'aaaaaaaa-0000-4000-8000-000000000001', beyond: 'aaaaaaaa-0000-4000-8000-000000000002', atelier: 'aaaaaaaa-0000-4000-8000-000000000003' }
const ALL = Object.values(SERIES_IDS)
export const sampleSeries = (): Row[] => [1, 2, 3].map((no, i) => ({
  id: ALL[i], no, name: said(`\t\t${no}: { name: '2990’s`, 'name'), text: said(`\t\t${no}: { name: '2990’s`, 'text'), tone: said(`\t\t${no}: { name: '2990’s`, 'tone'), feat: said(`\t\t${no}: { name: '2990’s`, 'feat'),
  price: [2990, 3990, 4990][i], own: false, from: no === 3, shade: 0, rev: 1, by: null, at: '2026-12-24T09:00:00+08:00',
}))
const QUESTIONS = JSON.parse(readFileSync(join(root, 'sample-data/product-questions.json'), 'utf8')) as { starts: Record<string, [string, string[]][]> }
export const sampleNames = (kinds: readonly string[] = Object.keys(KINDS)): Row => Object.fromEntries(kinds.map(k => [KINDS[k], (QUESTIONS.starts[k] ?? []).map(([name, items]) => ({ name, items }))]))

/** What SKU Master knows, back from the design's words to what the model holds. */
function options(facts: [string, string][]): Row {
  const of = (name: string) => facts.find(x => x[0] === name)?.[1] ?? ''
  const list = (v: string) => (v ? v.split(', ').map(x => x.replace('″', '"')) : null)
  const range = (v: string) => { const [a, b] = v.split(' to ').map(parseFloat); return b ? [`${a}"`, `${a + 2}"`, `${b}"`] : list(v) }
  const count = (v: string) => (parseInt(v, 10) || null)
  const size = { Single: 'S', 'Super single': 'SS', Queen: 'Q', King: 'K', 'Super king': 'SK' } as Record<string, string>
  return {
    sizes: list(of('Seat size') || of('Size'))?.map(x => size[x] ?? x) ?? null, modules: count(of('Modules')), divan: range(of('Divan height')), total: range(of('Total height')),
    thick: count(of('Thickness')), legs: list(of('Leg height')), fabrics: count(of('Fabric')),
  }
}

/** Where the design's pictures are served; a page drawn for looking at gives the prototype's own address. */
export const picture = (name: string, from = 'https://pictures.test/') => `${from}${name.replace('./', '')}`

const TOLD = '2392'
/** The story of 2392 as the POS sent it on 22 December. */
const items = (): Row[] => [['about', 'About', 'p1'], ['featured', 'Featured', null]].map(([id, name, m]) => {
  const at = `{ id: '${id}', name: '${name}'`
  return { id, name, h: '', t: said(at, 't'), f: said(at, 'f'), two: false, b1: '', b2: '', m, p1: null }
})
const shots = (l: Line, from?: string): Row[] => (l[5] ? [{ id: 'p1', pos: 'main', url: picture(l[5], from), mime: 'image/webp' }] : [])

/** The one its POS shows, there since the day these products are of. */
const front = (brand: '2990' | 'carres', l: Line, from?: string): Row =>
  (brand === '2990' && l[5] ? { posPhoto: { id: 'front', url: picture(l[5], from), mime: 'image/webp' }, posPhotoIs: { in: true, at: '2026-12-25T09:00:00+08:00', asked: '2026-12-25T10:00:00+08:00', quiet: false } } : { posPhoto: null, posPhotoIs: null })

const lineOf = (brand: '2990' | 'carres', l: Line): Row => {
  const told = brand === '2990' && l[1] === TOLD
  return {
    key: productKey(l[0]), name: l[1], kind: KINDS[l[3]] ?? 'OTHER', code: l[2] || null, on: l[4] === 1, typed: brand === 'carres', skus: brand === 'carres' ? 0 : l[6],
    series: told ? SERIES_IDS.beyond : null, price: null, asks: null, rev: brand === 'carres' ? 1 : 0, told, live: told,
    // As the POS has it: nobody published it here yet.
    ...(brand === 'carres' ? {} : { story: told, placed: false, shown: told ? { by: 'pos', series: SERIES_IDS.beyond, story: true } : null }),
  }
}

/** mkt_product_list(). */
export const sampleShop = (brand: '2990' | 'carres', from?: string): Row => ({
  co: { id: brand === '2990' ? 'co-2990' : 'co-carres', code: brand === '2990' ? '2990' : 'CAR', name: brand === '2990' ? '2990 Home' : 'Carres' }, feed: brand === '2990', series: brand === '2990' ? sampleSeries() : [], names: sampleNames(), warranty: { rev: 0, of: {}, by: null, at: null },
  rows: LINES[brand].map(l => ({ ...lineOf(brand, l), face: l[5] ? { url: picture(l[5], from) } : null })),
})

/** mkt_product(). `change`: something of it said otherwise. */
export function sampleProduct(brand: '2990' | 'carres', name: string, change: Row = {}, from?: string): Row {
  const l = LINES[brand].find(x => x[1] === name)
  if (!l) throw new Error(`The handoff has no product called ${name}`)
  const line = lineOf(brand, l)
  const told = line.told === true
  return {
    ...line, options: brand === 'carres' ? options([]) : options(l[7]), items: told ? items() : [], secs: null, rows: null, off: [], photos: shots(l, from), hero: l[5] ? 'p1' : null, homes: [], homesOn: true, warranty: '',
    telling: brand === 'carres' ? `telling-${name}` : '', kept: [], by: null, at: null, pos: told ? { seen: 'seen-1', at: '2026-12-22T16:20:00+08:00', same: false } : null, ...front(brand, l, from), ...change,
  }
}
