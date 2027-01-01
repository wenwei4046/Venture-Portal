// Performance › Overview (Marketing View v2, note 13): the path from money to sales — what was spent, who asked, who came,
// who bought — of every outlet, a day at a time (outlets-of.ts makes the days on the server), so any days can be asked for in
// the browser. Pure.

import { covers, gapDays, listed } from './gaps'
import { daysLong, type Days } from './range'

/**
 * One outlet's day. Money is in RM, SST in: all of the ad spend, and the part of it that is for inquiries (branding left
 * out). `asked`: the inquiries from a platform ads run on. `blank`: orders of no amount. `meta`: the inquiries from Facebook and
 * Instagram; `ads`, `organic`: of the visits, those whose Source says Facebook or Instagram, and Organic.
 */
export type OutletDay = [day: string, spend: number, lead: number, inq: number, asked: number, visits: number, orders: number, sales: number, blank: number, meta: number, ads: number, organic: number]

/** Whose it is, in the marks the frame knows (frame/CoMark.tsx). */
export interface OutletBrand {
  code: string
  name: string
}
export interface Outlet {
  id: string
  name: string
  brand: OutletBrand
  /** The other brands sold there. */
  also: string[]
  days: OutletDay[]
  /** The days nobody has its inquiries of: Meta did not answer for them, and its sheet does not say. */
  unsaid: Days[]
  /** The days nobody has its ad spend of. */
  unspent: Days[]
  /** Its last days' ad figures are of this hour: Meta did not say them just now. Null: they are as new as the others. */
  late: number | null
  /** The same, each brand sold there apart; what no brand is named of too, so that they add up to it. */
  parts?: Outlet[]
}
/** One salesperson at one showroom, from its visit log: [day, visits, orders, sales]. */
export interface Seller {
  outlet: string
  name: string
  days: [day: string, visits: number, orders: number, sales: number][]
}
export interface Outlets {
  outlets: Outlet[]
  sellers: Seller[]
  /** Why 2990's orders are not here: its sales are then its visit log's. */
  noOrders: string | null
  /** When these were read: the database's rows and the newest of the ad spend, the oldest of them. */
  readAt: number | null
}

// ── Some outlets over some days ──

export interface Path {
  spend: number
  inq: number
  /** What an inquiry cost is `lead` ÷ `asked`: the spend for inquiries, and those from a platform ads run on. */
  lead: number
  asked: number
  visits: number
  /** Of the visits: an ad's, organic ones; the rest said something else. */
  ads: number
  organic: number
  /** The visit rate's two (2027-01-01, the owner): the visits from ads, held against the inquiries from them. */
  came: number
  meta: number
  orders: number
  sales: number
  /** Orders of no amount. */
  blank: number
  /** Days nobody has the inquiries of, an outlet's each. Their money and their visits are in no rate over inquiries. */
  unsaid: number
  /** …and those nobody has the ad spend of: their inquiries are in no cost of one. */
  unspent: number
}
const NOTHING: Path = { spend: 0, inq: 0, lead: 0, asked: 0, visits: 0, ads: 0, organic: 0, came: 0, meta: 0, orders: 0, sales: 0, blank: 0, unsaid: 0, unspent: 0 }

/** The days of these an outlet's inquiries, or its ad spend, are not known of. */
export const unknownIn = (gone: readonly Days[], { from, to }: Days): Days[] =>
  gone.filter(d => d.to >= from && d.from <= to).map(d => ({ from: d.from < from ? from : d.from, to: d.to > to ? to : d.to }))
export const unsaidIn = (o: Outlet, days: Days): Days[] => unknownIn(o.unsaid, days)
export const unspentIn = (o: Outlet, days: Days): Days[] => unknownIn(o.unspent, days)

export function pathOf(outlets: readonly Outlet[], days: Days): Path {
  const t = { ...NOTHING }
  for (const o of outlets) {
    const gone = unsaidIn(o, days)
    const dark = unspentIn(o, days)
    t.unsaid += gone.reduce((n, d) => n + daysLong(d), 0)
    t.unspent += dark.reduce((n, d) => n + daysLong(d), 0)
    for (const [day, spend, lead, inq, asked, visits, orders, sales, blank, meta, ads, organic] of o.days) {
      if (day < days.from || day > days.to) continue
      t.spend += spend
      t.visits += visits
      t.ads += ads
      t.organic += organic
      t.orders += orders
      t.sales += sales
      t.blank += blank
      if (gone.some(d => day >= d.from && day <= d.to)) continue
      t.inq += inq
      t.meta += meta
      t.came += ads
      if (dark.some(d => day >= d.from && day <= d.to)) continue
      t.lead += lead
      t.asked += asked
    }
  }
  return t
}

