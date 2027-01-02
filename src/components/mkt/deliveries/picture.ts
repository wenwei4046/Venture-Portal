import { cover, roundIt, type Step } from '@/lib/marketing/photo-edit'
import { savePicture } from '../frame/saved'

// A photo on a sheet of the browser's: opened the way it was held, and changed by one step of *Edit* at a time (2027-01-01).

/** The longest side of a photo customers see. */
export const MOST = 2000

/** A sheet for a picture of this size, no side longer than `most`. */
export function sheet(w: number, h: number, most = Infinity) {
  const k = Math.min(1, most / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const g = c.getContext('2d')
  if (g) g.imageSmoothingQuality = 'high'
  return [c, g] as const
}

/** Drawn afresh, so that nothing a phone hides in a photo is in it. Null: this browser cannot open it. */
export async function pictureOf(from: Blob, most = MOST): Promise<HTMLCanvasElement | null> {
  const pic = await createImageBitmap(from, { imageOrientation: 'from-image' }).catch(() => null)
  if (!pic || !pic.width || !pic.height) return null
  const [c, g] = sheet(pic.width, pic.height, most)
  if (!g) return null
  g.fillStyle = 'white'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(pic, 0, 0, c.width, c.height)
  pic.close()
  return c
}

export const jpgOf = (c: HTMLCanvasElement, quality: number) => new Promise<Blob | null>(done => c.toBlob(done, 'image/jpeg', quality))

/** A file of the bucket, or of this computer, as a picture; null: it cannot be read, or opened. */
export const opened = (src: string) => fetch(src, { cache: 'no-store' }).then(r => (r.ok ? r.blob() : null)).then(b => b && pictureOf(b)).catch(() => null)
/** What it is called where it is saved: "KABBIN photo 2.jpg". */
export const fileName = (name: string) => `${name.replace(/[\\/:*?"<>|,]+/g, '').replace(/\s+/g, ' ').trim() || 'Photo'}.jpg`
/** Saved as a JPG, which every other program opens; false: it could not be. */
export async function download(pic: HTMLCanvasElement | null, name: string): Promise<boolean> {
  const jpg = pic && await jpgOf(pic, 0.95)
  if (!jpg) return false
  await savePicture(jpg, fileName(name))
  return true
}

/** The picture with one more step: another sheet, the one before stays as it is. */
export function withStep(from: HTMLCanvasElement, step: Step): HTMLCanvasElement {
  if (step.do === 'turn') {
    const [c, g] = sheet(from.height, from.width)
    g?.translate(c.width, 0)
    g?.rotate(Math.PI / 2)
    g?.drawImage(from, 0, 0)
    return c
  }
  const { left, top, right, bottom } = step.at
  if (step.do === 'crop') {
    const [c, g] = sheet(right - left, bottom - top)
    g?.drawImage(from, -left, -top)
    return c
  }
  const [c, g] = sheet(from.width, from.height)
  if (!g) return c
  g.drawImage(from, 0, 0)
  const r = roundIt(step.at, [from.width, from.height])
  const all = g.getImageData(r.left, r.top, r.right - r.left, r.bottom - r.top)
  cover(all, { left: left - r.left, top: top - r.top, right: right - r.left, bottom: bottom - r.top })
  g.putImageData(all, r.left, r.top)
  return c
}
