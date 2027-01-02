import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { catalogueFor } from '../lookups/read'
import type { Product } from '../lookups/catalogue'
import { keepMedia } from '../media-keep'
import { MODEL, forget, listen, type Refused } from './scribe'
import { labelOf, mistaken, named, wordsFor, written } from './words'

/**
 * The voices that wait, listened to (2027-01-02, mig 20270109100000). The database hands them out, each once, the newest first and none past the limit
 * (`lead_voice_next`), and keeps what they say (`lead_voice_done`). Called after a delivery's files were stored, and every five minutes by
 * `/api/lead-sync`; handed their client, the service role's. Never throws: a chat goes on without the words.
 */

interface Waiting { id: number; path: string; mime: string | null; brandId: string }
interface Next { rows: Waiting[]; left: string[]; own?: string; places?: string[] }
interface Heard { id: number; label: 'ok' | 'unclear' | 'empty' | 'failed' | 'later'; words?: string; seconds?: number; usd?: number; by?: string; remoteId?: string | null }

const AT_ONCE = 4
/** What an hour costs, where ElevenLabs did not say what it took. */
const USD_AN_HOUR = 0.25
/** Not this voice's fault: nothing else is sent until the next round, and Settings says why. */
const TROUBLE: Partial<Record<Refused, 'key' | 'credits' | 'down'>> = { key: 'key', credits: 'credits', down: 'down', late: 'down' }
/** The same, as System Health knows it (job-words.ts). */
const CODE = { key: 'key-refused', credits: 'no-credit', down: 'down' } as const
type Wrong = (error: unknown) => void

async function hearOne(client: SupabaseClient, row: Waiting, words: string[], products: Product[], key: string, fetchImpl: typeof fetch): Promise<{ kept: Heard; why?: Refused }> {
  const file = await client.storage.from('lead-media').download(row.path)
  if (file.error || !file.data) return { kept: { id: row.id, label: 'failed' } }
  // Its name there says nothing of whose it is.
  const name = `voice.${/\.([a-z0-9]{1,5})$/i.exec(row.path)?.[1] ?? 'mp4'}`, blob = new Blob([file.data], { type: row.mime ?? file.data.type })
  // No answer came: it may have been charged all the same, so it is counted at what its file could come to at most.
  const most = blob.size / 1500 / 3600 * USD_AN_HOUR
  let got = await listen(blob, name, words, key, undefined, fetchImpl), usd = 0
  // A second or two of Chinese taken for Korean: once more, told that it is Chinese.
  if (got.ok && !got.remoteId && mistaken(got.words.map(w => w.text).join(''))) {
    usd = got.usd ?? got.seconds / 3600 * USD_AN_HOUR
    const again = await listen(blob, name, words, key, 'zho', fetchImpl)
    if (again.ok) got = again
  }
  if (!got.ok) return { kept: { id: row.id, label: got.why === 'voice' || got.why === 'late' ? 'failed' : 'later', usd: got.why === 'late' ? most : 0 }, why: got.why }
  const text = named(written(got.words), products), label = labelOf(text, got.sure)
  return { kept: { id: row.id, label, words: label === 'empty' ? '' : text, seconds: got.seconds, usd: Number((usd + (got.usd ?? got.seconds / 3600 * USD_AN_HOUR)).toFixed(6)), by: MODEL, remoteId: got.remoteId } }
}

/** Listens until none waits, or until `until`. How many it took. `wrong`: told what stopped it, for System Health. */
export async function hearVoices(client: SupabaseClient, until: number, fetchImpl: typeof fetch = fetch, wrong?: Wrong): Promise<number> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) { wrong?.('not-set'); return 0 }
  try {
    return await rounds(client, until, key, fetchImpl, wrong)
  } catch (e) {
    console.error('[lead-voice] stopped:', e instanceof Error ? e.name : 'unknown')
    wrong?.(e)
    return 0
  }
}

async function rounds(client: SupabaseClient, until: number, key: string, fetchImpl: typeof fetch, wrong?: Wrong): Promise<number> {
  let taken = 0
  const lists = new Map<string, Product[]>()
  do {
    const asked = await client.rpc('lead_voice_next', { p_max: AT_ONCE })
    if (asked.error) {
      console.error('lead_voice_next failed:', asked.error.code)
      wrong?.(asked.error)
      return taken
    }
    const { rows, left, own = '', places = [] } = asked.data as Next
    // What could not be deleted there the last time.
    const gone = (await Promise.all(left.map(async id => (await forget(id, key, fetchImpl) ? [id] : [])))).flat()
    if (left.length && !gone.length) wrong?.('not-deleted')
    for (const b of new Set(rows.map(r => r.brandId))) if (!lists.has(b)) { const read = await catalogueFor(client, b); lists.set(b, read.ok ? read.cat.products : []) }
    const heard = await Promise.all(rows.map(r => hearOne(client, r, wordsFor(own, places, lists.get(r.brandId)!), lists.get(r.brandId)!, key, fetchImpl)
      .catch((): { kept: Heard; why?: Refused } => ({ kept: { id: r.id, label: 'failed' } }))))
    if (!rows.length && !gone.length) return taken
    const trouble = heard.map(h => h.why && TROUBLE[h.why]).find(Boolean)
    if (trouble) wrong?.(CODE[trouble])
    const args = { p_rows: heard.map(h => h.kept), p_gone: gone, p_trouble: trouble ?? (rows.length ? '' : null) }
    // Once more where the database did not answer: what was heard has been paid for, and is nowhere else.
    for (let n = 0; n < 2; n++) {
      const kept = await client.rpc('lead_voice_done', args)
      if (!kept.error) break
      console.error('lead_voice_done failed:', kept.error.code)
      if (n) wrong?.(kept.error)
    }
    taken += rows.length
    if (!rows.length || trouble) return taken
  } while (Date.now() < until)
  return taken
}

/** After a delivery: its files are stored, then its voices listened to. */
export const keepAndHear = (client: SupabaseClient): Promise<number> => keepMedia(client).then(() => hearVoices(client, Date.now() + 10_000))
