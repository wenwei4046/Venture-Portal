import { requireAuth, requirePage } from '@/lib/auth'
import { readProduct, readShop } from '@/lib/marketing/server'
import { brandOf } from '@/lib/marketing/stories'
import { canDo } from '@/lib/permission-actions'
import { startRead } from '@/lib/start-read'
import ProductPage from '@/components/mkt/product/ProductPage'

export const dynamic = 'force-dynamic'

const word = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '')

/** Product (Marketing View v2, 2026-12-27 — note 15): every product of 2990 and of Carres, what Marketing says of each — story,
 * spec, photos, homes, series —, and how customers and an AI meet it. `?brand=2990&model=2392` opens one, as Performance ›
 * Products links to it. */
export default async function MarketingProductPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('/marketing/product')
  const user = await requireAuth()
  const q = await searchParams
  const brand = brandOf(word(q.brand))
  const model = word(q.model)
  // Both lists at once, and the product named: every step after this one is the browser's.
  const ours = startRead(readShop('2990'))
  const carres = startRead(readShop('CAR'))
  const first = startRead(brand && model ? readProduct(brand.code, model) : Promise.resolve(null))
  return <ProductPage shops={{ 2990: await ours, carres: await carres }} first={await first} can={!user.viewingAs && canDo(user, 'marketing', 'edit')} />
}
