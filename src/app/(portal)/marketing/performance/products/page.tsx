import { requirePage } from '@/lib/auth'
import { addMonths } from '@/lib/marketing/board'
import { readGoods } from '@/lib/marketing/goods-server'
import { readGoodsAgain } from '@/lib/marketing/performance-actions'
import { markOf, PERF_MONTHS } from '@/lib/marketing/performance-days'
import { officeToday } from '@/lib/office-time'
import { startRead } from '@/lib/start-read'
import Products from '@/components/mkt/perf/Products'

export const dynamic = 'force-dynamic'

/** Performance › Products (Marketing View v2, 2026-12-27 — note 13): what sells of 2990 and Carres, what it is made of and who
 * buys it — in the place of Analysis. Everybody's in Marketing until its box is unticked. */
export default async function ProductsPage() {
  await requirePage('/marketing/performance/products')
  const today = officeToday()
  // A brand opens on everything it sold, so all of a year is read: the database's own rows, none of Meta's.
  const goods = readGoods(addMonths(today, -PERF_MONTHS.sales))
  return <Products today={today} goods={startRead(goods)} read={startRead(goods.then(g => markOf(...(g.ok ? [g] : []))))} onAgain={readGoodsAgain} />
}
