// Marketing › Product › From deliveries (2027-01-01, migs 20270101200000 and 20270101210000): the photos drivers take where a sofa of 2990's is delivered, as Marketing looks at
// them — by product and delivery —, what is known of the home each shows, and what becomes of one that is pressed on. What the database does with a press stands here too, so
// that it is on the screen at once. Pure.

import { rowsOf } from './board'
import { calledName } from './called'
import { homeFacts, homeFromRow, type Home, type HomeFacts, type HomeShape } from './stories'

type Row = Record<string, unknown>
const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export type DeliveryTab = 'new' | 'use' | 'no'
export const DELIVERY_TABS: readonly { v: DeliveryTab; name: string }[] = [{ v: 'new', name: 'New' }, { v: 'use', name: 'In use' }, { v: 'no', name: 'Not used' }]
export type Counts = Record<DeliveryTab, number>

/** A sofa of a delivery. `key`: which product it is (the ERP's model, `ProductRow.key`), '' where the ERP says none. */
export interface DeliveredSofa { key: string; code: string; layout: string; parts: string[]; seatSize: string; fabricCode: string; colour: string; leg: string }
/** `edit`: the file it was changed to by hand, which stands for it from then on. `off`: the ERP took it back. `passed`: the products of its delivery it was not used for, while another of them was still to be asked. `gone`:
 * deleted here just now. */
export interface DeliveryPhoto { id: string; n: number; path: string | null; edit: string | null; stands: 'use' | 'no' | null; key: string | null; by: string; at: string; off: boolean; passed: string[]; gone?: true }
export interface Delivery { id: string; no: string; on: string; town: string; home: string; sofas: DeliveredSofa[]; photos: DeliveryPhoto[] }
/** As `mkt_delivery_book` answers. */
export interface DeliveryBook { n: Counts; ids: string[]; more: boolean; deliveries: Delivery[]; homes: Record<string, Home> }

const counts = (v: unknown): Counts => { const n = isObj(v) ? v : {}; return { new: num(n.new), use: num(n.use), no: num(n.no) } }
const photoOf = (p: Row): DeliveryPhoto => ({
  id: str(p.id), n: num(p.n), path: str(p.path) || null, edit: str(p.edit) || null, stands: p.stands === 'use' || p.stands === 'no' ? p.stands : null, key: str(p.key) || null, by: calledName(str(p.by)), at: str(p.at), off: p.off === true, passed: strings(p.passed),
})
const sofaOf = (s: Row): DeliveredSofa => ({
  key: str(s.modelId), code: str(s.modelCode), layout: str(s.layout), parts: strings(s.parts), seatSize: str(s.seatSize), fabricCode: str(s.fabricCode), colour: str(s.colour), leg: str(s.leg),
})
export function bookFromRow(v: unknown): DeliveryBook | null {
  if (!isObj(v)) return null
  return {
    n: counts(v.n), ids: strings(v.photos), more: v.more === true,
    deliveries: rowsOf(v.deliveries).map(d => ({ id: str(d.id), no: str(d.no), on: str(d.on), town: str(d.town), home: str(d.home), sofas: rowsOf(d.sofas).map(sofaOf), photos: rowsOf(d.photos).map(photoOf) })),
    homes: Object.fromEntries(Object.entries(isObj(v.homes) ? v.homes : {}).flatMap(([id, h]) => (isObj(h) ? [[id, homeFromRow(h)]] : []))),
  }
}

// ── What a sofa is ──────────────────────────────────────────────────────────

/** Out of its parts, as SKU Master names them — 1NA, 2A(LHF), L(RHF), CNR, 2.5S — or as somebody writes them: "3-seater". A corner is one whatever stands beside it, a long
 * seat makes an L; else how many sit on it. What is none of the four is not guessed at. */
