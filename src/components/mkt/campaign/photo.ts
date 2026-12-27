import type { SupabaseClient } from '@supabase/supabase-js'
import { campaignPath, fileWord, isDrawn, isFilm, type CampFile } from '@/lib/marketing/campaigns'
import { LIB_MAX_BYTES, type LibFile } from '@/lib/marketing/library'
import { minutesPath } from '@/lib/marketing/minutes-doc'
import { fileRoute } from '@/lib/storage/browser'
import { createClient } from '@/lib/supabase/client'

// A campaign's photos, films and files on their way (note 10): a small picture of each is made in the browser and kept beside
// it — the tiles, the lists and the window beside the pointer show that one, never the original —, then both go straight to the
// bucket, under campaign/ — a minutes' under minutes/.

/** A photo, a film or a file as its tile shows it. */
export interface Shot {
  key: string
  name: string
  /** What the tile draws; none: its sign and its ending. */
  pic: string | null
  /** What opens large; none: the file itself opens beside the page. */
  full: string | null
  film: boolean
  href: string | null
  word: string
  /** On its way up. */
  busy?: boolean
}
/** One of this computer, not on a campaign yet. */
export interface Fresh { key: string; file: File; small: Blob | null; url: string | null; sent?: Sent }
/** One of the Library's, picked for it: it stays where it is, and is only named. */
export interface Kept { key: string; lib: LibFile }
export const isKept = (x: Fresh | Kept): x is Kept => 'lib' in x
export const keptOf = (lib: LibFile): Kept => ({ key: `lib-${lib.id}`, lib })
export interface Sent { path: string; preview?: string; name: string }

const SMALL = 640
const FILM_WAIT = 4000
/** Whose it is: where its files stand in the bucket. */
const PATH = { campaign: campaignPath, minutes: minutesPath }
const bucket = () => (createClient() as unknown as SupabaseClient).storage.from('marketing')

/** Of a file kept: the small picture beside it, else itself where the browser draws it. */
export function shotOf(f: CampFile): Shot {
  const film = isFilm(f)
  const own = fileRoute('marketing', f.path)
  const small = f.preview ? fileRoute('marketing', f.preview) : null
  return { key: f.id, name: f.name, pic: small ?? (isDrawn(f) ? own : null), full: film || isDrawn(f) ? own : small, film, href: own, word: fileWord(f.lib ? f.path : f.name) }
}
/** Of one not on it yet. */
export function freshShot(f: Fresh | Kept, busy: boolean): Shot {
  if (isKept(f)) {
    const { lib } = f
    return { ...shotOf({ id: lib.id, lib: lib.id, name: lib.name, path: lib.path ?? '', preview: lib.preview, size: lib.size, mime: lib.mime, by: lib.by, at: lib.at }), key: f.key, busy }
  }
  const film = f.file.type.startsWith('video/')
  return { key: f.key, name: f.file.name, pic: f.url, full: film || !f.url ? null : f.url, film, href: null, word: fileWord(f.file.name), busy }
}

const draw = (el: CanvasImageSource, w: number, h: number) => new Promise<Blob | null>(done => {
  const z = Math.min(1, SMALL / Math.max(w, h, 1))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * z))
  c.height = Math.max(1, Math.round(h * z))
  const x = c.getContext('2d')
  if (!x || !w || !h) return done(null)
  x.fillStyle = 'white'
  x.fillRect(0, 0, c.width, c.height)
  x.drawImage(el, 0, 0, c.width, c.height)
  c.toBlob(b => done(b), 'image/jpeg', 0.82)
})

/** A small picture of a photo, or of a film's first moments; null of anything the browser cannot draw. */
export function smallPicture(file: File): Promise<Blob | null> {
  const image = file.type.startsWith('image/')
  if (!image && !file.type.startsWith('video/')) return Promise.resolve(null)
  const url = URL.createObjectURL(file)
  return new Promise<Blob | null>(done => {
    const none = () => done(null)
    if (image) {
      const el = new Image()
      el.onload = () => void draw(el, el.naturalWidth, el.naturalHeight).then(done, none)
      el.onerror = none
      el.src = url
      return
    }
    const v = document.createElement('video')
    const late = window.setTimeout(none, FILM_WAIT)
    v.muted = true
    v.preload = 'auto'
    v.onloadeddata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2) }
    v.onseeked = () => { window.clearTimeout(late); void draw(v, v.videoWidth, v.videoHeight).then(done, none) }
    v.onerror = none
    v.src = url
  }).finally(() => URL.revokeObjectURL(url))
}

let made = 0
/** Files just picked, dropped or pasted, each with its small picture; one over 2 GB is said and left out. */
export async function freshOf(files: readonly File[], say: (words: string) => void): Promise<Fresh[]> {
  const fit = files.filter(f => {
    if (f.size > LIB_MAX_BYTES) say(`${f.name} is over 2 GB. Keep it in the Library as a link.`)
    return f.size > 0 && f.size <= LIB_MAX_BYTES
  })
  return Promise.all(fit.map(async file => {
    const small = await smallPicture(file).catch(() => null)
    return { key: `new-${++made}`, file, small, url: small ? URL.createObjectURL(small) : null }
  }))
}
export const letGo = (l: readonly (Fresh | Kept)[]) => l.forEach(f => { if (!isKept(f) && f.url) URL.revokeObjectURL(f.url) })

/** Sends one and its small picture. Refused: said, null. */
export async function sendShot(f: Fresh, say: (words: string) => void, under: keyof typeof PATH = 'campaign'): Promise<Sent | null> {
  const db = bucket()
  const uuid = crypto.randomUUID()
  const path = PATH[under](f.file.name, uuid)
  const put = await db.upload(path, f.file, { contentType: f.file.type || undefined }).catch(() => ({ error: { message: '' } }))
  if (put.error) {
    say(put.error.message || `${f.file.name} could not be uploaded.`)
    return null
  }
  const preview = `${under}/${uuid}/small.jpg`
  const small = f.small && path !== preview ? await db.upload(preview, f.small, { contentType: 'image/jpeg' }).catch(() => ({ error: true })) : { error: true }
  return { path, ...(small.error ? {} : { preview }), name: f.file.name }
}
/** What was just sent, taken back: the campaign it was for did not take it. */
export const takeBack = (l: readonly Sent[]) => (l.length ? bucket().remove(l.flatMap(x => (x.preview ? [x.path, x.preview] : [x.path]))).then(() => undefined, () => undefined) : Promise.resolve())
