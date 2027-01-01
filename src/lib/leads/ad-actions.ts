'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { LeadOutcome } from './actions'
import type { AdAbout, AdKind } from './ads'
import { catalogueFor } from './lookups/read'
import { KIND_NAME } from './lookups/tools'
import { loadLeadConfig } from './server'

/** What an ad is about (Settings › Ads, 2027-01-02, mig 20270102234000): the products to choose from, and the choice confirmed. Lead View · Manage. */

/** One of a brand's products, to be picked. `on`: still sold. */
export interface AdPick { key: string; name: string; code: string | null; kind: AdKind | ''; on: boolean }
const words = (code: string, fallback: string) => (code === '42501' ? 'Lead View needs the right permission for that.' : code === 'PGRST202' || code === '42883' ? 'Lead View’s database is not set up yet.' : fallback)

/** The brand's products, those still sold first. 2990s mini sells 2990s' own. */
export async function adProducts(brandId: string): Promise<LeadOutcome<AdPick[]>> {
  await requireActionOn('/leads/settings', 'leads', 'manage')
  const db = (await createClient()) as unknown as SupabaseClient
  let r = await catalogueFor(db, brandId)
  if (r.ok && !r.cat.list && /^2990/.test(r.cat.brand.name)) {
    const config = await loadLeadConfig(), main = config.ok ? config.data.brands.find(b => /^2990.?s$/i.test(b.name.trim())) : undefined
    if (main) r = await catalogueFor(db, main.id)
  }
  if (!r.ok) return { ok: false, reason: words(r.code, 'The products could not be read. Please try again.') }
  const kindOf = (k: string): AdPick['kind'] => { const n = (KIND_NAME[k] ?? '').replace('sofa accessory', 'accessory'); return n as AdPick['kind'] }
  return { ok: true, data: r.cat.products.map(p => ({ key: p.key, name: p.name, code: p.code, kind: kindOf(p.kind), on: p.on })).sort((a, b) => Number(b.on) - Number(a.on) || a.name.localeCompare(b.name)) }
}

/** Confirmed, or (`about` null) taken off. */
export async function setAdProducts(adId: string, brandId: string, about: { name: string; kind: AdKind; products: Array<{ key: string; name: string }> } | null): Promise<LeadOutcome<AdAbout | null>> {
  await requireActionOn('/leads/settings', 'leads', 'manage')
  const { data, error } = await ((await createClient()) as unknown as SupabaseClient).rpc('lead_set_ad_products', { p_ad: adId, p_brand: brandId, p_data: about })
  if (error) return { ok: false, reason: error.code === '22023' || error.code === 'P0002' ? error.message : words(error.code, 'It was not saved. Please try again.') }
  revalidatePath('/leads', 'layout')
  return { ok: true, data: (data as AdAbout | null) ?? null }
}
