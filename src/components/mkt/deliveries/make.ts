import type { SupabaseClient } from '@supabase/supabase-js'
import type { MadeHome } from '@/lib/marketing/delivery-actions'
import type { Shot } from '@/lib/marketing/stories'
import { createClient } from '@/lib/supabase/client'
import { jpgOf, pictureOf, sheet } from './picture'

// The version of a photo customers see (2027-01-01 — Loo): made once, in the browser, as *Use* is pressed — and of a photo Marketing brings itself, as it comes in. At most
// 2000 px, nothing of what a phone hides in a photo (where it was taken, for one), the 2990s logo at its foot. What can be seen on it is Marketing's to see to: no program looks
// it over. It is called home.jpg, which is the only file the database lets be in use. The driver's own photo stays as it is.

/** `why`: what comes after "KABBIN, photo 2, is not in use:" or "sofa.jpg is not added:". */
export type Made = { ok: true; home: MadeHome } | { ok: false; why: string }
export type MadePhoto = { ok: true; photo: Shot } | { ok: false; why: string }

/** Our own logo, white: an address on this page. Not here yet (TODOS.md): until it is, the versions are made without. */
const LOGO: string | null = null
/** The longest side of its small picture. */
const SMALL = 640
/** …and of the photo the POS's catalogue shows: the POS makes its tiles of it. */
const FRONT = 1600

const UNREAD = 'this browser cannot open it'
const UNSENT = 'it could not be saved. Please try again'

const bucket = () => (createClient() as unknown as SupabaseClient).storage.from('marketing')
const put = (path: string, jpg: Blob) => bucket().upload(path, jpg, { contentType: 'image/jpeg' }).catch(() => ({ error: { message: '' } }))

/** The logo at the foot of the right side, a tenth of the photo wide, on a light shadow. */
async function sign(c: HTMLCanvasElement) {
  const g = LOGO ? c.getContext('2d') : null
  if (!LOGO || !g) return
  const [w, h] = [c.width, c.height]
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

/** Put into the bucket under an id of its own, its small picture beside it — or why it could not be. `name`: what its file was called, where somebody gave it a name. */
async function keep(c: HTMLCanvasElement, file: string, name?: string): Promise<MadeHome | string> {
  const jpg = await jpgOf(c, 0.88)
  if (!jpg) return UNREAD
  const [little, l] = sheet(c.width, c.height, SMALL)
  l?.drawImage(c, 0, 0, little.width, little.height)
  const small = l ? await jpgOf(little, 0.82) : null

  const id = crypto.randomUUID(), path = `product/${id}/${file}`, preview = `product/${id}/small.jpg`
  const sent = await put(path, jpg)
  if (sent.error) return sent.error.message || UNSENT
  const kept = small && !(await put(preview, small)).error
  return { id, path, ...(kept ? { preview } : {}), ...(name ? { name } : {}) }
}

export async function makeHome(from: Blob, name?: string): Promise<Made> {
  const c = await pictureOf(from)
  if (c) await sign(c)
  const home = c ? await keep(c, 'home.jpg', name) : UNREAD
  return typeof home === 'string' ? { ok: false, why: home } : { ok: true, home }
}
/** The photo of a product in its POS's catalogue (2027-01-02): a file of its own whatever it is made of, for the POS has it from nowhere else — at most 1600 px, on white where
 * nothing is round it, nothing of what a phone hides in it. */
export async function makeFront(from: Blob, name?: string): Promise<MadePhoto> {
  const c = await pictureOf(from, FRONT)
  const photo = c ? await keep(c, 'front.jpg', name) : UNREAD
  return typeof photo === 'string' ? { ok: false, why: photo } : { ok: true, photo: { ...photo, mime: 'image/jpeg' } }
}
/** One that was made for nothing: taken out of the bucket again. */
export const takeBack = (h: MadeHome) => bucket().remove([h.path, ...(h.preview ? [h.preview] : [])]).then(() => undefined, () => undefined)
/** A driver's photo as somebody changed it by hand (EditPhoto.tsx), put into the bucket: *Use* makes the version customers see out of it. */
export async function keepEdit(c: HTMLCanvasElement): Promise<{ ok: true; path: string } | { ok: false; why: string }> {
  const jpg = await jpgOf(c, 0.94)
  const path = `product/${crypto.randomUUID()}/edit.jpg`
  const sent = jpg ? await put(path, jpg) : null
  return !sent ? { ok: false, why: UNREAD } : sent.error ? { ok: false, why: sent.error.message || UNSENT } : { ok: true, path }
}
