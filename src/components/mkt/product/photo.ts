import type { SupabaseClient } from '@supabase/supabase-js'
import { LIB_MAX_BYTES, type LibFile } from '@/lib/marketing/library'
import { isFilm, productPath, type Shot } from '@/lib/marketing/stories'
import { fileRoute } from '@/lib/storage/browser'
import { createClient } from '@/lib/supabase/client'
import { smallPicture } from '../campaign/photo'

// A product's photos on their way (note 15): the original and a small picture of it go straight to the bucket, under
// product/<its id>/, before the product names them. A list draws the small one; what customers see draws the photo itself.

/** Where a photo is: its own in the bucket, or the POS's public address. `small`: the picture a list draws. */
export function srcOf(f: Pick<Shot, 'path' | 'preview' | 'url'> | null | undefined, small = false): string | null {
  if (!f) return null
  const path = small ? f.preview ?? f.path : f.path
  return path ? fileRoute('marketing', path) : f.url ?? null
}
/** What a tile draws of a photo or a film: a film's first moments where they were kept, else its sign. */
export const tileSrc = (f: Shot): string | null => (isFilm(f) ? (f.preview ? fileRoute('marketing', f.preview) : null) : srcOf(f, true))

const DRAWN = /^image\/(jpeg|png|gif|webp|avif|svg\+xml|bmp)$/
/** What a tablet of the POS's shows: its stories hold no other file (`mkt_product_tablet`). */
const PHOTOS = ['image/jpeg', 'image/png', 'image/webp']
const FILMS = ['video/mp4', 'video/quicktime', 'video/webm']
/** What is asked for, as a file field asks. */
export const takes = (films: boolean, tablets: boolean) => (tablets ? [...PHOTOS, ...(films ? FILMS : [])].join(',') : films ? 'image/*,video/*' : 'image/*')
const bucket = () => (createClient() as unknown as SupabaseClient).storage.from('marketing')

/** A picture the browser cannot draw (HEIC), or a file no tablet shows, is no use on a page: said, and left out. */
function drawn(f: { name: string }, mime: string, films: boolean, tablets: boolean, say: (words: string) => void) {
  if (tablets ? PHOTOS.includes(mime) || (films && FILMS.includes(mime)) : DRAWN.test(mime) || (films && mime.startsWith('video/'))) return true
  say(tablets ? `The tablets cannot show ${f.name}: ${films ? 'JPG, PNG, WebP, MP4, MOV or WebM' : 'JPG, PNG or WebP'}` : `${f.name} is not a ${films ? 'photo or a video' : 'photo'} a browser can draw`)
  return false
}
/** Files of the Library's as its photos: named, never copied. */
export const shotsOf = (files: readonly LibFile[], say: (words: string) => void, films = true, tablets = false): Shot[] =>
  files.filter(f => f.path && drawn(f, f.mime, films, tablets, say)).map(f => ({ id: crypto.randomUUID(), lib: f.id, path: f.path!, ...(f.preview ? { preview: f.preview } : {}), name: f.name, mime: f.mime, size: f.size }))

/** Sends them, a few at a time; what could not go is said. */
export async function sendPhotos(files: readonly File[], say: (words: string) => void, films = true, tablets = false): Promise<Shot[]> {
  const fit = files.filter(f => {
    if (f.size > LIB_MAX_BYTES) say(`${f.name} is over 2 GB`)
    else return drawn(f, f.type, films, tablets, say) && f.size > 0
    return false
  })
  const out: (Shot | null)[] = fit.map(() => null)
  let next = 0
  const send = async () => {
    for (let i = next++; i < fit.length; i = next++) {
      const f = fit[i]
      const id = crypto.randomUUID()
      const path = productPath(f.name, id)
      const db = bucket()
      const put = await db.upload(path, f, { contentType: f.type }).catch(() => ({ error: { message: '' } }))
      if (put.error) { say(put.error.message || `${f.name} could not be uploaded`); continue }
      const small = await smallPicture(f).catch(() => null)
      const preview = `product/${id}/small.jpg`
      const kept = small && path !== preview && !(await db.upload(preview, small, { contentType: 'image/jpeg' }).catch(() => ({ error: true }))).error
      out[i] = { id, path, ...(kept ? { preview } : {}), name: f.name, mime: f.type, size: f.size }
    }
  }
  await Promise.all([send(), send(), send()])
  return out.filter((x): x is Shot => !!x)
}
