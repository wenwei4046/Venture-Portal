import type { SupabaseClient } from '@supabase/supabase-js'
import { rowsOf } from '@/lib/marketing/board'
import type { Fabrics } from '@/lib/marketing/fabrics'
import { brandOf, productFromRow, rowOf, type BrandId, type ProductDoc, type Series, type Shop, type Warranties } from '@/lib/marketing/stories'
import { createClient } from '@/lib/supabase/client'

// What this window knows of each product and series (note 15): a product is read in the browser on the person's own session, as
// it is pointed at — never a Server Action —, so that it opens at once; read again as it opens, somebody else may have written
// on it. The router shows a page opened again within five minutes as it was read then: what was written here since stands
// over that.

const docs = new Map<string, ProductDoc>()
const series = new Map<string, Series>()
const warranties = new Map<BrandId, Warranties>()
const fabrics = new Map<BrandId, Fabrics>()
const going = new Map<string, Promise<ProductDoc | null>>()
const at = (b: BrandId, key: string) => `${b}:${key}`

export const knownDoc = (b: BrandId, key: string): ProductDoc | null => docs.get(at(b, key)) ?? null
/** The newer of two: by its version, and among the same the one read last (the POS may have sent another story since). */
export function keepDoc(b: BrandId, d: ProductDoc) {
  const was = docs.get(at(b, d.key))
  if (!was || was.rev <= d.rev) docs.set(at(b, d.key), d)
}
export const forget = (b: BrandId, key: string) => docs.delete(at(b, key))
export const forgetSeries = (id: string) => series.delete(id)
export function keepSeries(s: Series) {
  const was = series.get(s.id)
  if (!was || was.rev <= s.rev) series.set(s.id, s)
}
/** What a brand's kinds are covered for, as it was saved here last: every product known here says so from then on. */
export function keepWarranty(b: BrandId, w: Warranties) {
  if ((warranties.get(b)?.rev ?? 0) > w.rev) return
  warranties.set(b, w)
  for (const [id, d] of docs) if (id === at(b, d.key)) docs.set(id, covered(d, w))
}
export function keepFabrics(b: BrandId, w: Fabrics) { if ((fabrics.get(b)?.rev ?? 0) <= w.rev) fabrics.set(b, w) }
export const covered = (d: ProductDoc, w: Warranties): ProductDoc => (d.warranty === (w.of[d.kind] ?? '') ? d : { ...d, warranty: w.of[d.kind] ?? '' })

/** One read of each at a time; null: it is not there, or could not be read. */
export function readDoc(b: BrandId, key: string): Promise<ProductDoc | null> {
  const id = at(b, key)
  const now = going.get(id) ?? (async () => {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_product', { p_brand: brandOf(b)!.code, p_key: key })
    const doc = error ? null : productFromRow(data)
    if (doc) keepDoc(b, doc)
    return doc
  })().catch(() => null).finally(() => going.delete(id))
  going.set(id, now)
  return now
}
/** All of a brand's at once, whole, for *Bulk edit*; null: they could not be read. */
export async function readDocs(b: BrandId): Promise<ProductDoc[] | null> {
  try {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_product_list', { p_brand: brandOf(b)!.code, p_whole: true })
    if (error) return null
    return rowsOf((data as { rows?: unknown } | null)?.rows).flatMap(r => {
      const d = productFromRow(r)
      if (!d) return []
      keepDoc(b, d)
      return [knownDoc(b, d.key) ?? d]
    })
  } catch { return null }
}
/** On the way as it is pointed at. */
export const warmDoc = (b: BrandId, key: string) => { if (!docs.has(at(b, key))) void readDoc(b, key) }

/** A brand's page as it was read, with what is known here since. */
export const known = (b: BrandId, shop: Shop): Shop => ({
  ...shop,
  warranty: (warranties.get(b)?.rev ?? 0) > shop.warranty.rev ? warranties.get(b)! : shop.warranty,
  fabrics: (fabrics.get(b)?.rev ?? 0) > shop.fabrics.rev ? fabrics.get(b)! : shop.fabrics,
  rows: shop.rows.map(r => { const d = docs.get(at(b, r.key)); return d && d.rev > r.rev ? rowOf(d) : r }),
  series: shop.series.map(x => { const s = series.get(x.id); return s && s.rev > x.rev ? s : x }),
})