export type FigureKey = 'sales' | 'aov' | 'spend' | 'roas' | 'inq' | 'cpl' | 'visits' | 'vr' | 'orders' | 'cv' | 'pv' | 'cpa' | 'cost' | 'day'
export interface Figure {
  name: string
  of: (p: Path, days: number) => number | null
  /** The way it is better: up, down, or neither (more ad spend is not better). */
  up: 1 | -1 | 0
  /** A rate: its change is in points. */
  rate?: boolean
  say: (v: number) => string
  /** Over a bar, where there is room for a few letters. */
  small: (v: number) => string
  /** How it was worked out; none for a plain count. */
  how?: (p: Path, days: number) => string
}

const n = (v: number) => Math.round(v).toLocaleString('en-US')
export const rm = (v: number) => `RM ${n(v)}`
export const rmSen = (v: number) => `RM ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const pct = (v: number) => `${(v * 100).toFixed(v >= 1 ? 0 : 1)}%`
export const kilo = (v: number) => (v < 1000 ? String(Math.round(v)) : v < 999500 ? `${(v / 1000).toFixed(v < 9950 ? 1 : 0).replace(/\.0$/, '')}K` : `${(v / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`)
export const count = n
const per = (a: number, b: number) => (a && b ? a / b : null)
const whole = (v: number) => `${Math.round(v * 100)}%`

/** Where who came says they come from: Ads 169, Organic 39, Other 2 — what there is none of is left out, but for the ads. */
export const visitsFrom = (p: Path): string[] =>
  [`Ads ${n(p.ads)}`, ...(p.organic ? [`Organic ${n(p.organic)}`] : []), ...(p.visits > p.ads + p.organic ? [`Other ${n(p.visits - p.ads - p.organic)}`] : [])]

/** An amount, and under it its rate: from sales back to the first inquiry. */
export const TILES = ['sales', 'aov', 'spend', 'roas', 'inq', 'cpl', 'visits', 'vr', 'orders', 'cv'] as const satisfies readonly FigureKey[]
export const COSTS = ['pv', 'cpa', 'cost', 'day'] as const satisfies readonly FigureKey[]

export const FIGURES: Record<FigureKey, Figure> = {
  // Orders, and none of them has its amount yet: what was sold is not known.
  sales: { name: 'Sales', of: p => (p.sales || !p.blank ? p.sales : null), up: 1, say: rm, small: kilo },
  aov: { name: 'AOV', of: p => per(p.sales, p.orders), up: 1, say: rm, small: kilo, how: p => `${rm(p.sales)} ÷ ${n(p.orders)} orders` },
  spend: { name: 'Ad spend', of: p => (p.spend || !p.unspent ? p.spend : null), up: 0, say: rm, small: kilo },
  roas: { name: 'ROAS', of: p => per(p.sales, p.spend), up: 1, say: v => `${v.toFixed(1)}×`, small: v => v.toFixed(1), how: p => `${rm(p.sales)} sales ÷ ${rm(p.spend)} ad spend` },
  inq: { name: 'Inquiries', of: p => (p.inq || !p.unsaid ? p.inq : null), up: 1, say: n, small: n },
  cpl: { name: 'CPL', of: p => per(p.lead, p.asked), up: -1, say: rmSen, small: v => String(Math.round(v)), how: p => `What one of the ${n(p.asked)} inquiries ${p.asked === p.inq ? '' : 'from ads '}cost, SST included` },
  visits: { name: 'Visits', of: p => p.visits, up: 1, say: n, small: n, how: p => visitsFrom(p).join(' · ') },
  vr: { name: 'Visit rate', of: p => per(p.came, p.meta), up: 1, rate: true, say: pct, small: v => `${(v * 100).toFixed(v < 0.0995 ? 1 : 0)}%`, how: p => `${n(p.came)} visits from ads ÷ ${n(p.meta)} inquiries from ads` },
  orders: { name: 'Orders', of: p => p.orders, up: 1, say: n, small: n },
  cv: { name: 'Conversion', of: p => per(p.orders, p.visits), up: 1, rate: true, say: pct, small: whole, how: p => `${n(p.orders)} orders ÷ ${n(p.visits)} visits` },
  pv: { name: 'Per visit', of: p => per(p.spend, p.visits), up: -1, say: rm, small: kilo, how: p => `${rm(p.spend)} ad spend ÷ ${n(p.visits)} visits` },
  cpa: { name: 'Per order (CPA)', of: p => per(p.spend, p.orders), up: -1, say: rm, small: kilo, how: p => `${rm(p.spend)} ad spend ÷ ${n(p.orders)} orders` },
  cost: { name: 'Ad cost, of sales', of: p => per(p.spend, p.sales), up: -1, rate: true, say: pct, small: whole, how: p => `${rm(p.spend)} ad spend ÷ ${rm(p.sales)} sales` },
  day: { name: 'Ad spend a day', of: (p, days) => (p.spend || !p.unspent ? p.spend / days : null), up: 0, say: rm, small: kilo, how: (p, days) => `${rm(p.spend)} ÷ ${days} ${days === 1 ? 'day' : 'days'}` },
}

export interface Change {
  /** "12%" · "1.4 pts" */
  word: string
  down: boolean
  /** For the better, for the worse, or neither. */
  good: boolean | null
}
/** Against the days before; null where either is not known, or nothing moved. */
export function changeOf(f: Pick<Figure, 'up' | 'rate'>, now: number | null, was: number | null): Change | null {
  if (now === null || was === null || !was) return null
  const by = f.rate ? (now - was) * 100 : ((now - was) / was) * 100
  const said = f.rate ? Math.abs(by).toFixed(1) : String(Math.round(Math.abs(by)))
  return +said ? { word: said + (f.rate ? ' pts' : '%'), down: by < 0, good: f.up === 0 ? null : by * f.up > 0 } : null
}

/** What is worked out from the ad spend, and what from the inquiries. */
const SPENT: ReadonlySet<FigureKey> = new Set(['spend', 'roas', 'cpl', 'pv', 'cpa', 'cost', 'day'])
const ASKED: ReadonlySet<FigureKey> = new Set(['inq', 'cpl', 'vr'])
/** Whether some of a figure is not known: the inquiries or the ad spend it stands on. A rate is then of the other days, or outlets, alone. */
export const notWhole = (key: FigureKey, p: Path): boolean => (ASKED.has(key) && p.unsaid > 0) || (SPENT.has(key) && p.unspent > 0)
/** Why such a figure is not known at all; null where it is for another reason. */
export const unknownWord = (key: FigureKey, p: Path): string | null => (SPENT.has(key) && p.unspent ? 'Meta did not say what was spent in these days'
  : ASKED.has(key) && p.unsaid ? 'Meta did not say how many asked in these days' : null)
/** Beside a figure some of which is not known, in few words: the outlets whose days are all missing, else the days. */
export function lessOf(key: FigureKey, outlets: readonly Outlet[], days: Days, today: string): string {
  const gone = outlets.map(o => ({ o, l: [...(ASKED.has(key) ? unsaidIn(o, days) : []), ...(SPENT.has(key) ? unspentIn(o, days) : [])] })).filter(x => x.l.length)
  const whole = gone.every(({ l }) => covers(l, days))
  return `without ${whole ? listed(gone.map(x => x.o.name)) : gapDays(gone.flatMap(x => x.l), today)}`
}
/** What a figure of these days moved by since the days before; nothing is said unless both are known whole. */
export function movedOf(key: FigureKey, now: Path, long: number, was: Path | null, wasLong: number): Change | null {
  if (!was || notWhole(key, now) || notWhole(key, was)) return null
  return changeOf(FIGURES[key], FIGURES[key].of(now, long), FIGURES[key].of(was, wasLong))
}

/** The brands there are outlets of, in the outlets' order. */
export const outletBrands = (outlets: readonly Outlet[]): OutletBrand[] =>
  outlets.map(o => o.brand).filter((b, i, l) => l.findIndex(x => x.code === b.code) === i)

/** The outlets that did anything in these days, the most sold first. */
export function outletRows(outlets: readonly Outlet[], days: Days): { outlet: Outlet; path: Path }[] {
  return outlets.map(outlet => ({ outlet, path: pathOf([outlet], days) }))
    .filter(({ path: { unsaid: _, unspent: _none, ...did } }) => Object.values(did).some(Boolean))
    .sort((a, b) => b.path.sales - a.path.sales || b.path.spend - a.path.spend || a.outlet.name.localeCompare(b.outlet.name))
}

export interface SellerRow {
  key: string
  name: string
  outlet: string
  visits: number
  orders: number
  sales: number
}
/** The salespeople who served anybody in these days, the most sold first; whoever the log does not name last. */
export function sellerRows(sellers: readonly Seller[], outlets: readonly Outlet[], { from, to }: Days): SellerRow[] {
  return sellers.flatMap(s => {
    const at = outlets.find(o => o.id === s.outlet)
    if (!at) return []
    const t = [0, 0, 0]
    for (const [day, ...f] of s.days) if (day >= from && day <= to) f.forEach((v, i) => { t[i] += v })
    return t[0] || t[1] ? [{ key: `${s.outlet}|${s.name}`, name: s.name, outlet: at.name, visits: t[0], orders: t[1], sales: t[2] }] : []
  }).sort((a, b) => Number(!a.name) - Number(!b.name) || b.sales - a.sales || b.visits - a.visits || a.name.localeCompare(b.name))
}
