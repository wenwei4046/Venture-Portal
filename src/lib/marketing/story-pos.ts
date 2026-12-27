// A product's story as the 2990 POS shows one (Marketing View v2, 2026-12-27 — note 15; docs/pos-sync/contract.md): its
// `publicStory`, what a customer reads on the tablet. NOTHING USES THIS YET. Step 1 only writes stories here, the POS stays the
// master of what is on its tablets; publishing to it is step 2, and the owner's word (note 20, question 2). It stands here,
// tested, so that what this page keeps never drifts from what the POS can take. Pure.

import type { StoryContent, StoryHome, StoryItem as PosItem, StoryMedia } from '@/lib/pos-sync/stories'
import { homesOf, isFilm, shotBy, told, type ProductDoc, type Shot } from './stories'

/** What the POS names a file of its own: `product-stories/<uuid>.<ending>`. */
const KEY = /^product-stories\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|mov|webm)$/
/** The POS's own name of a photo: the one it came with, or the one its copy was given when it was sent there (`sent`). A photo
 * the POS has no copy of is not in the story: a tablet cannot open Marketing's bucket. */
export type Keyed = (f: Shot) => string | null
export const posKeys = (sent: Readonly<Record<string, string>> = {}): Keyed => f => { const k = f.pos ?? sent[f.id]; return k && KEY.test(k) ? k : null }

const media = (f: Shot | null, key: Keyed): StoryMedia | null => {
  const k = f && key(f)
  return k ? { key: k, kind: isFilm(f) ? 'video' : 'image' } : null
}

/** The story with nothing but what the POS shows: items that say something, homes with a yes, no draft, nobody's name. How the
 * long page is laid out is the portal's alone (the POS's feed carries none of it). */
export function publicStory(d: ProductDoc, key: Keyed = posKeys()): StoryContent {
  const items = told(d).map((x): PosItem => ({
    name: x.name.trim(), h: x.h.trim(), t: x.t.trim(), f: x.f.trim(), b1: x.two ? x.b1.trim() : '', b2: x.two ? x.b2.trim() : '',
    m: media(shotBy(d, x.m), key), p1: x.two ? media(shotBy(d, x.p1), key) : null,
  }))
  const homes = homesOf(d).flatMap((h): StoryHome[] => { const photo = media(h, key); return photo ? [{ area: h.area.trim(), lay: h.lay.trim(), say: h.say.trim(), photo }] : [] })
  return { hero: media(shotBy(d, d.hero), key), items, homes }
}
/** The photos the POS has no copy of yet: what step 2 sends it first. */
export const toSend = (d: ProductDoc, key: Keyed = posKeys()): Shot[] => {
  const used = new Set([d.hero, ...told(d).flatMap(x => [x.m, x.two ? x.p1 : null])])
  return [...d.photos.filter(f => used.has(f.id)), ...homesOf(d)].filter(f => !key(f))
}
