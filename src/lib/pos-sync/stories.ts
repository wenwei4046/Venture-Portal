/**
 * The 2990 POS's product stories — `POST /api/pos/v1/product-stories` (2026-12-24, docs/pos-sync/contract.md).
 *
 * What Marketing wrote about each model, as a CUSTOMER sees it: the POS's own `publicStory` — no draft, no staff name, no
 * consent record, no home without the owner's consent. The sender leaves those out and so does this module, which rebuilds
 * every story from the names below: a field the POS adds later does not reach the portal by accident.
 */

import { createHash, timingSafeEqual } from 'node:crypto'
import { isRow, type Row } from '@/lib/erp-sync/contract'

export const STORIES_MAX = 1_000
/** The smallest key accepted: the sender's is 64 hex characters. */
const KEY_MIN = 32

/** Constant-time, against the hash the portal keeps: the key itself is only in the POS database's Vault. */
export function keyMatchesHash(provided: string, sha256Hex: string): boolean {
  if (provided.length < KEY_MIN || !/^[0-9a-f]{64}$/.test(sha256Hex)) return false
  return timingSafeEqual(createHash('sha256').update(provided, 'utf8').digest(), Buffer.from(sha256Hex, 'hex'))
}

export interface StoryMedia { key: string; kind: 'image' | 'video' }
export interface StoryItem { name: string; h: string; t: string; f: string; b1: string; b2: string; m: StoryMedia | null; p1: StoryMedia | null }
export interface StoryHome { area: string; lay: string; say: string; photo: StoryMedia }
export interface StoryContent { hero: StoryMedia | null; items: StoryItem[]; homes: StoryHome[] }

const KEY_RE = /^product-stories\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|mov|webm)$/
const str = (v: unknown, max = 20_000): string => (typeof v === 'string' ? v.slice(0, max) : '')
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : [])
const media = (v: unknown): StoryMedia | null =>
  isRow(v) && typeof v.key === 'string' && KEY_RE.test(v.key) ? { key: v.key, kind: v.kind === 'video' ? 'video' : 'image' } : null

export function customerContent(raw: Row): StoryContent {
  return {
    hero: media(raw.hero),
    items: rows(raw.items).map((x) => ({
      name: str(x.name, 200), h: str(x.h, 200), t: str(x.t), f: str(x.f), m: media(x.m),
      // Back to one position, an item keeps the names and the photo of its other one there: no customer sees them.
      ...(x.two === false ? { b1: '', b2: '', p1: null } : { b1: str(x.b1, 200), b2: str(x.b2, 200), p1: media(x.p1) }),
    })).filter((x) => x.name.trim() && x.t.trim()),
    homes: raw.homesOn === false ? [] : rows(raw.homes).flatMap((h) => {
      const photo = media(h.photo)
      return h.ok === true && photo ? [{ area: str(h.area, 200), lay: str(h.lay, 200), say: str(h.say, 1000), photo }] : []
    }),
  }
}

export interface StoryDelivery { snapshotAt: string; mediaBase: string | null; stories: Row[] }
export type StoryParse = { ok: true; delivery: StoryDelivery; unreadable: number } | { ok: false; error: string }

export function parseStoryDelivery(body: unknown): StoryParse {
  if (!isRow(body)) return { ok: false, error: 'a story delivery is one JSON object' }
  if (typeof body.snapshotAt !== 'string' || Number.isNaN(Date.parse(body.snapshotAt))) return { ok: false, error: 'snapshotAt must be a time' }
  if (!Array.isArray(body.stories)) return { ok: false, error: 'stories must be a list' }
  if (body.stories.length > STORIES_MAX) return { ok: false, error: `at most ${STORIES_MAX.toLocaleString('en')} stories in one delivery` }
  let unreadable = 0
  const stories: Row[] = []
  for (const s of body.stories) {
    if (!isRow(s) || !str(s.id).trim() || !str(s.modelId).trim() || !isRow(s.content)) { unreadable++; continue }
    if (s.content.draft === true) continue
    stories.push({
      id: s.id, modelId: s.modelId, modelName: str(s.modelName, 200), category: str(s.category, 60), series: s.series ?? null,
      price: s.price ?? null, updatedAt: s.updatedAt ?? null, content: customerContent(s.content),
    })
  }
  return {
    ok: true, unreadable,
    delivery: { snapshotAt: body.snapshotAt, mediaBase: typeof body.mediaBase === 'string' && /^https:\/\//.test(body.mediaBase) ? body.mediaBase.replace(/\/+$/, '') : null, stories },
  }
}
