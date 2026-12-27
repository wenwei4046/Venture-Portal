// Performance › Products (Marketing View v2, note 13): what sells, what it is made of, who buys it, what it brings in — any
// days, any place, counted in the browser from orders that say what was bought and never by whom (goods-of.ts makes them).
// Pure.

import type { FeeKind } from '@/lib/report/erp-sales'
import { addDays } from './board'
import { daysLong, monthEnd, sayDay, type Days } from './range'

export type Kind = 'Sofa' | 'Mattress' | 'Bed frame' | 'Dining' | 'Accessory' | 'Other'
export const KINDS: readonly Kind[] = ['Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory', 'Other']

export interface GoodsProduct {
  kind: Kind
  name: string
  photo?: string
  /** What it is called in the address of its own page (Marketing › Product); none where that page has no such product. */
  page?: string
}
/** One product in one order: which, how many, for how much; a sofa's modules, fabrics and seats, a mattress' sizes. */
export interface GoodsItem {
  p: number
  u: number
  rm: number
  lay?: string
  size?: string
  sizes?: [size: string, n: number][]
  fabs?: string[]
  seats?: string[]
}
export interface GoodsOrder {
  d: string
  /** Where: its place in `places`. */
  at: number
  rm: number
  /** The buyer's state. */
  st?: string
  /** Who sold it, where the reader may know. */
  by?: string
  /** Where the buyer came from. */
  src?: string
  items: GoodsItem[]
  /** Modules: how many pieces, how many of them left-hand. */
  mods?: [module: string, n: number, left: number][]
  ups?: string[]
  fees?: [FeeKind, number][]
}
export interface Goods {
  /** The brand's own orders (2990: each product has its price); false: a visit log, which names what was bought alone. */
  own: boolean
  /** The first day there is anything of. */
  first: string | null
  products: GoodsProduct[]
  /** A showroom, or else a fair. */
  places: { name: string; room: boolean }[]
  orders: GoodsOrder[]
  staff: boolean
  /** Orders the ERP sent before the portal kept them. */
  missing: number
}

/** 'all', 'fairs', or a showroom: its place in `places`. */
export type Place = 'all' | 'fairs' | number
export const isAt = (g: Goods, o: GoodsOrder, place: Place): boolean => place === 'all' || (place === 'fairs' ? !g.places[o.at]?.room : o.at === place)
export const ordersIn = (g: Goods, { from, to }: Days, place: Place = 'all'): GoodsOrder[] => g.orders.filter(o => o.d >= from && o.d <= to && isAt(g, o, place))
export const salesOf = (list: readonly GoodsOrder[]): number => list.reduce((t, o) => t + o.rm, 0)

/** A fabric is its code, whatever name some orders write behind it. */
const codeOf = (f: string) => f.split(' ')[0]

/** A name, how many, for how much. */
export type Tally = [name: string, n: number, rm: number]
class Count {
  private at = new Map<string, Tally>()
  /** `key`: what it is known by, where its name is written in more ways than one; the first of them stays. */
  add(name: string, n = 1, rm = 0, key = name) {
    const had = this.at.get(key) ?? [name, 0, 0]
    this.at.set(key, [had[0], had[1] + n, had[2] + rm])
  }
  /** The most first; two alike go by money, then by name. */
  top(most = Infinity): Tally[] {
    return [...this.at.values()].sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0].localeCompare(b[0])).slice(0, most)
  }
  byMoney(most = Infinity): Tally[] {
    return this.top().sort((a, b) => b[2] - a[2]).slice(0, most)
  }
}

export interface ProductLine extends GoodsProduct {
  /** Its place in `products`. */
  i: number
  units: number
  orders: number
  rm: number
  /** How many went in the days before; null without them. */
  was: number | null
  /** How many a month, as `monthsOf` lists them. */
  months: number[]
}

/** The months from the first order to today, "2026-06" … */
export function monthsOf(g: Goods, today: string): string[] {
  const out: string[] = []
  for (let m = (g.first ?? today).slice(0, 7); m <= today.slice(0, 7); m = nextMonth(m)) out.push(m)
  return out
}
const nextMonth = (m: string) => addDays(monthEnd(`${m}-01`), 1).slice(0, 7)

/** Each product of these days, the most sold first. `was`: the days before, when there are any. */
export function productLines(g: Goods, days: Days, was: Days | null, place: Place, today: string): ProductLine[] {
  const months = monthsOf(g, today)
  const old = new Map<number, number>()
  if (was) for (const o of ordersIn(g, was, place)) for (const x of o.items) old.set(x.p, (old.get(x.p) ?? 0) + x.u)
  const at = new Map<number, ProductLine>()
  for (const o of ordersIn(g, days, place)) {
    for (const x of o.items) {
      const line = at.get(x.p) ?? { ...g.products[x.p], i: x.p, units: 0, orders: 0, rm: 0, was: was ? old.get(x.p) ?? 0 : null, months: months.map(() => 0) }
      line.units += x.u
      line.orders += 1
      line.rm += x.rm
      at.set(x.p, line)
    }
  }
  for (const o of g.orders) {
    if (!isAt(g, o, place)) continue
    for (const x of o.items) {
      const line = at.get(x.p)
      if (line) line.months[months.indexOf(o.d.slice(0, 7))] += x.u
    }
  }
  return [...at.values()].sort((a, b) => b.units - a.units || b.rm - a.rm || a.name.localeCompare(b.name))
}

