import type { FabricBook, Fabrics } from '@/lib/marketing/fabrics'
import { shortSeries, type BrandId, type ProductDoc, type Series, type Warranties } from '@/lib/marketing/stories'
import { saveMktFabrics, saveMktProduct, saveMktSeries, saveMktWarranty } from '@/lib/marketing/story-actions'
import {
  fabricClashes, fabricPatch, rebaseFabrics,
  productClashes, productFields, productPatch, rebaseProduct, rebaseSeries, rebaseWarranty, seriesClashes, seriesFields, seriesPatch, warrantyClashes, warrantyPatch, withoutPhotos,
  type ProductFields, type ProductPatch, type SeriesFields, type SeriesPatch, type WarrantyFields,
} from '@/lib/marketing/story-edit'
import { keepDoc, keepFabrics, keepSeries, keepWarranty } from './store'
import type { Book } from './useKept'

// A product, a series and a brand's warranties as useKept.ts keeps them: how each is read, compared and sent.

/** What is typed or sent up waits on the screen to be put right; a pick that is not taken goes back to what it was, as the one photo its POS shows does. */
const TYPED: readonly string[] = ['name', 'items', 'secs', 'rows', 'photos', 'homes']
/** A pick, as it was; published goes with what it was published at. */
const picked = (part: string, d: ProductDoc): Partial<ProductFields> => {
  const was = productFields(d)
  return part === 'live' ? { live: was.live, said: was.said } : { [part]: was[part as keyof ProductFields] }
}
const products = (b: BrandId): Book<ProductDoc, ProductFields, ProductPatch> => ({
  id: d => `product:${b}:${d.key}`,
  rev: d => d.rev,
  name: (d, now) => now.name || d.name,
  fields: productFields,
  patch: (d, now) => productPatch(productFields(d), now),
  rebase: rebaseProduct,
  clashes: productClashes,
  back: (part, d, now, lost) => (!lost || part === 'posPhoto' ? (TYPED.includes(part) ? null : picked(part, d))
    : part === 'homes' ? { homes: now.homes.filter(h => h.id !== lost) } : withoutPhotos(now, [lost])),
  // With the POS's story as it was read: the first word written here starts from that one.
  save: (d, patch, leaving) => saveMktProduct(b, d.key, d.rev, patch, d.pos?.seen ?? null, leaving),
  keep: d => keepDoc(b, d),
})
const series = (b: BrandId): Book<Series, SeriesFields, SeriesPatch> => ({
  id: s => `series:${s.id}`,
  rev: s => s.rev,
  name: (_, now) => shortSeries(now.name),
  fields: seriesFields,
  patch: seriesPatch,
  rebase: rebaseSeries,
  clashes: seriesClashes,
  save: async (s, patch) => { const r = await saveMktSeries(b, s.id, s.rev, patch); return r.ok ? { ok: true, doc: r.series } : r },
  keep: s => { if (s.rev > 0) keepSeries(s) },
})
const warranty = (b: BrandId): Book<Warranties, WarrantyFields, WarrantyFields> => ({
  id: () => `warranty:${b}`,
  rev: w => w.rev,
  name: () => 'Default warranty',
  fields: w => w.of,
  patch: (w, now) => warrantyPatch(w.of, now),
  rebase: rebaseWarranty,
  clashes: warrantyClashes,
  save: async (w, patch) => { const r = await saveMktWarranty(b, w.rev, patch); return r.ok ? { ok: true, doc: r.warranty } : r },
  keep: w => keepWarranty(b, w),
})
const fabrics = (b: BrandId): Book<Fabrics, FabricBook, FabricBook> => ({
  id: () => `fabrics:${b}`,
  rev: w => w.rev,
  name: () => 'Fabrics',
  fields: w => w.of,
  patch: (w, now) => fabricPatch(w.of, now),
  rebase: rebaseFabrics,
  clashes: fabricClashes,
  save: async (w, patch) => { const r = await saveMktFabrics(b, w.rev, patch); return r.ok ? { ok: true, doc: r.fabrics } : r },
  keep: w => keepFabrics(b, w),
})
export const FABRIC_BOOK: Record<BrandId, Book<Fabrics, FabricBook, FabricBook>> = { 2990: fabrics('2990'), carres: fabrics('carres') }
export const PRODUCT_BOOK: Record<BrandId, Book<ProductDoc, ProductFields, ProductPatch>> = { 2990: products('2990'), carres: products('carres') }
export const SERIES_BOOK: Record<BrandId, Book<Series, SeriesFields, SeriesPatch>> = { 2990: series('2990'), carres: series('carres') }
export const WARRANTY_BOOK: Record<BrandId, Book<Warranties, WarrantyFields, WarrantyFields>> = { 2990: warranty('2990'), carres: warranty('carres') }
