import { requirePage } from '@/lib/auth'
import { addMonths } from '@/lib/marketing/board'
import { readGoods } from '@/lib/marketing/goods-server'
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
  // The orders and the visit logs are the database's own: read now, as the page is drawn.
  return <Products today={today} read={Promise.resolve(markOf())} goods={startRead(readGoods(addMonths(today, -PERF_MONTHS.sales)))} />
}
