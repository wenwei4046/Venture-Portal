import 'server-only'
import { cache } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ErpSales } from '@/lib/report/erp-sales'
import { createClient } from '@/lib/supabase/server'
import type { Goods, Kind } from './goods'
import { goods2990, goodsCarres, type GoodsStory, type SoldRow } from './goods-of'
import { brandOf, noOrders } from './outlets-of'
import type { Read } from './outlets-server'
import { readShop } from './server'
import { meantBy, wordFor, type Shop } from './stories'

/** What `mkt_perf_goods` answers (mig 20261227120000): the showrooms, what their visit logs say was bought, the stories. */
interface PerfGoods {
  rooms: { id: string; name: string; place: string }[]
  sold: (SoldRow & { room: string })[]
  stories: GoodsStory[]
}

/** What 2990 and Carres sold; where 2990's is not here, `noOrders` says why. */
export interface GoodsRead { own: Goods | null; noOrders: string | null; carres: Goods | null }

const KINDS: Partial<Record<Kind, readonly string[]>> = { Sofa: ['SOFA'], Mattress: ['MATTRESS'], 'Bed frame': ['BEDFRAME'], Dining: ['DINING'], Accessory: ['ACCESSORY', 'FABRIC_ACCESSORY'] }
/** Each product with the name its own page goes by (Marketing › Product); one that page does not have leads nowhere. */
const paged = (g: Goods, shop: Shop | null): Goods => (!shop ? g : {
  ...g, products: g.products.map(p => {
    const its = meantBy(shop.rows.filter(r => KINDS[p.kind]?.includes(r.kind)), p.name)
    return its ? { ...p, page: wordFor(shop.rows, its) } : p
  }),
})

/** What 2990 and Carres sold from a day on: 2990's own orders in the ERP, Carres from its showroom's visit log. */
export const readGoods = cache(async (from: string): Promise<Read<GoodsRead>> => {
  const db = (await createClient()) as unknown as SupabaseClient
  // Without the list of products the page stands as well: its products lead nowhere then.
  const shop = (code: string) => readShop(code).catch(() => null)
  const [orders, sold, home, car] = await Promise.all([db.rpc('report_erp_read', { p_from: from }), db.rpc('mkt_perf_goods', { p_from: from }), shop('2990'), shop('CAR')])
  if (sold.error) return { ok: false, reason: sold.error.code === '42501' ? sold.error.message : 'What was sold could not be read. Try again in a moment.' }
  const { rooms, sold: rows, stories } = sold.data as PerfGoods
  const carres = rooms.find(r => brandOf({ id: r.id, name: r.name, crmBrand: null }).code === 'CAR')
  return {
    ok: true,
    own: orders.error ? null : paged(goods2990(orders.data as ErpSales, rooms.map(r => ({ venue: r.name, name: r.place || r.name })), stories), home),
    noOrders: noOrders(orders.error && (orders.error.code || 'unread')),
    carres: carres ? paged(goodsCarres(rows.filter(r => r.room === carres.id), stories, carres.place || carres.name), car) : null,
  }
})
