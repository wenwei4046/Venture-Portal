import type { SupabaseClient } from '@supabase/supabase-js'
import { isText, libraryPath, smallPaths } from '@/lib/marketing/library'
import { prepareMktFiles, type LibNew } from '@/lib/marketing/library-actions'
import type { UploadPlan } from '@/lib/storage/server'
import { createClient } from '@/lib/supabase/client'
import { looksOf } from './looks'

// Bytes on their way into the Library: one question for all of them, then each straight to R2, a few at a time; beside them
// the small pictures made of them meanwhile (looks.ts). What comes out is ready to be filed — in a folder here
// (sending.ts), or by the task it answers (components/mkt/task/useWork.ts). Nothing is filed here.

/** How many go at once: the bytes, and the small pictures. */
const AT_ONCE = 4
const MAKING = 3

/** A file that has arrived: what goes with it as it is filed. */
export interface Brought extends LibNew { path: string }
export type Outcome = { ok: true; file: Brought } | { ok: false; reason: string }

interface Going { path: string; body: Blob; type: string; part?: (n: number) => void }

/** Runs the work a few at a time, in its order. */
async function few<T>(list: readonly T[], most: number, one: (x: T, i: number) => Promise<void>) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(most, list.length) }, async () => {
    for (let i = next++; i < list.length; i = next++) await one(list[i], i)
  }))
}

/** One file's bytes along the link made for them, saying how far they are. */
function put(plan: Extract<UploadPlan, { backend: 'r2' }>, x: Going): Promise<boolean> {
  return new Promise(done => {
    const r = new XMLHttpRequest()
    r.open('PUT', plan.url)
    for (const [k, v] of Object.entries(plan.headers)) r.setRequestHeader(k, v)
    r.upload.onprogress = e => { if (e.lengthComputable && e.total) x.part?.(e.loaded / e.total) }
    r.onload = () => done(r.status >= 200 && r.status < 300)
    r.onerror = r.ontimeout = r.onabort = () => done(false)
    r.send(x.body)
  })
}

const CUT = 'It could not be sent. Check the connection and try again.'

/** Sends these: null where one arrived, else why it did not. */
async function sendAll(list: readonly Going[]): Promise<(string | null)[]> {
  if (!list.length) return []
  const answer = await prepareMktFiles(list.map(x => ({ path: x.path, size: x.body.size, type: x.type }))).catch(() => ({ ok: false as const, reason: CUT }))
  if (!answer.ok) return list.map(() => answer.reason)
  const out: (string | null)[] = list.map(() => CUT)
  const storage = () => (createClient() as unknown as SupabaseClient).storage.from('marketing')
  await few(list, AT_ONCE, async (x, i) => {
    const plan = answer.plans[i]
    if (!plan) return
    if (!plan.ok) { out[i] = plan.message; return }
    if (plan.backend === 'supabase') {
      const { error } = await storage().upload(x.path, x.body, { contentType: x.type })
      out[i] = error ? error.message : null
      return
    }
    out[i] = (await put(plan, x)) ? null : CUT
    // Its row goes again, where it is still this person's to take off; the hourly sweep takes what stays.
    if (out[i]) void storage().remove([x.path]).catch(() => undefined)
  })
  return out
}

const typeOf = (f: Blob, name = '') => f.type || (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream')

/**
 * Files from the disk into the bucket: each with its own answer, in the order given. `part` hears how far each is (0–1), and
 * `drawn` its small picture the moment there is one.
 */
export async function bring(files: readonly File[], hear: { part?: (i: number, n: number) => void; drawn?: (i: number, picture: Blob) => void } = {}): Promise<Outcome[]> {
  const paths = files.map(f => libraryPath(f.name, crypto.randomUUID()))
  const bytes = sendAll(files.map((f, i) => ({ path: paths[i], body: f, type: typeOf(f, f.name), part: n => hear.part?.(i, n) })))
  // Beside the bytes, not after them.
  const small = (async () => {
    const made = await Promise.all(files.map(() => null as Awaited<ReturnType<typeof looksOf>> | null))
    await few(files, MAKING, async (f, i) => {
      made[i] = await looksOf(f)
      const picture = made[i]?.preview
      if (picture) hear.drawn?.(i, picture)
    })
    const going: (Going & { i: number; as: 'preview' | 'look' })[] = made.flatMap((m, i) => {
      const at = smallPaths(paths[i], m?.cut)
      return (['preview', 'look'] as const).flatMap(as => (m?.[as] ? [{ i, as, path: at[as], body: m[as], type: m[as].type }] : []))
    })
    const said = await sendAll(going)
    const got = files.map((_, i) => ({ preview: null as string | null, look: null as string | null, shape: made[i]?.shape ?? null }))
    going.forEach((x, n) => { if (!said[n]) got[x.i][x.as] = x.path })
    return got
  })().catch(() => files.map(() => ({ preview: null, look: null, shape: null })))
  const words = Promise.all(files.map(f => (isText(f) && f.size < 2_000_000 ? f.text().then(t => t.trim().slice(0, 4000) || null, () => null) : null)))
  const [sent, looks, texts] = await Promise.all([bytes, small, words])
  return files.map((f, i) => (sent[i] ? { ok: false, reason: sent[i]! } : { ok: true, file: { name: f.name, path: paths[i], ...looks[i], text: texts[i] } }))
}

/** One picture for a company's page — its logo, its background — under brand/. Null: it did not arrive. */
export async function bringDress(blob: Blob, path: string): Promise<string | null> {
  const [said] = await sendAll([{ path, body: blob, type: blob.type }])
  return said ? null : path
}