/** Bars of the chosen days alone, so they add up to them: a day each to two weeks, a week to fourteen, else a month. */
export function sliceDays({ from, to }: Days): Days[] {
  const long = daysLong({ from, to })
  const out: Days[] = []
  for (let a = from; a <= to;) {
    const end = long <= 14 ? a : long <= 98 ? addDays(a, 6) : monthEnd(a)
    out.push({ from: a, to: end > to ? to : end })
    a = addDays(end, 1)
  }
  return out
}
export const sliceWord = (bar: Days, days: Days): string => (daysLong(days) > 98 ? sayDay(bar.from).replace(/^\d+ /, '') : sayDay(bar.from))

export interface Parts {
  /** Orders with a sofa in them. */
  sofas: number
  /** Modules: pieces, orders with one, pieces that are left-hand. */
  mods: [module: string, n: number, orders: number, left: number][]
  lays: Tally[]
  fabs: Tally[]
  seats: Tally[]
  sizes: Tally[]
  ups: Tally[]
  /** Carres: the mattresses by feel, by height, and how many went with a bed frame, of how many. */
  feel: Tally[]
  heights: Tally[]
  based: [with_: number, of: number]
}
/** The Carres code says it: B1201F is 12 inches and firm, L1201S soft; the two with a name of their own are 12 inches. */
const FEEL = { firm: /^(?:Forte|[A-Z]\d{4}F)$/i, soft: /^(?:Sonic|[A-Z]\d{4}S)$/i }
export const feelOf = (name: string): 'Firm' | 'Soft' | null => (FEEL.firm.test(name) ? 'Firm' : FEEL.soft.test(name) ? 'Soft' : null)
const heightOf = (name: string): string | null => (/^(?:Forte|Sonic)$/i.test(name) ? '12' : /^[A-Z](\d\d)\d\d[FS]$/i.exec(name)?.[1] ?? null)

