import { requireActionOn, requirePage } from '@/lib/auth'
import { readBillBook } from '@/lib/marketing/server'
import BillingPage from '@/components/mkt/billing/BillingPage'

export const dynamic = 'force-dynamic'

/** Billing (Marketing View v2, 2026-12-27 — note 17): what each company buys of Marketing's products, by month — submitted to Finance here,
 * billed and paid there — Marketing · Manage. `?m=2026-12` a month, `?co=CAR` one company. */
export default async function MarketingBillingPage() {
  await requirePage('/marketing/billing')
  const user = await requireActionOn('/marketing/billing', 'marketing', 'manage')
  return <BillingPage book={await readBillBook()} may={!user.viewingAs} />
}
