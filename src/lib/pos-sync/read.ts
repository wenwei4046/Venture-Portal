/**
 * The 2990 POS reads its products — `GET /api/pos/v1/products` (2026-12-27, docs/pos-sync/contract.md): what a question says, and what
 * the answer is. Which products, and what of each a customer may read — its spec, its story, its kind and series, never a price —, is the
 * database's (`pos_products_asked`, migs 20261227223000 and 20270101220000). Pure.
 */

/** Where the photos of a story written here are: the POS's media route passes them through. */
export const MEDIA_BASE = 'https://cdn.houzsventure.com/product-stories'

const VERSION = /^[0-9a-f]{32}$/
const MODEL = /^[A-Za-z0-9_-]{1,64}$/
/** As many products as the POS may name. */
const NAMED = 500

export interface ProductsAsked {
  /** The answer that was PUT IN there: naming it says so. null: none is named — a look by hand, or the first question. */
  have: string | null
  /** The products it could not put in. */
  not: string[]
  /** It can show a product told by its homes alone (2027-01-01). */
  homes: boolean
}
/** All of it stands in the address. Vercel answers a question whose tag (`If-None-Match`) is the answer's with 304 at its own door, and hands
 * it on without the tag: the version said in it alone was never heard here (2 January 2027). */
export function askedOf(url: string): ProductsAsked {
  const q = new URL(url).searchParams
  const have = q.get('have') ?? ''
  const not = (q.get('not') ?? '').split(',').map(x => x.trim()).filter(x => MODEL.test(x))
  return { have: VERSION.test(have) ? have : null, not: [...new Set(not)].slice(0, NAMED), homes: q.get('homes') === '1' }
}

export type ProductsAnswer =
  | { status: 200; version: string; body: { version: string; mediaBase: string; series: unknown[]; products: unknown[]; gone: string[] } }
  | { status: 304; version: string }
  /** Held off here: the POS keeps what it has. */
  | { status: 503 }
/** What the database answered, as it is sent; null: nothing that can be sent. */
export function answerOf(data: unknown): ProductsAnswer | null {
  const a = (data ?? {}) as Record<string, unknown>
  if (a.off === true) return { status: 503 }
  if (typeof a.version !== 'string' || !VERSION.test(a.version)) return null
  if (a.same === true) return { status: 304, version: a.version }
  if (!Array.isArray(a.series) || !Array.isArray(a.products) || !Array.isArray(a.gone)) return null
  return {
    status: 200, version: a.version,
    body: { version: a.version, mediaBase: MEDIA_BASE, series: a.series, products: a.products, gone: a.gone.filter((x): x is string => typeof x === 'string') },
  }
}
