import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { mediaKind } from '../inbox'
import { pictureOf, type Picture } from './picture'
import { seenOf, type Seen } from './see'
import type { Stop } from './why'

/**
 * The photos of a real chat (2027-01-02, PR 5 of the AI Agent's plan). NOTHING CALLS THIS YET: the Inbox's drafts and the AI answering a chat are as
 * they were, until the step that is taken with Customer Service. Then a reply asks `photosOf` first and hands what it gets to the same loop as the
 * Test chat (`answerTurn`: `photos`), and `keepNotes` keeps what the loop saw. A photo that has its note is never looked at again.
 */
/** The newest three of a chat: of five that came at once, and of all that came before. */
export const PHOTOS_MAX = 3
/** A photo is stored some seconds after its message: waited for this long, then a person takes over. */
export const WAIT_MS = 12_000
const EVERY_MS = 2_000

/** `due`: it came since somebody of ours, or the AI, last wrote. */
interface Row { id: number; body: string; path: string | null; mime: string | null; due: boolean; note: unknown }
export type ChatPhotos = {
  ok: true
  /** What earlier photos show, by their message. */
  notes: Map<number, Seen>
  /** Those to look at now, oldest first: their messages, and the files in the same order. */
  ids: number[]
  pictures: Picture[]
} | { ok: false; why: Stop }

export async function photosOf(db: SupabaseClient, contactId: string, clock: { now: () => number; wait: (ms: number) => Promise<void> } = { now: Date.now, wait: ms => new Promise(done => setTimeout(done, ms)) }): Promise<ChatPhotos> {
  const until = clock.now() + WAIT_MS
  for (;;) {
    const { data, error } = await db.rpc('lead_photos', { p_contact: contactId })
    if (error) {
      console.error('[lead-ai] a chat’s photos could not be read', error.code)
      return { ok: false, why: 'late' }
    }
    const rows = (data ?? []) as Row[], of = (kind: string) => rows.filter(r => mediaKind(r.mime, r.body) === kind)
    // Understanding a video is the voice and video plan's: until then somebody looks at it.
    if (of('video').some(r => r.due)) return { ok: false, why: 'video' }
    const notes = new Map(of('image').flatMap(r => { const note = seenOf(r.note); return note ? [[r.id, note] as const] : [] }))
    // An old one that was never stored never will be: only a new one is waited for.
    const wanted = of('image').slice(-PHOTOS_MAX).filter(r => !notes.has(r.id) && (r.path || r.due))
    if (wanted.some(r => !r.path)) {
      if (clock.now() + EVERY_MS > until) return { ok: false, why: 'late' }
      await clock.wait(EVERY_MS)
      continue
    }
    const files = await Promise.all(wanted.map(async r => {
      const got = await db.storage.from('lead-media').download(r.path!)
      return got.error || !got.data ? null : new Uint8Array(await got.data.arrayBuffer())
    }))
    if (files.some(f => !f)) return { ok: false, why: 'late' }
    // One that Claude cannot open, as an iPhone's HEIC, is as good as unclear: another is asked for.
    const read = wanted.map((r, i) => ({ id: r.id, picture: pictureOf(files[i]!) }))
    for (const r of read) if (!r.picture) notes.set(r.id, { shows: 'unclear', name: '', words: '' })
    const ready = read.flatMap(r => (r.picture ? [{ id: r.id, picture: r.picture }] : []))
    return { ok: true, notes, ids: ready.map(r => r.id), pictures: ready.map(r => r.picture) }
  }
}

/** What the loop saw, kept for every reply after this one. A note that could not be kept is only paid for again. */
export async function keepNotes(db: SupabaseClient, contactId: string, ids: number[], seen: Seen[], model: string): Promise<void> {
  const rows = ids.flatMap((id, i) => (seen[i] ? [{ id, ...seen[i] }] : []))
  if (!rows.length) return
  const { error } = await db.rpc('lead_photos_seen', { p_contact: contactId, p_rows: rows, p_by: model })
  if (error) console.error('[lead-ai] what a photo shows was not kept', error.code)
}
