// What 2990 and Carres sold, made for Performance › Products (Marketing View v2, note 13) out of what the portal keeps:
// 2990's orders in the Houzs ERP (`report_erp_read`) by the rules of the Sales & Marketing Report this page takes over — a
// sofa is one whatever its modules, a dining set is one, a gift is not sold (goods.test.ts holds the two to each other) —
// and the Carres orders of Kelana Jaya's visit log (`mkt_perf_goods`). An order is a day, a place and what was in it: never
// whose. Pure — made on the server, counted by goods.ts in the browser.

import type { StoryContent } from '@/lib/pos-sync/stories'
import { boughtIn, catOf, feeOf, tidyName, venueKey, type ErpLine, type ErpOrder, type ErpSales, type FeeKind } from '@/lib/report/erp-sales'
import { unitsOf } from '@/lib/report/retail'
import { personName } from './outlets-of'
import type { Goods, GoodsItem, GoodsOrder, GoodsProduct, Kind } from './goods'

/** A product story, for the photo it opens with. */
export interface GoodsStory {
  name: string
  cat: string
  content: StoryContent | null
  media: string | null
}
const KINDS: Record<string, Kind> = { SOFA: 'Sofa', MATTRESS: 'Mattress', BEDFRAME: 'Bed frame', DINING: 'Dining', ACCESSORY: 'Accessory' }
const kindOf = (cat: string): Kind | null => KINDS[cat.toUpperCase().replace(/[^A-Z]/g, '')] ?? null
/** The first photo of a story: its opening one, else one of what it tells, else a customer's home. */
export function storyPhoto(s: GoodsStory): string | null {
  const c = s.content
  if (!c || !s.media || !/^https:\/\//.test(s.media)) return null
  const photo = [c.hero, ...(c.items ?? []).flatMap(x => [x.m, x.p1]), ...(c.homes ?? []).map(h => h.photo)].find(m => m?.kind === 'image')
  return photo ? `${s.media}/${photo.key.replace(/^product-stories\//, '')}` : null
}

/** Products as they are met, each known by its place in the list. */
function shelf(stories: readonly GoodsStory[]) {
  const photos = new Map<string, string>(stories.flatMap(s => {
    const kind = kindOf(s.cat)
    const photo = kind && storyPhoto(s)
    return photo ? [[`${kind}|${tidyName(s.name).toUpperCase()}`, photo] as const] : []
  }))
  const products: GoodsProduct[] = []
  const at = new Map<string, number>()
  return {
    products,
    put(kind: Kind, name: string): number {
      const key = `${kind}|${name.toUpperCase()}`
      const had = at.get(key)
      if (had !== undefined) return had
      at.set(key, products.length)
      const photo = photos.get(key)
      products.push({ kind, name, ...(photo ? { photo } : {}) })
      return products.length - 1
    },
  }
}

/** The name one order's line goes by: the report's own (lib/report/erp-sales.ts boughtIn). */
const nameOf = (kind: Kind, l: ErpLine) => (kind === 'Dining' ? 'Dining set' : tidyName(kind === 'Accessory' ? l.n || l.m || l.c : l.m || l.n || l.c))
const SIDE = /\((LHF|RHF)\)$/i

/** `rooms`: the showrooms there are, as the ERP writes them on an order and as people call them. Any other place is a fair. */
export function goods2990(D: ErpSales, rooms: readonly { venue: string; name: string }[], stories: readonly GoodsStory[]): Goods {
  const { products, put } = shelf(stories)
  const places: Goods['places'] = []
  const placeAt = new Map<string, number>()
  const place = (venue: string | null) => {
    const key = venueKey(venue)
    const had = placeAt.get(key)
    if (had !== undefined) return had
    const room = rooms.find(r => venueKey(r.venue) === key)
    // Written in capitals on some orders and in words on others: the words.
    const said = D.orders.map(o => (o.venue ?? '').replace(/\s+/g, ' ').trim()).find(v => venueKey(v) === key && v !== v.toUpperCase())
    placeAt.set(key, places.length)
    places.push({ name: room?.name ?? (key ? said ?? tidyName(key) : 'Not recorded'), room: !!room })
    return places.length - 1
  }
  const orders = [...D.orders].sort((a, b) => a.day.localeCompare(b.day)).map((o): GoodsOrder => {
    const mods = new Map<string, [number, number]>()
    const fees = new Map<FeeKind, number>()
    for (const l of o.lines) {
      const kind = catOf(l)
      if (!kind) {
        if (l.a !== 0) fees.set(feeOf(l), (fees.get(feeOf(l)) ?? 0) + l.a)
        continue
      }
      if (kind !== 'Sofa' || !l.mod || !(l.q > 0)) continue
      const m = mods.get(l.mod.replace(SIDE, '')) ?? [0, 0]
      mods.set(l.mod.replace(SIDE, ''), [m[0] + l.q, m[1] + (/\(LHF\)$/i.test(l.mod) ? l.q : 0)])
    }
    const ups = [...new Set(o.lines.flatMap(l => l.up ?? []))]
    return {
      d: o.day, at: place(o.venue), rm: o.total,
      ...(o.state ? { st: o.state } : {}), ...(o.by ? { by: personName(o.by) } : {}),
      items: itemsOf(o, put),
      ...(mods.size ? { mods: [...mods].map(([m, [q, left]]) => [m, q, left] as [string, number, number]) } : {}),
      ...(ups.length ? { ups } : {}),
      ...(fees.size ? { fees: [...fees] } : {}),
    }
  })
  return { own: true, first: orders[0]?.d ?? null, products, places, orders, staff: orders.some(o => !!o.by), missing: D.missing }
}

function itemsOf(o: ErpOrder, put: (kind: Kind, name: string) => number): GoodsItem[] {
  return boughtIn(o).map(b => {
    const lines = o.lines.filter(l => catOf(l) === b.cat && l.q > 0 && nameOf(b.cat, l) === b.name && (b.cat !== 'Accessory' || l.a > 0))
    const sizes = new Map<string, number>()
    if (b.cat === 'Mattress' || b.cat === 'Bed frame') for (const l of lines) if (l.sz) sizes.set(l.sz, (sizes.get(l.sz) ?? 0) + l.q)
    return {
      p: put(b.cat, b.name), u: b.cat === 'Dining' ? 1 : unitsOf(b.cat, lines), rm: b.amt,
      ...(b.layout ? { lay: b.layout } : {}),
      // The size it is counted under is the first one written; how many of each went is the product's own.
      ...(sizes.size ? { size: b.size, sizes: [...sizes] } : {}),
      ...(b.fabrics.length ? { fabs: b.fabrics } : {}), ...(b.seats.length ? { seats: b.seats } : {}),
    }
  })
}

/** A sale of a showroom's visit log, as `mkt_perf_goods` answers it: what, when, for how much — never who bought it. */
export interface SoldRow {
  day: string
  brand: string | null
  source: string | null
  /** Who served; null too for whoever Performance · Overview is not open to. */
  by: string | null
  products: string | null
  rm: number | null
}
const SOURCES: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', xhs: 'Xiaohongshu', tiktok: 'TikTok', google: 'Google', whatsapp: 'WhatsApp', referral: 'Referral', organic: 'Walked in' }

/** "[Mattress] B1201F" · "[2990's] Sofa - Kittu" · "Bedframe": what one of a row's products is. */
export function soldName(said: string): { kind: Kind; name: string } | null {
  const t = said.replace(/\s+/g, ' ').trim()
  if (!t) return null
  if (/^\[?bed ?frame/i.test(t)) return { kind: 'Bed frame', name: 'Bed frame' }
  const [, group = '', rest = t] = /^\[([^\]]*)\]\s*(.*)$/.exec(t) ?? []
  const [, typed, named] = /^(sofa|mattress|bed ?frame|dining)\s*-\s*(.+)$/i.exec(rest) ?? []
  const kind = kindOf(typed ?? group)
  return { kind: kind ?? 'Other', name: tidyName(named ?? rest) || t }
}

/** Carres at Kelana Jaya: the log names what was bought, not how many nor the price of each. */
export function goodsCarres(rows: readonly SoldRow[], stories: readonly GoodsStory[], place: string): Goods {
  const { products, put } = shelf(stories)
  const orders = rows.filter(r => /^carres/i.test((r.brand ?? '').trim())).sort((a, b) => a.day.localeCompare(b.day)).map((r): GoodsOrder => {
    const items = (r.products ?? '').split(',').flatMap(x => soldName(x) ?? []).map(x => put(x.kind, x.name))
    const by = (r.by ?? '').replace(/\s+/g, ' ').trim()
    return {
      d: r.day, at: 0, rm: Number(r.rm ?? 0), items: [...new Set(items)].map(p => ({ p, u: 1, rm: 0 })),
      ...(by ? { by: personName(by) } : {}), ...(r.source ? { src: SOURCES[r.source] ?? r.source } : {}),
    }
  })
  return { own: false, first: orders[0]?.d ?? null, products, places: [{ name: place, room: true }], orders, staff: orders.some(o => !!o.by), missing: 0 }
}
