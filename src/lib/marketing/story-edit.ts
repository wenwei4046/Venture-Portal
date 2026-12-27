// A product and a series as they are changed on Marketing's page (Marketing View v2, 2026-12-27 — note 15): what stands on the
// screen, what of it is sent — only the parts that changed, each whole —, and what stands there once somebody else changed it
// meanwhile: a field left alone is theirs, one changed here is ours, and a story goes item by item, field by field. Words are
// kept as they are typed, spaces and all. Pure.

import { arrange, faceOf, shortSeries, shownAt, stampOf, toldOf, type Home, type ProductDoc, type Section, type Series, type Shot, type SpecRow, type StoryItem } from './stories'

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** Something both changed: what the other put there, and the way to take that instead of one's own. */
export interface Clash<F> { field: string; words: string; take: (now: F) => Partial<F> }
const figure = (n: number | null) => (n === null ? '–' : `RM ${n.toLocaleString('en-MY')}`)
const cut = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 60 ? `${t.slice(0, 59).trimEnd()}…` : t || '–' }

/** Two people's changes of one list, line by line: put on, taken off or moved here stands; a line both wrote on is ours where
 * we wrote and theirs where they did. */
export function mergeById<T extends { id: string }>(mine: readonly T[], was: readonly T[], theirs: readonly T[]): T[] {
  const at = (l: readonly T[]) => new Map(l.map(x => [x.id, x]))
  const [m, w, t] = [at(mine), at(was), at(theirs)]
  const mix = (own: T, old: T | undefined, now: T): T => (!old ? own : Object.fromEntries(
    Object.keys({ ...now, ...own }).map(k => [k, same(own[k as keyof T], old[k as keyof T]) ? now[k as keyof T] : own[k as keyof T]]).filter(x => x[1] !== undefined),
  ) as unknown as T)
  const out = theirs.flatMap(x => {
    const own = m.get(x.id)
    if (!own) return w.has(x.id) ? [] : [x]
    return [mix(own, w.get(x.id), x)]
  })
  /** After the nearest of those before it that is still there; else first. */
  const after = (list: T[], x: T, before: readonly T[]) => {
    let i = -1
    for (let k = before.length - 1; k >= 0 && i < 0; k--) i = list.findIndex(y => y.id === before[k].id)
    list.splice(i + 1, 0, x)
  }
  mine.forEach((x, i) => {
    if (t.has(x.id)) return
    const old = w.get(x.id)
    // Taken off by them, and not touched here: it goes. Written on here meanwhile, or begun here: it stays where it stood.
    if (!old || !same(x, old)) after(out, x, mine.slice(0, i))
  })
  const both = (l: readonly T[]) => l.filter(x => m.has(x.id) && w.has(x.id)).map(x => x.id)
  if (same(both(mine), both(was))) return out
  // Moved here: our order, and what they put on after the line it stood under.
  const rank = new Map(mine.map((x, i) => [x.id, i]))
  const moved = out.filter(x => rank.has(x.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
  out.forEach((x, i) => { if (!rank.has(x.id)) after(moved, x, out.slice(0, i)) })
  return moved
}

/** …of one list of marks: each as whoever moved it left it. */
export const mergeMarks = (mine: readonly string[], was: readonly string[], theirs: readonly string[]): string[] =>
  [...theirs.filter(x => mine.includes(x) || !was.includes(x)), ...mine.filter(x => !was.includes(x) && !theirs.includes(x))]

// ── A product ───────────────────────────────────────────────────────────────

const FIELDS = ['telling', 'name', 'kind', 'on', 'series', 'photos', 'homes', 'hero', 'items', 'secs', 'rows', 'off', 'homesOn', 'price', 'live'] as const
/** What can be changed of it, as it stands on the screen. `said`: the series and the price it was last published at, as whoever pressed
 * read them (`stampOf`) — '' where that was not here. Two are asked and done, and never stand: `again`, the tablets are to put it in once
 * more; `leave`, a change made in the POS (its id among those kept) that is not taken over. */
export type ProductFields = Pick<ProductDoc, (typeof FIELDS)[number]> & { said: string; again: boolean; leave: string }
const saidOf = (d: ProductDoc) => (d.shown?.by === 'here' ? stampOf(d.shown) : '')
export const productFields = (d: ProductDoc) => ({ ...Object.fromEntries(FIELDS.map(k => [k, d[k]])), said: saidOf(d), again: false, leave: '' }) as ProductFields
/** The product with what stands on the screen: what every view of it is drawn from. */
export function standing(d: ProductDoc, { said, again: _, leave, ...now }: ProductFields): ProductDoc {
  const p = { ...d, ...now, ...(said && said !== saidOf(d) ? { shown: shownAt(said) } : {}), ...(leave ? { kept: d.kept.map(k => (k.id === leave ? { ...k, left: true as const } : k)) } : {}) }
  return { ...p, told: toldOf(p), face: faceOf(p) }
}
/** What of it a tablet shows: while one of these is not kept yet, what the POS has is another story. */
const ON_TABLETS: readonly (keyof ProductPatch)[] = ['telling', 'photos', 'homes', 'hero', 'items', 'secs', 'homesOn', 'live', 'again']
export const moves = (p: ProductPatch) => ON_TABLETS.some(k => p[k] !== undefined)

type Sent = Pick<Shot, 'id' | 'path' | 'preview' | 'name' | 'lib'>
/** What is sent of it (`mkt_product_save`'s patch, where `live` is `pub`, and `out` what it was pressed at): the names are the fields' own. */
export interface ProductPatch {
  /** Which story stands: '' the POS's, or one written here, by its id. */
  telling?: string
  name?: string
  kind?: string
  on?: boolean
  series?: string | null
  photos?: Sent[]
  homes?: (Sent & Pick<Home, 'area' | 'lay' | 'say' | 'ok'>)[]
  hero?: string | null
  items?: StoryItem[]
  secs?: Section[] | null
  rows?: SpecRow[]
  off?: string[]
  homesOn?: boolean
  price?: string
  /** Back to a draft; or published — at the series and the price that were read (`said`), one word with it: never the one without the other. */
  live?: boolean | string
  again?: true
  leave?: string
}
const fileOf = (f: Shot): Sent => ({ id: f.id, ...(f.lib ? { lib: f.lib } : f.path ? { path: f.path, ...(f.preview ? { preview: f.preview } : {}), ...(f.name ? { name: f.name } : {}) } : {}) })

/** Only what changed. A name left empty is not sent: a product has one. */
export function productPatch(was: ProductFields, now: ProductFields): ProductPatch {
  const p: ProductPatch = {}
  if (now.telling !== was.telling) p.telling = now.telling
  if (now.name.trim() && now.name !== was.name) p.name = now.name
  if (now.kind !== was.kind) p.kind = now.kind
  if (now.on !== was.on) p.on = now.on
  if (now.series !== was.series) p.series = now.series
  if (!same(now.photos.map(fileOf), was.photos.map(fileOf))) p.photos = now.photos.map(fileOf)
  const home = (h: Home) => ({ ...fileOf(h), area: h.area, lay: h.lay, say: h.say, ok: h.ok })
  if (!same(now.homes.map(home), was.homes.map(home))) p.homes = now.homes.map(home)
  if (now.hero !== was.hero) p.hero = now.hero
  if (!same(now.items, was.items)) p.items = now.items
  if (!same(now.secs, was.secs)) p.secs = now.secs
  if (!same(now.rows, was.rows)) p.rows = now.rows
  if (!same(now.off, was.off)) p.off = now.off
  if (now.homesOn !== was.homesOn) p.homesOn = now.homesOn
  if (now.price !== was.price) p.price = now.price === null ? '' : String(now.price)
  if (now.live !== was.live || (now.live && now.said !== was.said)) p.live = now.live && now.said ? now.said : now.live
  if (now.again) p.again = true
  if (now.leave) p.leave = now.leave
  return p
}

/** What *Undo changes* puts back: its words and pictures as they were, never where it stands (its series, published or not, its
 * name). `pos`: the POS tells a story of it. Where it was the POS's until then, that one stands again; where the POS has none, what
 * was written here is taken out of it. */
export function undone(now: ProductFields, before: ProductFields, pos: boolean): Partial<ProductFields> {
  const put = (keys: readonly (keyof ProductFields)[]) => Object.fromEntries(keys.filter(k => !same(now[k], before[k])).map(k => [k, before[k]]))
  const facts = ['rows', 'off', 'price'] as const
  if (pos && !before.telling && now.telling) return { ...put(facts), telling: '' }
  return { ...put([...facts, 'items', 'secs', 'photos', 'hero', 'homes', 'homesOn']), ...(before.telling && before.telling !== now.telling ? { telling: before.telling } : {}) }
}

/** Photos taken off: named nowhere any more. */
export const withoutPhotos = (now: ProductFields, ids: readonly string[]): Partial<ProductFields> => {
  const off = (id: string | null | undefined) => (id && ids.includes(id) ? null : id ?? null)
  return {
    photos: now.photos.filter(x => !ids.includes(x.id)), hero: off(now.hero),
    items: now.items.map(x => (off(x.m) === x.m && off(x.p1) === x.p1 ? x : { ...x, m: off(x.m), p1: off(x.p1) })),
    ...(now.secs?.some(e => e.m && ids.includes(e.m)) ? { secs: now.secs.map(e => (e.m && ids.includes(e.m) ? { ...e, m: null } : e)) } : {}),
  }
}

/** The long page, once both laid it out: section by section, over the one that laid itself out where nobody had yet. */
function mergeSecs(mine: ProductFields, was: ProductFields, theirs: ProductFields): Section[] | null {
  if (same(mine.secs, was.secs)) return theirs.secs
  if (same(theirs.secs, was.secs)) return mine.secs
  const both = mergeById(mine.secs ?? [], was.secs ?? arrange(was), theirs.secs ?? [])
  return both.length ? both : null
}

/** What stands on the screen (`mine`), changed over `was`, now that the product reads `theirs`. */
export function rebaseProduct(mine: ProductFields, was: ProductFields, theirs: ProductFields): ProductFields {
  const one = <K extends keyof ProductFields>(k: K): ProductFields[K] => (same(mine[k], was[k]) ? theirs[k] : mine[k])
  return {
    telling: one('telling'), name: one('name'), kind: one('kind'), on: one('on'), series: one('series'), hero: one('hero'), homesOn: one('homesOn'), price: one('price'), live: one('live'), said: one('said'),
    again: one('again'), leave: one('leave'),
    secs: mergeSecs(mine, was, theirs), off: mergeMarks(mine.off, was.off, theirs.off),
    photos: mergeById(mine.photos, was.photos, theirs.photos), homes: mergeById(mine.homes, was.homes, theirs.homes),
    items: mergeById(mine.items, was.items, theirs.items), rows: mergeById(mine.rows, was.rows, theirs.rows),
  }
}

/** Where two wrote on the same words: said, with the way back to theirs. */
export function productClashes(mine: ProductFields, was: ProductFields, theirs: ProductFields): Clash<ProductFields>[] {
  const out: Clash<ProductFields>[] = []
  const both = (a: unknown, b: unknown, c: unknown) => !same(a, b) && !same(c, b) && !same(a, c)
  if (both(mine.name, was.name, theirs.name)) out.push({ field: 'name', words: cut(theirs.name), take: () => ({ name: theirs.name }) })
  if (both(mine.price, was.price, theirs.price)) out.push({ field: 'price', words: figure(theirs.price), take: () => ({ price: theirs.price }) })
  const lines = <T extends { id: string }>(l: 'items' | 'rows' | 'homes' | 'secs', keys: readonly (readonly [keyof T & string, string])[], of: (x: T) => string) => {
    const list = (d: ProductFields) => (d[l] ?? []) as unknown as T[]
    for (const x of list(theirs)) {
      const own = list(mine).find(y => y.id === x.id)
      const old = list(was).find(y => y.id === x.id)
      if (!own || !old) continue
      for (const [k, name] of keys) {
        if (!both(own[k], old[k], x[k])) continue
        out.push({ field: `${name}${of(x)}`, words: cut(String(x[k] ?? '')), take: now => (now[l] ? { [l]: list(now).map(y => (y.id === x.id ? { ...y, [k]: x[k] } : y)) } : {}) })
      }
    }
  }
  lines<StoryItem>('items', [['name', 'name'], ['h', 'heading'], ['t', 'short text'], ['f', 'read more']], x => (x.name.trim() ? ` of ${x.name.trim()}` : ''))
  lines<SpecRow>('rows', [['v', '']], x => x.name.trim().toLowerCase() || 'spec')
  lines<Section>('secs', [['h', 'heading'], ['t', 'text']], () => ' of a section')
  lines<Home>('homes', [['area', 'area'], ['lay', 'layout'], ['say', 'words']], () => ' of a home')
  return out
}

// ── A series ────────────────────────────────────────────────────────────────

type SeriesWords = Pick<Series, 'name' | 'text' | 'tone' | 'feat'>
/** `price`: as it stands; taken out, it is the POS's again, where the POS has the series. */
export type SeriesFields = SeriesWords & Pick<Series, 'price'>
export const seriesFields = (s: Series): SeriesFields => ({ name: s.name, text: s.text, tone: s.tone, feat: s.feat, price: s.price })
export type SeriesPatch = Partial<SeriesWords> & { price?: string }
export const NEW_SERIES = 'New series'
const EMPTY: SeriesFields = { name: '', text: '', tone: '', feat: '', price: null }
const SAYS: readonly (readonly [keyof SeriesWords, string])[] = [['name', 'name'], ['text', 'description'], ['tone', 'tone'], ['feat', 'features']]

/** One begun in this window, that nobody wrote on yet: it is nowhere else, and gone once it is left. */
export const newSeries = (id: string, shade: number): Series => ({ id, no: null, ...EMPTY, name: NEW_SERIES, own: false, asks: null, from: false, shade, rev: 0, by: '', at: '' })
export const untouched = (s: Pick<Series, 'rev'>, now: SeriesFields) => s.rev === 0 && same(now, { ...EMPTY, name: NEW_SERIES })
/** Only what changed; of a new one, all there is of it. Without a name it has nothing to be kept under. */
export function seriesPatch(s: Series, now: SeriesFields): SeriesPatch {
  if (untouched(s, now)) return {}
  const was = s.rev === 0 ? EMPTY : seriesFields(s)
  return {
    ...Object.fromEntries(SAYS.map(([k]) => k).filter(k => now[k] !== was[k] && (k !== 'name' || now.name.trim())).map(k => [k, now[k]])),
    ...(now.price === was.price ? {} : { price: now.price === null ? '' : String(now.price) }),
  }
}
const PARTS: readonly (keyof SeriesFields)[] = [...SAYS.map(([k]) => k), 'price']
export const rebaseSeries = (mine: SeriesFields, was: SeriesFields, theirs: SeriesFields) =>
  Object.fromEntries(PARTS.map(k => [k, mine[k] === was[k] ? theirs[k] : mine[k]])) as unknown as SeriesFields
export function seriesClashes(mine: SeriesFields, was: SeriesFields, theirs: SeriesFields): Clash<SeriesFields>[] {
  const both = (k: keyof SeriesFields) => mine[k] !== was[k] && theirs[k] !== was[k] && mine[k] !== theirs[k]
  return [
    ...SAYS.filter(([k]) => both(k)).map(([k, field]) => ({ field, words: cut(k === 'name' ? shortSeries(theirs[k]) : theirs[k]), take: () => ({ [k]: theirs[k] }) })),
    ...(both('price') ? [{ field: 'price', words: figure(theirs.price), take: () => ({ price: theirs.price }) }] : []),
  ]
}