export function shapeOf(parts: readonly string[]): HomeShape | undefined {
  const all = parts.map(p => p.trim().toUpperCase())
  if (all.some(p => /^(CNR|CORNER)\b/.test(p))) return 'Corner'
  if (all.some(p => /^L\b/.test(p))) return 'L-shape'
  const seats = all.reduce((n, p) => n + Number(/^(\d(?:\.5)?)[\s-]*(?:S|A|B|NA|SEATER)\b/.exec(p)?.[1] ?? 0), 0)
  return seats === 2 ? '2-seater' : seats === 3 ? '3-seater' : undefined
}
/** What is known of a home from its delivery. */
export const factsOfSofa = (d: Pick<Delivery, 'on' | 'town' | 'home'>, s: DeliveredSofa | undefined): HomeFacts =>
  homeFacts({ ...(s ? { layout: s.layout, shape: shapeOf(s.parts), seatSize: s.seatSize, fabricCode: s.fabricCode, colour: s.colour, leg: s.leg, parts: s.parts } : {}), homeType: d.home, town: d.town, deliveredMonth: d.on.slice(0, 7) }) ?? {}
/** What may be put right, in the order it is read. */
export type FactField = 'layout' | 'seatSize' | 'colour' | 'fabricCode' | 'leg' | 'homeType' | 'town'
/** One of them written over. Another layout is another shape, and its parts are the ERP's no more. */
export function withFact(f: HomeFacts, k: FactField, v: string): HomeFacts {
  const next: HomeFacts = { ...f, [k]: v }
  if (k === 'layout') { next.shape = shapeOf(v.split(/[+,/]/)); delete next.parts }
  return homeFacts(next) ?? {}
}
/** A home with these: its area and its layout are what they say, as the database has it. */
export const homeWith = <H extends Pick<Home, 'area' | 'lay' | 'facts'>>(h: H, facts: HomeFacts): H => ({ ...h, facts, area: facts.town ?? '', lay: facts.layout ?? '' })

// ── What is on the page ─────────────────────────────────────────────────────

/** All that was read so far, of every tab. `read`: which tabs, and whether there is more of each. */
export interface Desk { n: Counts; deliveries: readonly Delivery[]; homes: Readonly<Record<string, Home>>; read: Partial<Record<DeliveryTab, { more: boolean }>> }
export const NO_DESK: Desk = { n: { new: 0, use: 0, no: 0 }, deliveries: [], homes: {}, read: {} }

/** With what was read of a tab: of a photo that is there twice, as it was read last. Read from its beginning — not `more` of it —, what stood in that tab and is not there any
 * more, somebody else pressed on. */
export function withBook(d: Desk, tab: DeliveryTab, b: DeliveryBook, more = false): Desk {
  const there = new Set(b.ids)
  const now = new Map(d.deliveries.map(x => [x.id, more ? x : { ...x, photos: x.photos.filter(p => tabOf(p) !== tab || there.has(p.id)) }]))
  for (const x of b.deliveries) {
    const was = now.get(x.id)
    now.set(x.id, { ...x, photos: [...(was?.photos.filter(p => !x.photos.some(y => y.id === p.id)) ?? []), ...x.photos].sort((a, c) => a.n - c.n || a.id.localeCompare(c.id)) })
  }
  return { n: b.n, deliveries: [...now.values()], homes: { ...d.homes, ...b.homes }, read: { ...d.read, [tab]: { more: b.more } } }
}

/** Where a photo is; null: nowhere — not here yet, deleted, or taken back by the ERP and in nobody's use. */
export const tabOf = (p: DeliveryPhoto): DeliveryTab | null => (p.stands === 'use' ? 'use' : p.gone || p.off || !p.path ? null : p.stands === 'no' ? 'no' : 'new')
/** The products of a delivery, '' for one the ERP does not name — and for a delivery it says nothing of. */
export const keysOf = (d: Delivery): string[] => (d.sofas.length ? [...new Set(d.sofas.map(s => s.key))] : [''])

/** A product in a delivery, with its photos of the tab one is on. */
export interface DeliveryRow { id: string; d: Delivery; key: string; sofas: DeliveredSofa[]; photos: DeliveryPhoto[] }
/** New: the newest delivery first, its photos under every model it brought that they were not turned down for. In use, not used: what was pressed last first, under the
 * product it was pressed for. `only`: one product's. */
