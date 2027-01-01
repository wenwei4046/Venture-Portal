// A product's photos and videos in a chat (2027-01-02): which of them arrive. The AI's look-up hands out those alone, and Marketing's Photos tab says
// of the others that they are too large. Pure.

import { isFilm, type Shot } from '@/lib/marketing/stories'
import type { Media } from './list'

/** What Messenger and Instagram both take (checked with Meta, 2027-01-01). */
const PHOTO_MAX = 8_000_000, FILM_MAX = 25_000_000
/** As small as it must be to arrive; null where it would not. */
export function fileOf(f: Shot): Pick<Media, 'path' | 'url' | 'mime' | 'small'> | null {
  const small = f.preview ? { small: f.preview } : {}
  if (isFilm(f)) return f.size && f.size <= FILM_MAX ? { mime: f.mime, ...(f.path ? { path: f.path } : { url: f.url }), ...small } : null
  if (f.path) return (f.size ?? 0) <= PHOTO_MAX ? { mime: f.mime, path: f.path, ...small } : f.preview ? { mime: 'image/jpeg', path: f.preview, ...small } : null
  return f.url ? { mime: f.mime, url: f.url } : null
}
/** "Over 25 MB": what keeps it out of a chat; '' for one that arrives, or whose size nobody knows. */
export const tooLarge = (f: Shot): string => (!f.size || fileOf(f) ? '' : isFilm(f) ? 'Over 25 MB' : 'Over 8 MB')
