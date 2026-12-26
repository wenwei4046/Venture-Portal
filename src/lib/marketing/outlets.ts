// Performance › Overview (Marketing View v2, note 13): the path from money to sales — what was spent, who asked, who came,
// who bought — of every outlet, a day at a time (outlets-of.ts makes the days on the server), so any days can be asked for in
// the browser. Pure.

import type { Days } from './range'

/**
 * One outlet's day. Money is in RM, SST in: all of the ad spend, and the part of it that is for inquiries (branding left
 * out). `kept`: the inquiries its sheet (or Meta) counts; `chats`: those the chats show, `asked` of them from a platform ads
 * run on. `blank`: orders of no amount.
 */
export type OutletDay = [day: string, spend: number, lead: number, kept: number, chats: number, asked: number, visits: number, orders: number, sales: number, blank: number]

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
  /** The sheet's count of inquiries stands even when it is 0. */
  sheetOnly: boolean
  days: OutletDay[]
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
}

// ── Some outlets over some days ──

export interface Path {
  /** The ad spend, and the part of it for inquiries; SST in. */
  spend: number
  lead: number
  inq: number
  /** The inquiries that spend is divided by: those from a platform ads run on. */
  asked: number
  visits: number
  orders: number
  sales: number
  /** Orders of no amount. */
  blank: number
}
const NOTHING: Path = { spend: 0, lead: 0, inq: 0, asked: 0, visits: 0, orders: 0, sales: 0, blank: 0 }

export function pathOf(outlets: readonly Outlet[], { from, to }: Days): Path {
  const t = { ...NOTHING }
  for (const o of outlets) {
    const n = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    for (const [day, ...f] of o.days) if (day >= from && day <= to) f.forEach((v, i) => { n[i] += v })
    // A sheet whose count reads 0 over all of the days has not been filled in: the chats' count stands (as on /report).
    const kept = n[2] > 0 || o.sheetOnly
    t.spend += n[0]
    t.lead += n[1]
    t.inq += kept ? n[2] : n[3]
    t.asked += kept ? n[2] : n[4]
    t.visits += n[5]
    t.orders += n[6]
    t.sales += n[7]
    t.blank += n[8]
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

/** An amount, and under it its rate: from sales back to the first inquiry. */
export const TILES = ['sales', 'aov', 'spend', 'roas', 'inq', 'cpl', 'visits', 'vr', 'orders', 'cv'] as const satisfies readonly FigureKey[]
export const COSTS = ['pv', 'cpa', 'cost', 'day'] as const satisfies readonly FigureKey[]

export const FIGURES: Record<FigureKey, Figure> = {
  // Orders, and none of them has its amount yet: what was sold is not known.
  sales: { name: 'Sales', of: p => (p.sales || !p.blank ? p.sales : null), up: 1, say: rm, small: kilo },
  aov: { name: 'AOV', of: p => per(p.sales, p.orders), up: 1, say: rm, small: kilo, how: p => `${rm(p.sales)} ÷ ${n(p.orders)} orders` },
  spend: { name: 'Ad spend', of: p => p.spend, up: 0, say: rm, small: kilo },
  roas: { name: 'ROAS', of: p => per(p.sales, p.spend), up: 1, say: v => `${v.toFixed(1)}×`, small: v => v.toFixed(1), how: p => `${rm(p.sales)} sales ÷ ${rm(p.spend)} ad spend` },
  inq: { name: 'Inquiries', of: p => p.inq, up: 1, say: n, small: n },
  cpl: { name: 'CPL', of: p => per(p.lead, p.asked), up: -1, say: rmSen, small: v => String(Math.round(v)), how: p => `What one of the ${n(p.asked)} inquiries ${p.asked === p.inq ? '' : 'from ads '}cost, SST included` },
  visits: { name: 'Visits', of: p => p.visits, up: 1, say: n, small: n },
  vr: { name: 'Visit rate', of: p => per(p.visits, p.inq), up: 1, rate: true, say: pct, small: v => `${(v * 100).toFixed(v < 0.0995 ? 1 : 0)}%`, how: p => `${n(p.visits)} visits ÷ ${n(p.inq)} inquiries` },
  orders: { name: 'Orders', of: p => p.orders, up: 1, say: n, small: n },
  cv: { name: 'Conversion', of: p => per(p.orders, p.visits), up: 1, rate: true, say: pct, small: whole, how: p => `${n(p.orders)} orders ÷ ${n(p.visits)} visits` },
  pv: { name: 'Per visit', of: p => per(p.spend, p.visits), up: -1, say: rm, small: kilo, how: p => `${rm(p.spend)} ad spend ÷ ${n(p.visits)} visits` },
  cpa: { name: 'Per order (CPA)', of: p => per(p.spend, p.orders), up: -1, say: rm, small: kilo, how: p => `${rm(p.spend)} ad spend ÷ ${n(p.orders)} orders` },
  cost: { name: 'Ad cost, of sales', of: p => per(p.spend, p.sales), up: -1, rate: true, say: pct, small: whole, how: p => `${rm(p.spend)} ad spend ÷ ${rm(p.sales)} sales` },
  day: { name: 'Ad spend a day', of: (p, days) => p.spend / days, up: 0, say: rm, small: kilo, how: (p, days) => `${rm(p.spend)} ÷ ${days} ${days === 1 ? 'day' : 'days'}` },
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

/** The brands there are outlets of, in the outlets' order. */
export const outletBrands = (outlets: readonly Outlet[]): OutletBrand[] =>
  outlets.map(o => o.brand).filter((b, i, l) => l.findIndex(x => x.code === b.code) === i)

/** The outlets that did anything in these days, the most sold first. */
export function outletRows(outlets: readonly Outlet[], days: Days): { outlet: Outlet; path: Path }[] {
  return outlets.map(outlet => ({ outlet, path: pathOf([outlet], days) }))
    .filter(({ path }) => Object.values(path).some(Boolean))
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