export function rowsOn(desk: Pick<Desk, 'deliveries'>, tab: DeliveryTab, only?: string): DeliveryRow[] {
  const rows = desk.deliveries.flatMap(d => {
    const here = d.photos.filter(p => tabOf(p) === tab)
    const keys = tab === 'new' ? keysOf(d) : [...new Set(here.map(p => p.key ?? ''))]
    return keys.filter(k => only === undefined || k === only).map((key): DeliveryRow => ({
      id: `${d.id}|${key}`, d, key, sofas: d.sofas.filter(s => s.key === key), photos: here.filter(p => (tab === 'new' ? !p.passed.includes(key) : (p.key ?? '') === key)),
    })).filter(r => r.photos.length)
  })
  const last = (r: DeliveryRow) => r.photos.reduce((at, p) => (p.at > at ? p.at : at), '')
  return rows.sort((a, b) => (tab === 'new' ? b.d.on.localeCompare(a.d.on) : last(b).localeCompare(last(a))) || a.id.localeCompare(b.id))
}
/** Its sofas, the same one twice as one: more than one, and somebody has to say which of them a photo shows. */
export const unlike = (r: Pick<DeliveryRow, 'd' | 'sofas'>): DeliveredSofa[] => r.sofas.filter((x, i, all) => all.findIndex(y => JSON.stringify(factsOfSofa(r.d, y)) === JSON.stringify(factsOfSofa(r.d, x))) === i)
/** The photo to go on to from one that has just gone: the next of its row, else the one before it, else the first of the next row — or of the first. `rows`: as they stood
 * with it still there. */
export function nextAfter(rows: readonly DeliveryRow[], at: { row: string; photo: string }): { row: string; photo: string } | null {
  const i = rows.findIndex(r => r.id === at.row)
  const gone = (r: DeliveryRow) => r.photos.filter(p => p.id !== at.photo)
  const row = rows[i]
  const k = row?.photos.findIndex(p => p.id === at.photo) ?? -1
  const here = row && (row.photos[k + 1] ?? row.photos[k - 1])
  if (here) return { row: row.id, photo: here.id }
  const next = [...rows.slice(i + 1), ...rows.slice(0, Math.max(0, i))].find(r => gone(r).length)
  return next ? { row: next.id, photo: gone(next)[0].id } : null
}

// ── A press ─────────────────────────────────────────────────────────────────

/** `use`: for the product `key`. `no`: not for the product its row is of — or, of one in use, taken down: it is new again. `new`: either of them taken back. `gone`: deleted, of one
 * that is not in use; `back`: that taken back. */
export type Press = 'use' | 'no' | 'new' | 'gone' | 'back'
/** What a photo is once it is pressed on, as `mkt_delivery_press` has it. `row`: the product its row is of. */
export function pressed(p: DeliveryPhoto, d: Delivery, what: Press, row: string, by: { key?: string; name: string; at: string }): DeliveryPhoto {
  const mine = { by: by.name, at: by.at }
  if (what === 'use') return { ...p, ...mine, stands: 'use', key: by.key ?? null }
  if (what === 'gone') return { ...p, gone: true }
  if (what === 'back') { const { gone: _, ...was } = p; return was }
  const fresh = { ...p, stands: null, key: null, by: '', at: '' }
  const all = (passed: readonly string[]) => keysOf(d).every(k => passed.includes(k))
  if (what === 'new') return { ...fresh, passed: p.passed.filter(k => k !== row) }
  if (p.stands === 'use') {
    // Taken down: new under the product it was in use for too — turned down for every one of its delivery before, under all of them.
    const passed = p.passed.filter(k => k !== p.key)
    return { ...fresh, passed: all(passed) ? [] : passed }
  }
  const passed = [...p.passed.filter(k => k !== row), row]
  // Another model of the same delivery is still to be asked: it is new under that one.
  return all(passed) ? { ...p, ...mine, passed, stands: 'no', key: row || null } : { ...p, passed }
}
/** The desk with one of its photos changed. */
export const withPhoto = (desk: Desk, id: string, to: (p: DeliveryPhoto, d: Delivery) => DeliveryPhoto): Desk => ({
  ...desk, deliveries: desk.deliveries.map(d => (d.photos.some(p => p.id === id) ? { ...d, photos: d.photos.map(p => (p.id === id ? to(p, d) : p)) } : d)),
})
/** How many there are of each, once one went from there to here. */
export const moved = (n: Counts, from: DeliveryTab | null, to: DeliveryTab | null): Counts =>
  (from === to ? n : { ...n, ...(from ? { [from]: Math.max(0, n[from] - 1) } : {}), ...(to ? { [to]: n[to] + 1 } : {}) })
