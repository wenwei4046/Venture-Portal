import 'server-only'
import { cache } from 'react'
import type { ErpSales } from '@/lib/report/erp-sales'
import type { Goods, Kind } from './goods'
import { goods2990, goodsCarres, type GoodsStory, type SoldRow } from './goods-of'
import { brandOf, noOrders } from './outlets-of'
import type { Read } from './outlets-server'
import { kept, orderRows, soldRows } from './performance-kept'
import { readShop } from './server'
import { meantBy, wordFor, type Shop } from './stories'

/** What `mkt_perf_goods` answers (mig 20261227120000): the showrooms, what their visit logs say was bought, the stories. */
interface PerfGoods {
  rooms: { id: string; name: string; place: string }[]
  sold: (SoldRow & { room: string })[]
  stories: GoodsStory[]
}

/** What 2990 and Carres sold, and when that was read; where 2990's is not here, `noOrders` says why. */
export interface GoodsRead { own: Goods | null; noOrders: string | null; carres: Goods | null; readAt: number }

const KINDS: Partial<Record<Kind, readonly string[]>> = { Sofa: ['SOFA'], Mattress: ['MATTRESS'], 'Bed frame': ['BEDFRAME'], Dining: ['DINING'], Accessory: ['ACCESSORY', 'FABRIC_ACCESSORY'] }
/** Each product with the name its own page goes by (Marketing › Product); one that page does not have leads nowhere. */
const paged = (g: Goods, shop: Shop | null): Goods => (!shop ? g : {
  ...g, products: g.products.map(p => {
    const its = meantBy(shop.rows.filter(r => KINDS[p.kind]?.includes(r.kind)), p.name)
    return its ? { ...p, page: wordFor(shop.rows, its) } : p
  }),
})

/** What 2990 and Carres sold from a day on: 2990's own orders in the ERP, Carres from its showroom's visit log. Kept five minutes (performance-kept.ts). */
export const readGoods = cache(async (from: string): Promise<Read<GoodsRead>> => {
  // Without the list of products the page stands as well: its products lead nowhere then.
  const shop = (code: string) => kept<Shop | null>(`products ${code}`, () => readShop(code), s => !!s, null).then(r => r.got, () => null)
  const [erp, log, home, car] = await Promise.all([orderRows(from), soldRows(from), shop('2990'), shop('CAR')])
  const [orders, sold] = [erp.got, log.got]
  if (sold.error) return { ok: false, reason: sold.error.code === '42501' ? sold.error.message : 'What was sold could not be read. Try again in a moment.' }
  const { rooms, sold: rows, stories } = sold.data as PerfGoods
  const carres = rooms.find(r => brandOf({ id: r.id, name: r.name, crmBrand: null }).code === 'CAR')
  return {
    ok: true,
    own: orders.error ? null : paged(goods2990(orders.data as ErpSales, rooms.map(r => ({ venue: r.name, name: r.place || r.name })), stories), home),
    noOrders: noOrders(orders.error && (orders.error.code || 'unread')),
    carres: carres ? paged(goodsCarres(rows.filter(r => r.room === carres.id), stories, carres.place || carres.name), car) : null,
    readAt: Math.min(erp.at, log.at),
  }
})
