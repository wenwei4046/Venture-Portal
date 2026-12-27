/**
 * The 2990 POS reads its product stories — `GET /api/pos/v1/stories` (2026-12-27, docs/pos-sync/contract.md): what a question says,
 * and what the answer is. Which stories, and what of each a customer may read, is the database's (`pos_stories_read`, mig
 * 20261227223000). Pure.
 */

/** Where the photos of a story written here are: the POS's media route passes them through. */
export const MEDIA_BASE = 'https://cdn.houzsventure.com/product-stories'

const VERSION = /^[0-9a-f]{32}$/
const MODEL = /^[A-Za-z0-9_-]{1,64}$/
/** As many products as the POS may name. */
const NAMED = 500

export interface StoriesAsked {
  /** The answer that was PUT IN there: naming it says so. null: none is named — a look by hand, or the first question. */
  have: string | null
  /** The products for which another story than ours stands there. */
  not: string[]
}
export function askedOf(url: string, headers: Headers): StoriesAsked {
  const tag = (headers.get('if-none-match') ?? '').trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1')
  const not = (new URL(url).searchParams.get('not') ?? '').split(',').map(x => x.trim()).filter(x => MODEL.test(x))
  return { have: VERSION.test(tag) ? tag : null, not: [...new Set(not)].slice(0, NAMED) }
}

export type StoriesAnswer =
  | { status: 200; version: string; body: { version: string; mediaBase: string; stories: unknown[]; gone: string[] } }
  | { status: 304; version: string }
  /** Held off here: the POS keeps what it has. */
  | { status: 503 }
/** What the database answered, as it is sent; null: nothing that can be sent. */
export function answerOf(data: unknown): StoriesAnswer | null {
  const a = (data ?? {}) as Record<string, unknown>
  if (a.off === true) return { status: 503 }
  if (typeof a.version !== 'string' || !VERSION.test(a.version)) return null
  if (a.same === true) return { status: 304, version: a.version }
  if (!Array.isArray(a.stories) || !Array.isArray(a.gone)) return null
  return { status: 200, version: a.version, body: { version: a.version, mediaBase: MEDIA_BASE, stories: a.stories, gone: a.gone.filter((x): x is string => typeof x === 'string') } }
}
