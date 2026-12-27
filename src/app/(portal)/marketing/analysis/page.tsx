import { redirect } from 'next/navigation'
import { requirePage } from '@/lib/auth'

/** What sells is Performance › Products since 2026-12-27 (Marketing View v2, note 13); the whole report stays at /report. */
export default async function MarketingAnalysisPage() {
  await requirePage('/marketing/analysis')
  redirect('/marketing/performance/products')
}
