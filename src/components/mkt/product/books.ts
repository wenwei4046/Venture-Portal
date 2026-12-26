import { shortSeries, type BrandId, type ProductDoc, type Series } from '@/lib/marketing/stories'
import { saveMktProduct, saveMktSeries } from '@/lib/marketing/story-actions'
import {
  productClashes, productFields, productPatch, rebaseProduct, rebaseSeries, seriesClashes, seriesFields, seriesPatch,
  type ProductFields, type ProductPatch, type SeriesFields, type SeriesPatch,
} from '@/lib/marketing/story-edit'
import { keepDoc, keepSeries } from './store'
import type { Book } from './useKept'

// A product and a series as useKept.ts keeps them: how each is read, compared and sent.

const products = (b: BrandId): Book<ProductDoc, ProductFields, ProductPatch> => ({
  id: d => `product:${b}:${d.key}`,
  rev: d => d.rev,
  name: (d, now) => now.name || d.name,
  fields: productFields,
  patch: (d, now) => productPatch(productFields(d), now),
  rebase: rebaseProduct,
  clashes: productClashes,
  // Not written here yet: on the POS's story as it was read.
  save: (d, patch, leaving) => saveMktProduct(b, d.key, d.rev, patch, d.here ? null : d.pos?.seen ?? null, leaving),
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
export const PRODUCT_BOOK: Record<BrandId, Book<ProductDoc, ProductFields, ProductPatch>> = { 2990: products('2990'), carres: products('carres') }
export const SERIES_BOOK: Record<BrandId, Book<Series, SeriesFields, SeriesPatch>> = { 2990: series('2990'), carres: series('carres') }
