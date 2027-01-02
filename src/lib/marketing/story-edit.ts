// A product and a series as they are changed on Marketing's page (Marketing View v2, 2026-12-27 — note 15): what stands on the
// screen, what of it is sent — only the parts that changed, each whole —, and what stands there once somebody else changed it
// meanwhile: a field left alone is theirs, one changed here is ours, and a story goes item by item, field by field. Words are
// kept as they are typed, spaces and all. Pure.

import { fabricWords, NOTHING, sameSaid, type FabricBook } from './fabrics'
import { homeWith } from './deliveries'
import {
  arrange, faceOf, homeFacts, kindName, shortSeries, storyOf, toldOf, type Home, type HomeFacts, type ProductDoc, type Section, type Series, type Shot, type Shown, type SpecRow, type StoryItem,
} from './stories'

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** Something both changed: what the other put there, and the way to take that instead of one's own. */
export interface Clash<F> { field: string; words: string; take: (now: F) => Partial<F> }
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

const FIELDS = ['telling', 'name', 'kind', 'on', 'series', 'photos', 'homes', 'hero', 'items', 'secs', 'rows', 'off', 'homesOn', 'live', 'posPhoto'] as const
/** What can be changed of it, as it stands on the screen. `said`: the series it was last published in and whether it had a story then, as
 * whoever pressed read them — whosever pick that is: *Publish* answers with the POS's where nobody picked one here. */
export type ProductFields = Pick<ProductDoc, (typeof FIELDS)[number]> & { said: Shown | null }
const saidOf = (d: ProductDoc): Shown | null => (d.shown ? { ...d.shown, by: 'here' } : null)
export const productFields = (d: ProductDoc) => ({ ...Object.fromEntries(FIELDS.map(k => [k, d[k]])), said: saidOf(d) }) as ProductFields
/** The product with what stands on the screen: what every view of it is drawn from. */
export function standing(d: ProductDoc, { said, ...now }: ProductFields): ProductDoc {
  const p = { ...d, ...now, shown: said && !same(said, saidOf(d)) ? said : d.shown }
  return { ...p, told: toldOf(p), story: storyOf(p), face: faceOf(p) }
}
/** What of it a tablet shows: while one of these is not kept yet, the POS has what stood there before. Of one that is not published, its homes alone. */
const ON_TABLETS: readonly (keyof ProductPatch)[] = ['telling', 'photos', 'homes', 'hero', 'items', 'secs', 'rows', 'homesOn', 'live']
const HOMES_ALONE: typeof ON_TABLETS = ['homes', 'homesOn', 'live']
export const moves = (p: ProductPatch, live: boolean) => (live ? ON_TABLETS : HOMES_ALONE).some(k => p[k] !== undefined)

type Sent = Pick<Shot, 'id' | 'path' | 'preview' | 'name' | 'lib'>
/** What is sent of it (`mkt_product_save`'s patch, where `live` is `pub`, with the series it was pressed at): the names are the fields' own. */
export interface ProductPatch {
  /** Which story stands: '' the POS's, or one written here, by its id. */
  telling?: string
  name?: string
  kind?: string
  on?: boolean
  series?: string | null
  photos?: Sent[]
  homes?: (Sent & Pick<Home, 'area' | 'lay' | 'say' | 'ok' | 'facts'> & { pin: boolean })[]
  hero?: string | null
  items?: StoryItem[]
  secs?: Section[] | null
  rows?: SpecRow[]
  off?: string[]
  homesOn?: boolean
  /** Back to a draft; or published — in the series that was read, by its id, '' for none: never the one without the other. */
  live?: boolean | string
  /** The photo its POS's catalogue shows; null: none. */
  posPhoto?: Sent | null
}
export const fileOf = (f: Shot): Sent => ({ id: f.id, ...(f.lib ? { lib: f.lib } : f.path ? { path: f.path, ...(f.preview ? { preview: f.preview } : {}), ...(f.name ? { name: f.name } : {}) } : {}) })

/** Only what changed. A name left empty is not sent: a product has one. */
export function productPatch(was: ProductFields, now: ProductFields): ProductPatch {
  const p: ProductPatch = {}
  if (now.telling !== was.telling) p.telling = now.telling
  if (now.name.trim() && now.name !== was.name) p.name = now.name
  if (now.kind !== was.kind) p.kind = now.kind
  if (now.on !== was.on) p.on = now.on
  if (now.series !== was.series) p.series = now.series
  if (!same(now.photos.map(fileOf), was.photos.map(fileOf))) p.photos = now.photos.map(fileOf)
  const home = (h: Home) => ({ ...fileOf(h), area: h.area, lay: h.lay, say: h.say, ok: h.ok, pin: h.ok && h.pin === true, ...(h.facts ? { facts: h.facts } : {}) })
  if (!same(now.homes.map(home), was.homes.map(home))) p.homes = now.homes.map(home)
  if (now.hero !== was.hero) p.hero = now.hero
  if (!same(now.items, was.items)) p.items = now.items
  if (!same(now.secs, was.secs)) p.secs = now.secs
  if (!same(now.rows, was.rows)) p.rows = now.rows
  if (!same(now.off, was.off)) p.off = now.off
  if (now.homesOn !== was.homesOn) p.homesOn = now.homesOn
  if (now.live !== was.live || (now.live && !same(now.said, was.said))) p.live = now.live && now.said ? now.said.series ?? '' : now.live
  const [front, old] = [now, was].map(x => x.posPhoto && fileOf(x.posPhoto))
  if (!same(front, old)) p.posPhoto = front
  return p
}

