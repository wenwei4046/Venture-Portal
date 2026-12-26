import { readSize } from '@/lib/marketing/library'

// The small pictures made of a file as it goes up (2026-12-27, note 14): 400px for every list, 1600px for its window —
// so a folder of a thousand opens at once and no list ever fetches an original — and, of a picture or a film's cover, one as
// large as an AI needs to read it, for it costs by its size. Made in the browser: of a picture, of a film's first second, of
// a PDF's first page. What the browser cannot open (an iPhone's HEIC on Windows) has none, and is filed all the same.

export interface Looks {
  preview: Blob | null
  look: Blob | null
  /** What an AI is shown, where `look` is larger than it needs. */
  read: Blob | null
  shape: number | null
  /** Its corners are see-through: a logo, a sofa cut out. */
  cut: boolean
}
export const NO_LOOKS: Looks = { preview: null, look: null, read: null, shape: null, cut: false }

const SMALL = 400
const LARGE = 1600
/** A film or a paper that takes longer than this to show itself goes without. */
const WAIT = 12_000
/** A PDF larger than this is not opened for its first page. */
const PDF_MOST = 80 * 1024 * 1024

const blobOf = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>(done => c.toBlob(done, type, quality))

type Size = readonly [w: number, h: number]
/** No larger than `most` on its longer side. */
const within = (w: number, h: number, most: number): Size => {
  const k = Math.min(1, most / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}
/** What was drawn, at that size. WebP; a browser that writes none of it gets a JPEG on white. */
async function shrunk(from: CanvasImageSource, [w, h]: Size): Promise<Blob | null> {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return null
  g.imageSmoothingQuality = 'high'
  g.drawImage(from, 0, 0, w, h)
  const webp = await blobOf(c, 'image/webp', 0.82)
  if (webp?.type === 'image/webp') return webp
  g.globalCompositeOperation = 'destination-over'
  g.fillStyle = 'white'
  g.fillRect(0, 0, c.width, c.height)
  return blobOf(c, 'image/jpeg', 0.84)
}

/** Whether three of its four corners let what is behind it through. */
function seeThrough(from: CanvasImageSource): boolean {
  const c = document.createElement('canvas')
  c.width = c.height = 24
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return false
  g.drawImage(from, 0, 0, 24, 24)
  const { data } = g.getImageData(0, 0, 24, 24)
  return [0, 23, 23 * 24, 24 * 24 - 1].filter(at => data[at * 4 + 3] < 24).length >= 3
}
/** `reads`: an AI is shown the picture itself — of a PDF it is shown the paper. */
async function all(from: CanvasImageSource, w: number, h: number, reads = true): Promise<Looks> {
  if (!w || !h) return NO_LOOKS
  const cut = seeThrough(from)
  const large = within(w, h, LARGE)
  const needs = readSize(w, h)
  const [preview, look, read] = await Promise.all([shrunk(from, within(w, h, SMALL)), shrunk(from, large), reads && needs[0] < large[0] ? shrunk(from, needs) : null])
  return { preview, look, read, shape: Math.round((w / h) * 1000) / 1000, cut }
}

/** Resolves on the event, fails on `error` or when it takes too long. */
const heard = (el: HTMLElement, event: string) =>
  new Promise<void>((done, fail) => {
    const timer = window.setTimeout(() => fail(new Error('too long')), WAIT)
    el.addEventListener(event, () => { window.clearTimeout(timer); done() }, { once: true })
    el.addEventListener('error', () => { window.clearTimeout(timer); fail(new Error('cannot be opened')) }, { once: true })
  })

async function ofPicture(url: string): Promise<Looks> {
  const img = new Image()
  const loaded = heard(img, 'load')
  img.src = url
  await loaded
  // An SVG that says no size of its own is drawn square.
  return all(img, img.naturalWidth || 800, img.naturalHeight || 800)
}

async function ofFilm(url: string): Promise<Looks> {
  const film = document.createElement('video')
  film.muted = true
  film.playsInline = true
  film.preload = 'auto'
  try {
    const known = heard(film, 'loadeddata')
    film.src = url
    await known
    const there = heard(film, 'seeked')
    film.currentTime = Math.min(1, (film.duration || 0) / 3)
    await there
    return await all(film, film.videoWidth, film.videoHeight)
  } finally {
    film.removeAttribute('src')
    film.load()
  }
}

async function ofPdf(url: string): Promise<Looks> {
  const { openPdf } = await import('@/components/member/crm/shared/pdf')
  const doc = await openPdf(url)
  try {
    const page = await doc.getPage(1)
    const own = page.getViewport({ scale: 1 })
    const at = page.getViewport({ scale: Math.min(3, LARGE / Math.max(own.width, own.height)) })
    const c = document.createElement('canvas')
    c.width = Math.round(at.width)
    c.height = Math.round(at.height)
    const g = c.getContext('2d')
    if (!g) return NO_LOOKS
    await page.render({ canvasContext: g, viewport: at, canvas: c }).promise
    return await all(c, c.width, c.height, false)
  } finally {
    void doc.loadingTask.destroy()
  }
}

/** A file's small pictures — none for what cannot be drawn. Never throws. */
export async function looksOf(file: File): Promise<Looks> {
  const picture = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg|avif|bmp)$/i.test(file.name)
  const film = file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name)
  const pdf = (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) && file.size <= PDF_MOST
  if (!picture && !film && !pdf) return NO_LOOKS
  const url = URL.createObjectURL(file)
  try {
    return picture ? await ofPicture(url) : film ? await ofFilm(url) : await ofPdf(url)
  } catch {
    return NO_LOOKS
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** A company's logo or background, made of a picture from the disk: no larger than it is ever drawn. Null: it cannot be opened. */
export async function dressOf(file: File, what: 'logo' | 'cover'): Promise<{ blob: Blob; wide: number } | null> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    const loaded = heard(img, 'load')
    img.src = url
    await loaded
    const w = img.naturalWidth || 800
    const h = img.naturalHeight || 800
    const blob = await shrunk(img, within(w, h, what === 'logo' ? 640 : 1920))
    return blob ? { blob, wide: Math.round((w / h) * 100) / 100 } : null
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
