import type { SupabaseClient } from '@supabase/supabase-js'
import type { MadeHome } from '@/lib/marketing/delivery-actions'
import { createClient } from '@/lib/supabase/client'

// The version of a photo customers see (2027-01-01 — Loo): made once, in the browser, as *Use* is pressed — and of a photo Marketing brings itself, as it comes in. At most
// 2000 px, nothing of what a phone hides in a photo (where it was taken, for one), the 2990s logo at its foot. What can be seen on it is Marketing's to see to: no program looks
// it over. It is called home.jpg, which is the only file the database lets be in use. The driver's own photo stays as it is.

/** `why`: what comes after "KABBIN, photo 2, is not in use:" or "sofa.jpg is not added:". */
export type Made = { ok: true; home: MadeHome } | { ok: false; why: string }

/** Our own logo, white: an address on this page. Not here yet (TODOS.md): until it is, the versions are made without. */
const LOGO: string | null = null
/** The longest side of what customers see, and of its small picture. */
const MOST = 2000
const SMALL = 640

const UNREAD = 'this browser cannot open it'
const UNSENT = 'it could not be saved. Please try again'

const bucket = () => (createClient() as unknown as SupabaseClient).storage.from('marketing')
/** A sheet for a picture of this size, no side longer than `most`. */
const sheet = (w: number, h: number, most: number) => {
  const k = Math.min(1, most / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d')
  if (g) g.imageSmoothingQuality = 'high'
  return [c, g] as const
}
const jpgOf = (c: HTMLCanvasElement, quality: number) => new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', quality))

/** The logo at the foot of the right side, a tenth of the photo wide, on a light shadow. */
async function sign(g: CanvasRenderingContext2D, w: number, h: number) {
  if (!LOGO) return
  const img = new Image()
  img.src = LOGO
  await img.decode()
  const wide = w * 0.1, high = wide * (img.naturalHeight / img.naturalWidth || 0.4), edge = Math.round(Math.max(w, h) * 0.025)
  g.save()
  g.shadowColor = 'rgb(0 0 0 / .45)'
  g.shadowBlur = wide * 0.08
  g.shadowOffsetY = wide * 0.015
  g.drawImage(img, w - edge - wide, h - edge - high, wide, high)
  g.restore()
}

/** `name`: what its file was called, where somebody gave it a name. */
export async function makeHome(from: Blob, name?: string): Promise<Made> {
  const no = (why: string): Made => ({ ok: false, why })
  const pic = await createImageBitmap(from, { imageOrientation: 'from-image' }).catch(() => null)
  if (!pic || !pic.width || !pic.height) return no(UNREAD)
  const [c, g] = sheet(pic.width, pic.height, MOST)
  if (!g) return no(UNREAD)
  g.fillStyle = 'white'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(pic, 0, 0, c.width, c.height)
  pic.close()
  await sign(g, c.width, c.height)

  const jpg = await jpgOf(c, 0.88)
  if (!jpg) return no(UNREAD)
  const [little, l] = sheet(c.width, c.height, SMALL)
  l?.drawImage(c, 0, 0, little.width, little.height)
  const small = l ? await jpgOf(little, 0.82) : null

  const id = crypto.randomUUID(), path = `product/${id}/home.jpg`, preview = `product/${id}/small.jpg`
  const put = await bucket().upload(path, jpg, { contentType: 'image/jpeg' }).catch(() => ({ error: { message: '' } }))
  if (put.error) return no(put.error.message || UNSENT)
  const kept = small && !(await bucket().upload(preview, small, { contentType: 'image/jpeg' }).catch(() => ({ error: true }))).error
  return { ok: true, home: { id, path, ...(kept ? { preview } : {}), ...(name ? { name } : {}) } }
}
/** One that was made for nothing: taken out of the bucket again. */
export const takeBack = (h: MadeHome) => bucket().remove([h.path, ...(h.preview ? [h.preview] : [])]).then(() => undefined, () => undefined)
