import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'

// Pictures read into a canvas, and sent (Marketing View v2, note 03): the drawing in the frame, the photo for the chat, a
// model's eight sides.

const kept = new Map<string, Promise<ImageBitmap | null>>()
/** One a canvas may read and give out again: a file of the bucket is fetched afresh, because R2 answers a link an <img> loaded
 * before without the headers a canvas asks for. Null when it cannot be had. */
export function bitmap(src: string): Promise<ImageBitmap | null> {
  const had = kept.get(src)
  if (had) return had
  const p = fetch(src, src.startsWith('/files/') ? { cache: 'no-store' } : undefined)
    .then(async r => (r.ok ? createImageBitmap(await r.blob()) : null))
    .catch(() => null)
  kept.set(src, p)
  void p.then(b => { if (!b) kept.delete(src) })
  return p
}

/** A canvas as a file: WebP, or PNG where the browser makes none. */
export const blobOf = (c: HTMLCanvasElement, quality = 0.9) => new Promise<Blob | null>(done => c.toBlob(done, 'image/webp', quality))

/** Sent to the bucket, where Marketing sees it (`space/`) or its owner alone (`mine/`): the path, or why not. */
export async function put(where: 'space' | 'mine', name: string, file: Blob, type = file.type): Promise<{ path: string } | { why: string }> {
  const path = `${where}/${crypto.randomUUID()}/${name}`
  try {
    const { error } = await (createClient() as unknown as SupabaseClient).storage.from('marketing').upload(path, file, { contentType: type })
    return error ? { why: error.message || 'The file could not be sent. Check the connection and try again.' } : { path }
  } catch {
    return { why: 'The file could not be sent. Check the connection and try again.' }
  }
}
/** Taken back: nothing names it. */
export const takeBack = (paths: string[]) => (createClient() as unknown as SupabaseClient).storage.from('marketing').remove(paths).catch(() => undefined)
export const pictureName = (stem: string, b: Blob) => `${stem}.${b.type === 'image/webp' ? 'webp' : 'png'}`
