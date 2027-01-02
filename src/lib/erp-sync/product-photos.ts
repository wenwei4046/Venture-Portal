/**
 * The photos of 2990's products, for the Houzs ERP — `GET /api/erp/v1/product-photos`, then a `GET …/<photoId>` of each one it does not have yet, contract §17 (2027-01-02).
 * The one part of the feed the ERP asks for instead of sending: Marketing puts a product's photo up, the ERP fetches it once a minute, and the 2990 POS shows it from there.
 * Which photo each product has, and what the ERP was told of it, is the database's (`erp_pos_photos_asked`, mig 20270109100000). Pure.
 */

const VERSION = /^[0-9a-f]{32}$/
const MODEL = /^[A-Za-z0-9_-]{1,64}$/
/** As many products as the ERP may name. */
const NAMED = 500

export interface PhotosAsked {
  /** The list that was put in there: naming it says so. null: none is named — a look by hand, or the first question. */
  have: string | null
  /** The products whose photo it could not put in. */
  not: string[]
}
/** All of it stands in the address: a tag would not get past Vercel's own door (pos-sync/read.ts). */
export function askedOf(url: string): PhotosAsked {
  const q = new URL(url).searchParams
  const have = q.get('have') ?? ''
  const not = (q.get('not') ?? '').split(',').map(x => x.trim()).filter(x => MODEL.test(x))
  return { have: VERSION.test(have) ? have : null, not: [...new Set(not)].slice(0, NAMED) }
}

/** `photoId` null: it has none any more. A product that is not listed stays as it is there. */
export interface ProductPhoto { modelId: string; photoId: string | null; mime: string | null; bytes: number | null }
export type PhotosAnswer =
  | { status: 200; body: { version: string; same: true } | { version: string; photos: ProductPhoto[] } }
  /** Held off here: the ERP keeps what it has. */
  | { status: 503 }
const words = (v: unknown) => (typeof v === 'string' && v ? v : null)
/** What the database answered, as it is sent; null: nothing that can be sent. */
export function answerOf(data: unknown): PhotosAnswer | null {
  const a = (data ?? {}) as Record<string, unknown>
  if (a.off === true) return { status: 503 }
  if (typeof a.version !== 'string' || !VERSION.test(a.version)) return null
  if (a.same === true) return { status: 200, body: { version: a.version, same: true } }
  if (!Array.isArray(a.photos)) return null
  const photos = a.photos.map((p: Record<string, unknown>): ProductPhoto => ({ modelId: words(p?.modelId) ?? '', photoId: words(p?.photoId), mime: words(p?.mime), bytes: typeof p?.bytes === 'number' ? p.bytes : null }))
  // One that is not whole takes the list with it: half a list, kept as if it were all, would never be asked for again.
  return photos.every(p => MODEL.test(p.modelId)) ? { status: 200, body: { version: a.version, photos } } : null
}