export function partsOf(g: Goods, list: readonly GoodsOrder[]): Parts {
  const mods = new Map<string, [number, number, number]>()
  const [lays, fabs, seats, sizes, ups, feel, heights] = Array.from({ length: 7 }, () => new Count())
  let sofas = 0
  const based: [number, number] = [0, 0]
  for (const o of list) {
    const kinds = o.items.map(x => g.products[x.p].kind)
    if (kinds.includes('Sofa')) sofas++
    if (kinds.includes('Mattress')) {
      based[1]++
      if (kinds.includes('Bed frame')) based[0]++
    }
    for (const [m, q, left] of o.mods ?? []) {
      const had = mods.get(m) ?? [0, 0, 0]
      mods.set(m, [had[0] + q, had[1] + 1, had[2] + left])
    }
    for (const u of o.ups ?? []) ups.add(u)
    for (const x of o.items) {
      if (x.lay) lays.add(x.lay, 1, x.rm)
      for (const f of x.fabs ?? []) fabs.add(f, 1, 0, codeOf(f))
      for (const s of x.seats ?? []) seats.add(s)
      if (x.size) sizes.add(x.size, 1, x.rm)
      const { kind, name } = g.products[x.p]
      if (g.own || kind !== 'Mattress') continue
      const soft = feelOf(name)
      const tall = heightOf(name)
      if (soft) feel.add(soft)
      if (tall) heights.add(tall)
    }
  }
  return {
    sofas, based, mods: [...mods].map(([m, v]): Parts['mods'][number] => [m, ...v]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    lays: lays.top(8), fabs: fabs.top(8), seats: seats.top(6), sizes: sizes.top(6), ups: ups.top(8), feel: feel.top(), heights: heights.top(),
  }
}

export interface Buyers {
  states: Tally[]
  sources: Tally[]
  /** What each of the busiest states buys, from two orders on: its orders, then its products by how many. */
  groups: { name: string; orders: number; top: [product: number, n: number][] }[]
}
export function buyersOf(g: Goods, list: readonly GoodsOrder[]): Buyers {
  const states = new Count()
  const sources = new Count()
  for (const o of list) {
    if (o.st) states.add(o.st, 1, o.rm)
    if (o.src) sources.add(o.src, 1, o.rm)
  }
  // From two orders on, as one product's buyers: what a state's only order took home is what one customer did.
  const groups = states.top(4).filter(x => x[1] > 1).map(([name, orders]) => {
    const at = new Map<number, number>()
    for (const o of list) if (o.st === name) for (const x of o.items) if (g.products[x.p].kind !== 'Accessory') at.set(x.p, (at.get(x.p) ?? 0) + x.u)
    const top = [...at].sort((a, b) => b[1] - a[1] || g.products[a[0]].name.localeCompare(g.products[b[0]].name)).slice(0, 3)
    return { name, orders, top }
  }).filter(x => x.top.length)
  return { states: states.top(8), sources: sources.top(8), groups }
}

export interface Sales {
  /** Each kind: orders with it in them, for how much. */
  kinds: Tally[]
  places: Tally[]
  staff: Tally[]
  pairs: Tally[]
  fees: Tally[]
}
export function salesParts(g: Goods, list: readonly GoodsOrder[]): Sales {
  const [kinds, places, staff, pairs, fees] = Array.from({ length: 5 }, () => new Count())
  for (const o of list) {
    const seen = new Set<Kind>()
    for (const x of o.items) {
      const { kind } = g.products[x.p]
      kinds.add(kind, seen.has(kind) ? 0 : 1, x.rm)
      seen.add(kind)
    }
    places.add(g.places[o.at].name, 1, o.rm)
    if (o.by) staff.add(o.by, 1, o.rm)
    const names = o.items.map(x => g.products[x.p].name).sort()
    names.forEach((a, i) => names.slice(i + 1).forEach(b => pairs.add(`${a} + ${b}`)))
    for (const [kind, rm] of o.fees ?? []) fees.add(kind, 1, rm)
  }
  return { kinds: g.own ? kinds.byMoney() : kinds.top(), places: places.byMoney(), staff: staff.byMoney(10), pairs: pairs.top(6).filter(x => x[1] > 1), fees: fees.byMoney() }
}

export interface OneProduct {
  orders: number
  builds: Tally[]
  fabs: Tally[]
  seats: Tally[]
  sizes: Tally[]
  states: Tally[]
  /** Orders at a showroom, of all its orders. */
  rooms: number
  /** Carres: with a bed frame, and what it is often bought with. */
  based: number
  beside: Tally[]
}
/** One product over some orders. Who buys it shows from two orders on: one order is one customer. */
export function oneProduct(g: Goods, list: readonly GoodsOrder[], product: number): OneProduct {
  const [builds, fabs, seats, sizes, states, beside] = Array.from({ length: 6 }, () => new Count())
  let orders = 0, rooms = 0, based = 0
  for (const o of list) {
    const x = o.items.find(i => i.p === product)
    if (!x) continue
    orders++
    if (g.places[o.at].room) rooms++
    if (x.lay) builds.add(x.lay)
    if (x.fabs?.[0]) fabs.add(x.fabs[0], 1, 0, codeOf(x.fabs[0]))
    for (const s of x.seats ?? []) seats.add(s)
    for (const [size, n] of x.sizes ?? []) sizes.add(size, n)
    if (o.st) states.add(o.st)
    for (const i of o.items) {
      if (i.p === product) continue
      if (g.products[i.p].kind === 'Bed frame') based++
      else beside.add(g.products[i.p].name)
    }
  }
  return {
    orders, builds: builds.top(4), fabs: fabs.top(3), seats: seats.top(3), sizes: sizes.top(4), states: orders > 1 ? states.top(3) : [], rooms, based, beside: beside.top(2),
  }
}

/** The bed and mattress sizes, as people say them. */
const SIZES: Record<string, string> = { '6FT': 'King', '5FT': 'Queen', '3.5FT': 'Super single', '3FT': 'Single' }
export const sizeWord = (s: string): string => SIZES[s.toUpperCase().replace(/\s/g, '')] ?? s
/** What a module is, in words; a code this list does not know says nothing. */
const MODULES: Record<string, string> = {
  '2A': '2 seats, 1 arm', L: 'Chaise', '1A': '1 seat, 1 arm', CNR: 'Corner', '1B': '1 seat, wide arm', '2S': '2-seater, both arms', '1A(P)': '1 seat, 1 arm, power',
  '1NA': '1 seat, no arm', '3S': '3-seater, both arms', '1A(R)': '1 seat, 1 arm, recliner', HEADREST: 'Headrest', '2B': '2 seats, wide arm', '7FT': '7 ft, no arm or back',
  '1S': '1-seater, both arms', CONSOLE: 'Wood console', '2NA': '2 seats, no arm', '1NA(P)': '1 seat, no arm, power',
}
export const moduleWord = (m: string): string => MODULES[m.toUpperCase()] ?? ''
/** `28` → `28″`; a seat with a name keeps it, one left at its default says nothing. */
export const seatWord = (s: string): string => (/^\d/.test(s) ? `${s.replace(/"$/, '')}″` : s)
export const seatSaid = (s: string): boolean => !/^def/i.test(s)
/** The fabric's code and its name, as the ERP writes them together: "KN390-2 Beige". */
export const fabricWord = (f: string): { name: string; code: string } => {
  const [code, ...name] = f.split(' ')
  return name.length ? { name: name.join(' '), code } : { name: f, code: '' }
}
