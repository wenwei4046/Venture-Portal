import 'server-only'
import { cache } from 'react'
import { toReportData, withErp } from '@/lib/report/load'
import { readBranches } from '@/lib/report/server'
import { officeToday } from '@/lib/office-time'
import type { Goods } from './goods'
import { goods2990, goodsCarres } from './goods-of'
import type { Outlets } from './outlets'
import { brandOf, noOrders, outletsOf, sellersOf } from './outlets-of'

/** What a page was refused, in words for it; or what it read. */
export type Read<T> = ({ ok: true } & T) | { ok: false; reason: string }

/**
 * Overview's outlets and salespeople of some days, and what 2990 and Carres sold in them: one read of the report's rows, made
 * into days and orders here. Names, numbers and chats stay on the server. `oneByOne`: an AI's question, its heavy reads one
 * after the other.
 */
export const readOutlets = cache(async (from: string, to: string = officeToday(), oneByOne = false): Promise<Read<Outlets & { goods: { own: Goods | null; carres: Goods | null } }>> => {
  const got = await readBranches(from, { to, oneByOne })
  if (!got.ok) return { ok: false, reason: got.reason }
  const { raw, erp, gaps, unspent, late, readAt } = got
  const D = withErp(toReportData(raw, Date.now()), erp)
  const rooms = raw.branches.filter(b => b.type === 'Showroom')
  const carres = rooms.find(b => brandOf(b).code === 'CAR')
  return {
    ok: true, outlets: outletsOf(D, raw.branches, { from, to, gaps, unspent, late }), sellers: sellersOf(raw.visits, raw.branches, { from, to }), noOrders: noOrders(got.erpError), readAt,
    goods: {
      own: erp ? goods2990(erp, rooms.map(r => ({ venue: r.name, name: r.erpBranch || r.name })), []) : null,
      carres: carres ? goodsCarres(raw.visits.filter(v => v.status === 'close_sales' && carres.outletIds.includes(v.outletId))
        .map(v => ({ day: v.purchaseOn ?? v.visitOn, brand: v.brand, source: v.source, by: null, products: v.products, rm: v.sales })).filter(v => v.day >= from && v.day <= to), [], carres.erpBranch || carres.name) : null,
    },
  }
})
