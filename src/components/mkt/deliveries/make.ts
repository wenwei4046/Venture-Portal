import type { SupabaseClient } from '@supabase/supabase-js'
import { cover, placesToCover, shareOf, shownSize, type Place } from '@/lib/marketing/cover'
import type { MadeHome } from '@/lib/marketing/delivery-actions'
import { stageFile } from '@/lib/storage/stage'
import { stagedRefText } from '@/lib/storage/staging'
import { createClient } from '@/lib/supabase/client'

// The version of a photo customers see (2027-01-01 — Loo): made once, in the browser, as *Use* is pressed — and of a photo Marketing brings itself, as it comes in. At most
// 2000 px, nothing of what a phone hides in a photo, the 2990s logo at its foot; and a printed address, a map or where it was taken is covered by itself (cover.ts): an AI
// finds the places, they are painted over, and it looks again, at the very file that would go out. Found nothing twice, that is the one; what cannot be covered is not put
// in use, and whoever pressed hears why. It is called home.jpg, which is the only file the database lets be in use. The driver's own photo stays as it is.

/** `why`: what comes after "KABBIN, photo 2, is not in use:" or "sofa.jpg is not added:". */
export type Made = { ok: true; home: MadeHome } | { ok: false; why: string }

/** Our own logo, white: an address on this page. Not here yet (TODOS.md): until it is, the versions are made without. */
const LOGO: string | null = null
/** So often it is looked at: the last look finds nothing, or it is not put in use. */
const LOOKS = 4
/** More of the photo than this is not covered: what is left would be no photo of a home. */
const MUCH = 0.35
const SMALL = 640

const UNSEEN = 'nobody could check it for an address. Please try again'
const PRINTED = 'an address or a map on it could not be covered'
const UNREAD = 'this browser cannot open it'
const UNSENT = 'it could not be saved. Please try again'

const bucket = () => (createClient() as unknown as SupabaseClient).storage.from('marketing')
const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })
  if (g) g.imageSmoothingQuality = 'high'
  return [c, g] as const
}
const jpgOf = (c: HTMLCanvasElement, quality = 0.88) => new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', quality))

/** Asked once more where no answer came. */
async function look(c: HTMLCanvasElement): Promise<Place[] | null> {
  const jpg = await jpgOf(c)
  if (!jpg) return null
  const ask = async () => {
    const photo = stagedRefText(await stageFile(new File([jpg], 'look.jpg', { type: 'image/jpeg' })))
    const r = await fetch(`/marketing/product/prints?${new URLSearchParams({ photo, w: String(c.width), h: String(c.height) })}`, { cache: 'no-store' })
    const places = r.ok ? ((await r.json()) as unknown) : null
    return Array.isArray(places) ? (places as Place[]) : null
  }
  return (await ask().catch(() => null)) ?? ask().catch(() => null)
}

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
  const [w, h] = shownSize(pic.width, pic.height)
  const [c, g] = canvas(w, h)
  if (!g) return no(UNREAD)
  g.fillStyle = 'white'
  g.fillRect(0, 0, w, h)
  g.drawImage(pic, 0, 0, w, h)
  pic.close()

  for (let n = 1; ; n++) {
    const found = await look(c)
    if (!found) return no(UNSEEN)
    if (!found.length) {
      if (n > 1) break
      continue
    }
    const places = placesToCover(found, w, h)
    if (n === LOOKS || shareOf(places, w, h) > MUCH) return no(PRINTED)
    const all = g.getImageData(0, 0, w, h)
    for (const p of places) cover(all, p)
    g.putImageData(all, 0, 0)
  }
  await sign(g, w, h)

  const jpg = await jpgOf(c)
  if (!jpg) return no(UNREAD)
  const k = Math.min(1, SMALL / Math.max(w, h))
  const [little, l] = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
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