/** A home as it stood before, put back over what stands there since: taken down meanwhile, or taken off, only a press on *Use* has it in use again
 * (mkt_product_stories.withdrawn has it so too). */
const withoutLostYes = (back: readonly Home[], since: readonly Home[]): Home[] => back.map(h => (h.ok && !since.find(x => x.id === h.id)?.ok ? { ...h, ok: false } : h))

/** What *Undo changes* puts back: its words and pictures as they were, never where it stands (its series, published or not, its
 * name). `pos`: the POS tells a story of it. Where it was the POS's until then, that one stands again; where the POS has none, what
 * was written here is taken out of it. */
export function undone(now: ProductFields, before: ProductFields, pos: boolean): Partial<ProductFields> {
  const put = (keys: readonly (keyof ProductFields)[]) => Object.fromEntries(keys.filter(k => !same(now[k], before[k])).map(k => [k, before[k]]))
  const facts = ['rows', 'off', 'posPhoto'] as const
  if (pos && !before.telling && now.telling) return { ...put(facts), telling: '' }
  const homes = withoutLostYes(before.homes, now.homes)
  return { ...put([...facts, 'items', 'secs', 'photos', 'hero', 'homesOn']), ...(same(homes, now.homes) ? {} : { homes }), ...(before.telling && before.telling !== now.telling ? { telling: before.telling } : {}) }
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

const FACTS: readonly (readonly [keyof HomeFacts, string])[] = [['layout', 'layout'], ['seatSize', 'seat size'], ['colour', 'colour'], ['fabricCode', 'fabric code'], ['leg', 'legs'], ['homeType', 'kind of home'], ['town', 'town']]
/** Two wrote on what is known of one home: name by name, as on everything else. */
function bothFacts(h: Home, own?: Home, old?: Home, now?: Home): Home {
  if (!own || !old || !now || same(own.facts, old.facts) || same(now.facts, old.facts)) return h
  const [m, w, n] = [own.facts ?? {}, old.facts ?? {}, now.facts ?? {}]
  return homeWith(h, homeFacts(Object.fromEntries((Object.keys({ ...n, ...m, ...w }) as (keyof HomeFacts)[]).map(k => [k, same(m[k], w[k]) ? n[k] : m[k]]))) ?? {})
}
/** What stands on the screen (`mine`), changed over `was`, now that the product reads `theirs`. */
export function rebaseProduct(mine: ProductFields, was: ProductFields, theirs: ProductFields): ProductFields {
  const one = <K extends keyof ProductFields>(k: K): ProductFields[K] => (same(mine[k], was[k]) ? theirs[k] : mine[k])
  return {
    telling: one('telling'), name: one('name'), kind: one('kind'), on: one('on'), series: one('series'), hero: one('hero'), homesOn: one('homesOn'), live: one('live'), said: one('said'), posPhoto: one('posPhoto'),
    secs: mergeSecs(mine, was, theirs), off: mergeMarks(mine.off, was.off, theirs.off),
    photos: mergeById(mine.photos, was.photos, theirs.photos),
    // Written on here while they took it down: what was written stays, its *Use* does not.
    homes: mergeById(mine.homes, was.homes, theirs.homes).map(h => {
      const [own, old, now] = [mine, was, theirs].map(d => d.homes.find(x => x.id === h.id))
      return h.ok && old && !now ? { ...h, ok: false } : bothFacts(h, own, old, now)
    }),
    items: mergeById(mine.items, was.items, theirs.items), rows: mergeById(mine.rows, was.rows, theirs.rows),
  }
}

/** Where two wrote on the same words: said, with the way back to theirs. */
export function productClashes(mine: ProductFields, was: ProductFields, theirs: ProductFields): Clash<ProductFields>[] {
  const out: Clash<ProductFields>[] = []
  const both = (a: unknown, b: unknown, c: unknown) => !same(a, b) && !same(c, b) && !same(a, c)
  if (both(mine.name, was.name, theirs.name)) out.push({ field: 'name', words: cut(theirs.name), take: () => ({ name: theirs.name }) })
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
  lines<Home>('homes', [['say', 'words']], () => ' of a home')
  for (const x of theirs.homes) {
    const [own, old] = [mine, was].map(d => d.homes.find(h => h.id === x.id))
    if (!own || !old) continue
    for (const [k, name] of FACTS) {
      if (!both(own.facts?.[k], old.facts?.[k], x.facts?.[k])) continue
      out.push({ field: `${name} of a home`, words: cut(String(x.facts?.[k] ?? '')), take: now => ({ homes: now.homes.map(h => (h.id === x.id ? homeWith(h, homeFacts({ ...h.facts, [k]: x.facts?.[k] }) ?? {}) : h)) }) })
    }
  }
  return out
}

// ── A series ────────────────────────────────────────────────────────────────

export type SeriesFields = Pick<Series, 'name' | 'text' | 'tone' | 'feat'>
export const seriesFields = (s: Series): SeriesFields => ({ name: s.name, text: s.text, tone: s.tone, feat: s.feat })
export type SeriesPatch = Partial<SeriesFields>
export const NEW_SERIES = 'New series'
const EMPTY: SeriesFields = { name: '', text: '', tone: '', feat: '' }
const SAYS: readonly (readonly [keyof SeriesFields, string])[] = [['name', 'name'], ['text', 'description'], ['tone', 'tone'], ['feat', 'features']]

/** One begun in this window, that nobody wrote on yet: it is nowhere else, and gone once it is left. */
export const newSeries = (id: string, shade: number): Series => ({ id, no: null, ...EMPTY, name: NEW_SERIES, price: null, from: false, shade, rev: 0, by: '', at: '' })
export const untouched = (s: Pick<Series, 'rev'>, now: SeriesFields) => s.rev === 0 && same(now, { ...EMPTY, name: NEW_SERIES })
/** Only what changed; of a new one, all there is of it. Without a name it has nothing to be kept under. */
export function seriesPatch(s: Series, now: SeriesFields): SeriesPatch {
  if (untouched(s, now)) return {}
  const was = s.rev === 0 ? EMPTY : seriesFields(s)
  return Object.fromEntries(SAYS.map(([k]) => k).filter(k => now[k] !== was[k] && (k !== 'name' || now.name.trim())).map(k => [k, now[k]]))
}
export const rebaseSeries = (mine: SeriesFields, was: SeriesFields, theirs: SeriesFields) =>
  Object.fromEntries(SAYS.map(([k]) => [k, mine[k] === was[k] ? theirs[k] : mine[k]])) as unknown as SeriesFields
export const seriesClashes = (mine: SeriesFields, was: SeriesFields, theirs: SeriesFields): Clash<SeriesFields>[] =>
  SAYS.filter(([k]) => mine[k] !== was[k] && theirs[k] !== was[k] && mine[k] !== theirs[k])
    .map(([k, field]) => ({ field, words: cut(k === 'name' ? shortSeries(theirs[k]) : theirs[k]), take: () => ({ [k]: theirs[k] }) }))

// ── What a fabric can do ─────────────────────────────────────────────────────

const seriesIn = (...all: FabricBook[]) => [...new Set(all.flatMap(x => Object.keys(x)))]
const said = (x: FabricBook, k: string) => x[k] ?? NOTHING
/** Only the series that changed. */
export const fabricPatch = (was: FabricBook, now: FabricBook): FabricBook => Object.fromEntries(seriesIn(was, now).filter(k => !sameSaid(said(now, k), said(was, k))).map(k => [k, said(now, k)]))
export const rebaseFabrics = (mine: FabricBook, was: FabricBook, theirs: FabricBook): FabricBook =>
  Object.fromEntries(seriesIn(mine, was, theirs).map(k => [k, sameSaid(said(mine, k), said(was, k)) ? said(theirs, k) : said(mine, k)]))
export const fabricClashes = (mine: FabricBook, was: FabricBook, theirs: FabricBook): Clash<FabricBook>[] =>
  seriesIn(mine, theirs).filter(k => !sameSaid(said(mine, k), said(was, k)) && !sameSaid(said(theirs, k), said(was, k)) && !sameSaid(said(mine, k), said(theirs, k)))
    .map(k => ({ field: `${k} fabric`, words: cut(fabricWords(said(theirs, k))), take: () => ({ [k]: said(theirs, k) }) }))

// ── What each kind is covered for ───────────────────────────────────────────

/** By kind; one that is not there says nothing. */
export type WarrantyFields = Record<string, string>
const kindsIn = (...all: WarrantyFields[]) => [...new Set(all.flatMap(x => Object.keys(x)))]
const at = (x: WarrantyFields, kind: string) => x[kind] ?? ''
/** Only the kinds that changed. */
export const warrantyPatch = (was: WarrantyFields, now: WarrantyFields): WarrantyFields =>
  Object.fromEntries(kindsIn(was, now).filter(k => at(now, k) !== at(was, k)).map(k => [k, at(now, k)]))
export const rebaseWarranty = (mine: WarrantyFields, was: WarrantyFields, theirs: WarrantyFields): WarrantyFields =>
  Object.fromEntries(kindsIn(mine, was, theirs).map(k => [k, at(mine, k) === at(was, k) ? at(theirs, k) : at(mine, k)]))
export const warrantyClashes = (mine: WarrantyFields, was: WarrantyFields, theirs: WarrantyFields): Clash<WarrantyFields>[] =>
  kindsIn(mine, theirs).filter(k => at(mine, k) !== at(was, k) && at(theirs, k) !== at(was, k) && at(mine, k) !== at(theirs, k))
    .map(k => ({ field: `${kindName(k).toLowerCase()} warranty`, words: cut(at(theirs, k)), take: () => ({ [k]: at(theirs, k) }) }))
