import { requireActionOn, requireAuth, requirePage } from '@/lib/auth'
import { flowPeople } from '@/lib/marketing/flows'
import { readBillBook, readBoard, readPackFlows, readPacks, readProducts, readQuoteBook } from '@/lib/marketing/server'
import ProductPage from '@/components/mkt/pack/ProductPage'
import PriceBook from '@/components/mkt/products/PriceBook'

export const dynamic = 'force-dynamic'

/** Builder › Product (Marketing View v2, 2026-12-27 — note 17): what Marketing sells, a draft each until Save — and what was sold of it, `?tab=sold`,
 * narrowed by the month, the company and the product (`&m=2026-11&co=CAR&of=…`). Behind the dots of its bar
 * (note 20): the older price list, `?tab=catalog`, and the quotations, `?tab=quotes` — a notice names one, `?q=…&assign=1`. */
export default async function MarketingProductsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; assign?: string }> }) {
  await requirePage('/marketing/products')
  // The manager's: Marketing · Manage — and so are the prices.
  await requireActionOn('/marketing/products', 'marketing', 'manage')
  const { tab, q, assign } = await searchParams
  const quote = typeof q === 'string' && q ? q : null
  if (quote || tab === 'catalog' || tab === 'quotes') {
    const [products, quotes] = await Promise.all([readProducts(), readQuoteBook()])
    return <PriceBook initialProducts={products} initialQuotes={quotes} tab={quote || tab === 'quotes' ? 'quotes' : 'catalog'} quote={quote} assign={assign === '1'} />
  }
  const user = await requireAuth()
  const [board, packs, flows, book] = await Promise.all([readBoard(), readPacks(), readPackFlows(), readBillBook()])
  return <ProductPage packs={packs} flows={flows} people={flowPeople(board)} cos={board.subs.filter(s => !s.client && !s.closed).map(s => ({ code: s.code, name: s.name }))} book={book} edit={!user.viewingAs} />
}
