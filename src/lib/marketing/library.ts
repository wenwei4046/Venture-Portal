// The Library (Marketing View v2, 2026-12-27 — note 14; mig 20261227090000): first the company, then its folders — free
// ones, one in another — then their files, and what an AI reads in each. What mkt_lib_tree() and mkt_lib_list() answer,
// and everything its page, the picker, a share link and the connector reckon from it. Pure.

import { officeTime } from '@/lib/office-time'
import { longDay, shortDay } from './board'
import type { CalEvent } from './calendar'
import { calledName } from './called'

/** A file up to 2 GB is uploaded (the bucket's limit, mig 20261024007100 — the user: "make the size more bigger for all");
 * a bigger one goes in as a link. */
export const LIB_MAX_BYTES = 2 * 1024 * 1024 * 1024
/** How long *Recently deleted* keeps what is put in it — the user (2026-10-24): "60 days , auto clean" (the hourly cron
 * purges it too). */
export const BIN_DAYS = 60
/** Files the database answers at a time. */
export const LIB_PAGE = 200
/** Files filed by one save (mkt_lib_files_new). */
export const LIB_BATCH = 50
/** Folders made by one (mkt_lib_folders_make): a folder from the disk, with those in it. */
export const LIB_DIRS = 500

// ── What the database answers ─────────────────────────────────────────────────────

export type LibKind = 'photo' | 'video' | 'link' | 'zip' | 'paper'
/** Enough of a file to draw it: never its bytes, only the small picture made as it came in. */
export interface LibFace {
  id: string
  kind: LibKind
  preview: string | null
  path: string | null
  at: string
  /** Its picture's width by its height. */
  shape: number | null
}
/** What uses a file: a task — it was put on it, or answers one of its stages —, a campaign, minutes, or a product, whose photo or
 * whose customer's home it is ("Product 2990", its id the product's own); `open`: it still needs it. */
export interface LibUse { id: string; track: string; title: string; open: boolean }
const USES = {
  task: { icon: 'task', open: 'Open the task', used: 'Used in a task' },
  campaign: { icon: 'ads', open: 'Open the campaign', used: 'Used in a campaign' },
  minutes: { icon: 'note', open: 'Open the minutes', used: 'Used in minutes' },
  product: { icon: 'sofa', open: 'Open the product', used: 'Used in a product' },
} as const
const what = (u: Pick<LibUse, 'track'>) => (u.track.startsWith('CMP-') ? 'campaign' : u.track.startsWith('MIN-') ? 'minutes' : u.track.startsWith('Product ') ? 'product' : 'task')
/** Its sign and its words. */
export const signOfUse = (u: Pick<LibUse, 'track'>) => USES[what(u)]
/** Its page. */
export const placeOfUse = (u: Pick<LibUse, 'id' | 'track'>) => (what(u) === 'product' ? `/marketing/product?brand=${encodeURIComponent(u.track.slice(8))}&model=${u.id}`
  : `/marketing/${{ campaign: 'campaigns', minutes: 'meeting-minutes', task: 'projects', product: '' }[what(u)]}/${encodeURIComponent(u.track)}`)
export type ReadKey = 'shows' | 'words' | 'script' | 'text' | 'inside'
export type LibReads = Partial<Record<ReadKey, string>>
export interface LibFile extends LibFace {
  folder: string
  name: string
  url: string | null
  /** The larger picture, for its window and the whole screen. */
  look: string | null
  size: number
  mime: string
  by: string
  /** Whether an AI knows what is in it, not its name alone. */
  known: boolean
  /** Whether an AI has read it, or tried to. */
  asked: boolean
  /** When it was deleted. */
  gone: string | null
  uses: LibUse[]
  /** Read with its window. */
  reads?: LibReads
}
export interface LibCover { file: string | null; path: string; at: number }
export interface LibCo {
  id: string
  code: string
  name: string
  dot: string
  /** Marketing's own client, not one of the group's companies. */
  client: boolean
  /** Nothing new is for it: it has stopped, or is not offered (mkt_offered). What exists of it stands. */
  closed?: true
  /** The logo it was given here, and its width by its height. */
  logo: string | null
  wide: number | null
  vision: string
  mission: string
  cover: LibCover | null
  book: LibFile | null
  /** A client nothing stands on yet: it may go. */
  empty: boolean
}
export interface LibDir {
  id: string
  sub: string
  parent: string | null
  name: string
  color: string
  /** Where what its tasks were sent is filed. */
  tasks: boolean
  /** Its own files, not those of the folders in it. */
  n: number
  last: string
  faces: LibFace[]
}
export type ShareExpiry = '24h' | '7d' | '30d' | 'never'
/** A live guest link: the file or folder it opens, its code, whether what it opens may be saved, when it ends. */
export interface LibShare { kind: 'file' | 'folder'; id: string; code: string; download: boolean; expiry: ShareExpiry; expires: string | null }
export interface LibTask { id: string; track: string; title: string; sub: string }
export interface LibTree {
  today: string
  subs: LibCo[]
  folders: LibDir[]
  /** What *Usual folders* would add to a company that has none of them. */
  usual: { name: string; color: string }[]
  /** How much each company has in *Recently deleted*. */
  bin: Record<string, number>
  shares: LibShare[]
  /** The tasks open now, the newest first: a file may go on them. */
  tasks: LibTask[]
}
export interface BinDir extends Pick<LibDir, 'id' | 'sub' | 'parent' | 'name' | 'color' | 'faces'> { at: string; by: string }
export interface LibPage {
  total: number
  /** Found in the other companies. */
  others: number
  files: LibFile[]
  /** The folders deleted whole. */
  folders: BinDir[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const orNull = (v: unknown) => str(v) || null
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)
const rows = (v: unknown) => (Array.isArray(v) ? v : []).filter(isObj)
const KINDS: readonly LibKind[] = ['photo', 'video', 'link', 'zip', 'paper']
const kindOf = (v: unknown): LibKind => (KINDS.includes(v as LibKind) ? (v as LibKind) : 'paper')
const INSIDE = /^library\/[0-9a-f-]{36}\/[^/]+$/
const inBucket = (v: unknown) => (INSIDE.test(str(v)) ? str(v) : null)

const faceOf = (v: Record<string, unknown>): LibFace => ({ id: str(v.id), kind: kindOf(v.kind), preview: inBucket(v.preview), path: inBucket(v.path), at: str(v.at), shape: num(v.shape) || null })
export const READ_KEYS: readonly ReadKey[] = ['shows', 'words', 'script', 'text', 'inside']
const readsOf = (v: unknown): LibReads => {
  const out: LibReads = {}
  if (isObj(v)) for (const k of READ_KEYS) if (str(v[k])) out[k] = str(v[k])
  return out
}

/** One file as mkt_lib_rows gives it. */
export function fileFromRow(v: unknown): LibFile | null {
  if (!isObj(v) || !str(v.id)) return null
  return {
    ...faceOf(v), folder: str(v.folder), name: str(v.name), url: orNull(v.url), look: inBucket(v.look),
    size: num(v.size), mime: str(v.mime), by: calledName(str(v.by)), known: v.known === true, asked: v.asked === true, gone: orNull(v.gone),
    uses: rows(v.uses).filter(u => str(u.id)).map(u => ({ id: str(u.id), track: str(u.track), title: str(u.title), open: u.open === true })),
    ...(isObj(v.reads) ? { reads: readsOf(v.reads) } : {}),
  }
}
export const filesFromRows = (v: unknown): LibFile[] => rows(v).flatMap(x => fileFromRow(x) ?? [])

/** One company as mkt_lib_companies gives it. */
export function coFromRow(v: unknown): LibCo | null {
  if (!isObj(v) || !str(v.id) || !str(v.code)) return null
  const c = isObj(v.cover) && str(v.cover.path) ? v.cover : null
  return {
    id: str(v.id), code: str(v.code), name: str(v.name) || str(v.code), dot: str(v.dot) || GREY, client: v.client === true, ...(v.closed === true ? { closed: true } : {}),
    logo: orNull(v.logo), wide: num(v.wide) || null, vision: str(v.vision), mission: str(v.mission),
    cover: c ? { file: orNull(c.file), path: str(c.path), at: num(c.at) } : null, book: fileFromRow(v.book), empty: v.empty === true,
  }
}

export const NO_TREE: LibTree = { today: '', subs: [], folders: [], usual: [], bin: {}, shares: [], tasks: [] }
export const NO_PAGE: LibPage = { total: 0, others: 0, files: [], folders: [] }

/** mkt_lib_tree(). */
export function treeFromRow(v: unknown): LibTree {
  if (!isObj(v)) return NO_TREE
  return {
    today: str(v.today),
    subs: rows(v.subs).flatMap(s => coFromRow(s) ?? []),
    folders: rows(v.folders).filter(d => str(d.id)).map(d => ({
      id: str(d.id), sub: str(d.sub), parent: orNull(d.parent), name: str(d.name), color: str(d.color), tasks: d.tasks === true, n: num(d.n), last: str(d.last),
      faces: rows(d.faces).map(faceOf),
    })),
    usual: rows(v.usual).filter(u => str(u.name)).map(u => ({ name: str(u.name), color: str(u.color) })),
    bin: isObj(v.bin) ? Object.fromEntries(Object.entries(v.bin).map(([k, n]) => [k, num(n)])) : {},
    shares: rows(v.shares).filter(s => str(s.id) && isShareCode(str(s.code))).map(s => ({
      kind: s.kind === 'folder' ? 'folder' : 'file', id: str(s.id), code: str(s.code), download: s.download !== false,
      expiry: SHARE_FOR.find(e => e.key === s.expiry)?.key ?? '7d', expires: orNull(s.expires),
    })),
    tasks: rows(v.tasks).filter(t => str(t.id)).map(t => ({ id: str(t.id), track: str(t.track), title: str(t.title), sub: str(t.sub) })),
  }
}

/** mkt_lib_list(ask). */
export function pageFromRow(v: unknown): LibPage {
  if (!isObj(v)) return NO_PAGE
  return {
    total: num(v.total), others: num(v.others), files: filesFromRows(v.files),
    folders: rows(v.folders).filter(d => str(d.id)).map(d => ({
      id: str(d.id), sub: str(d.sub), parent: orNull(d.parent), name: str(d.name), color: str(d.color), at: str(d.at), by: calledName(str(d.by)), faces: rows(d.faces).map(faceOf),
    })),
  }
}

// ── The folders, one in another ───────────────────────────────────────────────────

export interface LibIx {
  tree: LibTree
  co: (id: string | null | undefined) => LibCo | undefined
  dir: (id: string | null | undefined) => LibDir | undefined
  /** The folders that stand in a company or in a folder. */
  inside: (id: string) => readonly LibDir[]
  /** The way down to a folder, itself last. */
  way: (id: string) => readonly LibDir[]
  /** The files in a company or a folder, and in all the folders in it. */
  count: (id: string) => number
  /** When the newest of them came in. */
  last: (id: string) => string
  /** A folder's colour: the one at the top of its way down. */
  hue: (d: Pick<LibDir, 'id' | 'color' | 'parent'>) => string
  /** Three files to draw it by. */
  faces: (id: string) => LibFace[]
}

const newest = (a: LibFace, b: LibFace) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)

/** `idOf`: what a thing is called by now that was drawn before the server had named it — it is found by either name. */
export function libIx(tree: LibTree, idOf: (id: string) => string = id => id): LibIx {
  const cos = new Map(tree.subs.map(s => [s.id, s]))
  const dirs = new Map(tree.folders.map(d => [d.id, d]))
  const under = new Map<string, LibDir[]>()
  for (const d of tree.folders) {
    const at = d.parent ?? d.sub
    const l = under.get(at)
    if (l) l.push(d)
    else under.set(at, [d])
  }
  const inside = (id: string): readonly LibDir[] => under.get(idOf(id)) ?? []
  const way = (id: string) => {
    const out: LibDir[] = []
    for (let d = dirs.get(idOf(id)); d && !out.includes(d); d = d.parent ? dirs.get(d.parent) : undefined) out.unshift(d)
    return out
  }
  const kept = new Map<string, { n: number; last: string; pool: LibFace[] }>()
  /** All that is in it, however deep: reckoned once. */
  const all = (of: string): { n: number; last: string; pool: LibFace[] } => {
    const id = idOf(of)
    const was = kept.get(id)
    if (was) return was
    const d = dirs.get(id)
    const sum = { n: d?.n ?? 0, last: d?.last ?? '', pool: d ? [...d.faces] : [] }
    kept.set(id, sum)
    for (const c of inside(id)) {
      const x = all(c.id)
      sum.n += x.n
      if (x.last > sum.last) sum.last = x.last
      sum.pool.push(...x.pool)
    }
    sum.pool.sort((a, b) => Number(!a.preview) - Number(!b.preview) || newest(a, b)).splice(3)
    return sum
  }
  return {
    tree,
    co: id => (id ? cos.get(idOf(id)) : undefined),
    dir: id => (id ? dirs.get(idOf(id)) : undefined),
    inside, way,
    count: id => all(id).n,
    last: id => all(id).last,
    hue: d => (d.parent ? way(d.parent)[0]?.color : undefined) ?? d.color,
    // One from each folder in it, then the next ones; its own first. A company shows first what it has most of. Where there
    // are pictures, pictures alone; a logo is none, it stands among its papers.
    faces: of => {
      const id = idOf(of)
      const own = dirs.get(id)?.faces ?? []
      const from = [own, ...[...inside(id)].sort((a, b) => (cos.has(id) ? all(b.id).n - all(a.id).n : 0)).map(c => all(c.id).pool)]
      const seen = from.some(l => l.some(f => f.preview && !drawnWhole(f))) ? from.map(l => l.filter(f => f.preview)) : from
      const out: LibFace[] = []
      for (let i = 0; out.length < 3 && seen.some(l => l[i]); i++) for (const l of seen) if (l[i] && out.length < 3) out.push(l[i])
      return out
    },
  }
}

/** Every folder of a company in the order the page has them, each with how deep it stands — but those in `skip` and what
 * is in them. */
export function dirLines(ix: LibIx, co: string, skip: readonly string[] = []): { d: LibDir; deep: number }[] {
  const out: { d: LibDir; deep: number }[] = []
  const walk = (at: string, deep: number) => {
    for (const d of ix.inside(at)) {
      if (skip.includes(d.id)) continue
      out.push({ d, deep })
      walk(d.id, deep + 1)
    }
  }
  walk(co, 0)
  return out
}

/** What a new folder is called until it has a name: *New folder*, then *New folder 2*. */
export function freshName(ix: LibIx, at: string): string {
  const taken = new Set(ix.inside(at).map(d => d.name.toLowerCase()))
  let name = 'New folder'
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `New folder ${i}`
  return name
}

/** The usual folders a company has not yet. */
export function usualFor(ix: LibIx, co: string): LibTree['usual'] {
  const has = new Set(ix.inside(co).map(d => d.name.trim().toLowerCase()))
  return ix.tree.usual.filter(u => !has.has(u.name.trim().toLowerCase()))
}
/** Whether nobody has made a folder of a company yet — the one its tasks fill by themselves is no folder made. */
export const unmade = (ix: LibIx, co: string) => ix.inside(co).every(d => d.tasks)

// ── Colours ───────────────────────────────────────────────────────────────────────

const GREY = 'rgb(96 100 110)'
/** The ten a company may wear — here, and on what is its in the Calendar (mkt_sub_hues). */
export const CO_COLOURS: readonly { name: string; v: string }[] = [
  { name: 'Orange', v: 'rgb(238 108 53)' }, { name: 'Red', v: 'rgb(206 38 84)' }, { name: 'Gold', v: 'rgb(178 142 28)' }, { name: 'Green', v: 'rgb(44 142 88)' },
  { name: 'Teal', v: 'rgb(20 142 152)' }, { name: 'Blue', v: 'rgb(44 104 196)' }, { name: 'Purple', v: 'rgb(132 84 196)' }, { name: 'Pink', v: 'rgb(222 84 164)' },
  { name: 'Brown', v: 'rgb(134 90 58)' }, { name: 'Grey', v: GREY },
]
export const colourName = (v: string) => CO_COLOURS.find(c => c.v === v)?.name ?? ''
/** A folder's sign and the pale ground it stands on, from its colour (`--c`, `--t`). */
export function dirTone(color: string): Record<'--c' | '--t', string> {
  const h = /([0-9.]+)\s*\)\s*$/.exec(color)?.[1] ?? '250'
  return { '--c': `oklch(.62 .13 ${h})`, '--t': `oklch(.93 .035 ${h})` }
}
/** A company's. */
export const coTone = (dot: string): Record<'--c' | '--t', string> => ({ '--c': dot, '--t': `color-mix(in srgb, ${dot} 16%, transparent)` })

// ── What an AI reads in a file ────────────────────────────────────────────────────

/** What can be read in each kind, as its window calls it, and the one without which an AI knows it by name alone. */
const READING: Record<LibKind, { parts: readonly (readonly [ReadKey, string])[]; need: ReadKey }> = {
  photo: { parts: [['shows', 'Picture'], ['words', 'Words']], need: 'shows' },
  video: { parts: [['shows', 'Cover'], ['words', 'Words'], ['script', 'Script']], need: 'script' },
  link: { parts: [['inside', 'Inside']], need: 'inside' },
  zip: { parts: [['inside', 'Inside']], need: 'inside' },
  paper: { parts: [['text', 'Words']], need: 'text' },
}
export interface Reading {
  parts: { key: ReadKey; name: string; text: string; must: boolean }[]
  full: boolean
  says: string
  /** How far the ring goes round. */
  ring: number
}
export function readingOf(f: Pick<LibFile, 'kind'> & { reads?: LibReads }): Reading {
  const { parts, need } = READING[f.kind]
  const got = f.reads ?? {}
  const full = !!got[need]
  return {
    parts: parts.map(([key, name]) => ({ key, name, text: got[key] ?? '', must: key === need })),
    full,
    says: full ? 'AI can read this' : f.kind === 'video' && got.shows ? 'AI sees only the cover' : f.kind === 'link' ? 'AI sees only the link' : 'AI sees only the name',
    ring: full ? 100 : f.kind === 'video' && got.shows ? 50 : 14,
  }
}
/** What a file still needs before an AI knows it: *Picture*, *Script* … */
export const missingName = (kind: LibKind) => READING[kind].parts.find(p => p[0] === READING[kind].need)![1]

/** The largest paper read: a PDF of this size, with the rest of the question, stays under what one request may weigh. */
export const READ_BYTES = 20 * 1024 * 1024
/** The pages of a PDF an AI is shown, its first: each costs as a picture does, and its words besides. */
export const READ_PAGES = 10
/** What a picture may cost: an AI counts a token for every 28 × 28 px of one. This many are what it is given of a PDF's page
 * too, enough to read the words on a poster — the picture its window opens would cost up to twice that. */
const READ_TOKENS = 1568
const READ_EDGE = 1568
const tokensOf = ([w, h]: readonly [number, number]) => Math.ceil(w / 28) * Math.ceil(h / 28)
/** How large an AI is shown a picture of this size: about 1,270 × 950 px of a photo, a smaller one as it is. */
export function readSize(w: number, h: number): readonly [number, number] {
  let k = Math.min(1, READ_EDGE / Math.max(w, h), 28 * Math.sqrt(READ_TOKENS / (w * h)))
  const size = () => [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] as const
  while (tokensOf(size()) > READ_TOKENS) k *= 0.995
  return size()
}
/** What is read in a file by itself when it comes in: its larger picture and a PDF by an AI, a Word or Excel file's own words
 * as they stand in it — nothing in what has none of these. */
export function readSource(f: Pick<LibFile, 'kind' | 'path' | 'look' | 'size'>): { path: string; as: 'picture' | 'pdf' | 'words' } | null {
  if (f.kind === 'photo' || f.kind === 'video') return f.look ? { path: f.look, as: 'picture' } : null
  if (f.kind !== 'paper' || !f.path || f.size > READ_BYTES) return null
  const e = extOf(f.path)
  return e === 'PDF' ? { path: f.path, as: 'pdf' } : /^(DOCX|XLSX|XLSM|XLS|TXT|MD|CSV)$/.test(e) ? { path: f.path, as: 'words' } : null
}
/** A file whose words the browser reads itself as it goes up. */
export const isText = (f: { name: string; type: string }) => /^text\/(plain|markdown|csv)\b/.test(f.type) || /\.(txt|md|csv)$/i.test(f.name)

// ── A file's look ─────────────────────────────────────────────────────────────────

/** "PDF", "DOCX" — the name's own ending, else FILE. */
export function extOf(name: string | null): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name ?? '')
  return m ? m[1].toUpperCase() : 'FILE'
}
/** What the database will call a file from the disk (mkt_lib_files.kind), before it has it. */
export function kindOfUpload(f: { name: string; type: string }): LibKind {
  const e = extOf(f.name)
  if (f.type.startsWith('image/') || /^(JPE?G|PNG|WEBP|GIF|HEI[CF]|AVIF|SVG|BMP|TIFF?)$/.test(e)) return 'photo'
  if (f.type.startsWith('video/') || /^(MP4|MOV|M4V|WEBM|MKV|AVI)$/.test(e)) return 'video'
  return /^(ZIP|RAR|7Z|TAR|GZ)$/.test(e) ? 'zip' : 'paper'
}
/** A picture drawn whole on white, not cut to its place: one with nothing round it — a logo, a sofa cut out — or a very long one. */
export const drawnWhole = (f: Pick<LibFace, 'kind' | 'preview' | 'shape'>) => f.kind === 'photo' && (/~cut\.webp$/.test(f.preview ?? '') || (!!f.shape && (f.shape > 2.4 || f.shape < 0.42)))
/** What the list calls it. */
export const kindName = (f: Pick<LibFile, 'kind' | 'path'>) => (f.kind === 'photo' ? 'Photo' : f.kind === 'video' ? 'Video' : f.kind === 'link' ? 'Link' : extOf(f.path))
/** Which paper stands for one that has no picture of its own. */
export type PaperLook = 'page' | 'grid' | 'slide' | 'brand'
export function paperLook(path: string | null): PaperLook {
  const e = extOf(path)
  return /^(XLSX?|CSV|NUMBERS|ODS)$/.test(e) ? 'grid' : /^(PPTX?|KEY|ODP)$/.test(e) ? 'slide' : 'page'
}
/** "4.5 MB", "842 KB", "12 B". */
export function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}
export const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`
/** Of files sent up: which did not arrive. */
export const notArrived = (names: readonly string[]) => `${names.length === 1 ? names[0] : files(names.length)} did not arrive`
/** The Library's window closed before they were in: they are not on what it was opened for. */
export const leftBehind = (names: readonly string[], of: 'task' | 'campaign' | 'minutes' | 'product') =>
  (names.length === 1 ? `${names[0]} is not on the ${of}, it has not arrived yet` : `${files(names.length)} are not on the ${of}, they have not arrived yet`)
/** The day, the office's: "2 Oct" — with its year when that is not this one. */
export function libDay(at: string, today = ''): string {
  const t = at ? officeTime(at) : null
  if (!t?.isValid()) return ''
  const day = t.format('YYYY-MM-DD')
  return `${shortDay(day)}${today && day.slice(0, 4) !== today.slice(0, 4) ? ` ${day.slice(0, 4)}` : ''}`
}
/** Under its name: "Aina, 26 Nov · WEBP". */
export function factsOf(f: LibFile, today: string): string {
  const who = [f.by, libDay(f.at, today)].filter(Boolean).join(', ')
  return f.kind === 'link' ? [who, linkHost(f.url)].filter(Boolean).join(' · ') : [who, extOf(f.path)].filter(Boolean).join(' · ')
}
/** The whole days a deleted thing has left before it goes for good. */
export function binLeft(gone: string | null, nowMs: number): number {
  const at = Date.parse(gone ?? '')
  return Number.isFinite(at) ? Math.min(BIN_DAYS, Math.max(0, Math.ceil((at + BIN_DAYS * 86400000 - nowMs) / 86400000))) : BIN_DAYS
}
/** "Google Drive", "Dropbox", else the address's host. */
export function linkHost(url: string | null): string {
  if (!url) return 'Link'
  try {
    const h = new URL(url).hostname.replace(/^www\./, '')
    return /(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$/.test(h) ? 'Google Drive' : /(^|\.)dropbox\.com$/.test(h) ? 'Dropbox' : h
  } catch {
    return 'Link'
  }
}
/** A link as it was pasted: https:// put before one without — null for what is no address. */
export function linkOf(typed: string): string | null {
  const t = typed.trim()
  if (!t || /\s/.test(t)) return null
  const url = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(url)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && url.length <= 1000 ? url : null
  } catch {
    return null
  }
}

// ── Where the page is ─────────────────────────────────────────────────────────────

/** The companies, one company, one folder, or what was deleted (of one company, or of all). */
export type LibAt = { t: 'home' } | { t: 'co'; id: string } | { t: 'dir'; id: string } | { t: 'bin'; co: string | null }

/** The place an address asks for: ?co=CAR, ?folder=<id>, ?bin=1 — what is not there any more is the companies. */
export function libAt(ix: LibIx, p: { co?: string | null; folder?: string | null; bin?: string | null }): LibAt {
  const co = p.co ? ix.tree.subs.find(s => s.code === p.co!.toUpperCase()) : undefined
  if (p.bin) return { t: 'bin', co: co?.id ?? null }
  if (ix.dir(p.folder)) return { t: 'dir', id: p.folder! }
  return co ? { t: 'co', id: co.id } : { t: 'home' }
}
/** Whose it is. */
export const coAt = (ix: LibIx, at: LibAt): LibCo | undefined => ix.co(at.t === 'co' ? at.id : at.t === 'dir' ? ix.dir(at.id)?.sub : at.t === 'bin' ? at.co : null)

/** The address of a place — with a search on it, a file open on it. */
export function libHref(ix: LibIx, at: LibAt, on: { q?: string; file?: string | null } = {}): string {
  const sp = new URLSearchParams()
  const co = coAt(ix, at)
  if (at.t === 'dir') sp.set('folder', at.id)
  else if (co) sp.set('co', co.code)
  if (at.t === 'bin') sp.set('bin', '1')
  if (on.q?.trim()) sp.set('q', on.q.trim())
  if (on.file) sp.set('file', on.file)
  const s = sp.toString()
  return s ? `/marketing/library?${s}` : '/marketing/library'
}

export type LibSort = 'day' | 'name' | 'kind' | 'by'
/** What mkt_lib_list is asked. */
export interface LibAsk {
  in: 'folder' | 'recent' | 'find' | 'missing' | 'ids' | 'bin'
  folder?: string
  sub?: string
  q?: string
  kinds?: readonly LibKind[]
  sort?: LibSort
  down?: boolean
  from?: number
  take?: number
  ids?: readonly string[]
  /** With what an AI reads in each. */
  full?: boolean
}
/** The newest a page shows where a folder has none of its own: two rows of the widest window. */
export const RECENT = 24

/** The files of a place: a folder's own; where there are none, the newest of what is in it; a search's, over a whole company. */
export function askOf(ix: LibIx, at: LibAt, o: { q?: string; sort?: LibSort; down?: boolean; kinds?: readonly LibKind[] } = {}): LibAsk {
  const sub = coAt(ix, at)?.id
  const more = { ...(o.kinds ? { kinds: o.kinds } : {}), ...(sub ? { sub } : {}) }
  const by = { sort: o.sort ?? 'day', down: o.down ?? true }
  if (o.q?.trim()) return { in: 'find', q: o.q.trim(), ...more, ...by }
  if (at.t === 'bin') return { in: 'bin', ...more }
  if (at.t !== 'dir') return { in: 'recent', ...more, take: RECENT }
  const d = ix.dir(at.id)
  if (d && !d.n && ix.inside(at.id).length) return { in: 'recent', folder: at.id, ...more, take: RECENT }
  return { in: 'folder', folder: at.id, ...(o.kinds ? { kinds: o.kinds } : {}), ...by }
}
export const askKey = (a: LibAsk) => JSON.stringify([a.in, a.folder ?? '', a.sub ?? '', (a.q ?? '').toLowerCase(), a.kinds ?? '', a.sort ?? '', a.down ?? '', a.ids ?? ''])

const wordsOf = (q: string) => q.trim().toLowerCase().split(/\s+/).filter(Boolean)
/** The folders and, over all of them, the companies a search names. */
export function findDirs(ix: LibIx, q: string, co?: string): { cos: LibCo[]; dirs: LibDir[] } {
  const words = wordsOf(q)
  if (!words.length) return { cos: [], dirs: [] }
  const fits = (said: string) => words.every(w => said.toLowerCase().includes(w))
  return {
    cos: co ? [] : ix.tree.subs.filter(s => fits(s.name)),
    dirs: ix.tree.folders.filter(d => (!co || d.sub === co) && words.some(w => d.name.toLowerCase().includes(w))
      && fits([ix.co(d.sub)?.name, ...ix.way(d.id).map(x => x.name)].join(' '))),
  }
}

// ── A guest's link ────────────────────────────────────────────────────────────────

/** How long a link works, as it is picked. */
export const SHARE_FOR: readonly { key: ShareExpiry; label: string }[] = [
  { key: '24h', label: '24 hours' }, { key: '7d', label: '7 days' }, { key: '30d', label: '30 days' }, { key: 'never', label: 'No end' },
]
export const isShareCode = (code: string) => /^[0-9a-f]{32}$/.test(code)
/** The live link of a file or a folder, if it has one. */
export const shareOf = (tree: Pick<LibTree, 'shares'>, kind: 'file' | 'folder', id: string) => tree.shares.find(s => s.kind === kind && s.id === id) ?? null
/** Its address: the portal's own, /l/<code>. */
export const shareAddress = (origin: string, code: string) => `${origin.replace(/\/+$/, '')}/l/${code}`
/** When it ends, the office's: "Expires Fri 31 Oct, 10:22" — or "Never expires". */
export function shareEnds(expires: string | null): string {
  if (!expires) return 'Never expires'
  const t = officeTime(expires)
  return t?.isValid() ? `Expires ${longDay(t.format('YYYY-MM-DD'))}, ${t.format('HH:mm')}` : ''
}

// ── A company's page, and who changed it ──────────────────────────────────────────

/** One change of a company's page: who, when (the office's), what. */
export interface CoChange { id: number; at: string; who: string; lines: string[] }

/** A company's history (the user, 2026-10-24: "人人都能改 · but with audit log, who changes before, and change what") from
 * audit_changes() over mkt_subsidiaries, the newest first. */
export function coHistory(list: unknown): CoChange[] {
  const said = (v: string) => (v.trim() ? `“${v.trim()}”` : '–')
  const out: CoChange[] = []
  for (const r of rows(list)) {
    const op = str(r.op)
    if (op !== 'UPDATE' && op !== 'INSERT') continue
    const was = isObj(r.old_row) ? r.old_row : {}
    const now = isObj(r.new_row) ? r.new_row : {}
    const a = isObj(was.profile) ? was.profile : {}
    const b = isObj(now.profile) ? now.profile : {}
    const lines: string[] = []
    const moved = (k: string) => str(was[k]) !== str(now[k])
    const put = (name: string, x: string, y: string) => { if (x !== y) lines.push(!x ? `${name} added` : !y ? `${name} taken off` : `${name} changed`) }
    if (op === 'INSERT') lines.push('Added')
    else {
      if (moved('name')) lines.push(`Name: ${said(str(was.name))} → ${said(str(now.name))}`)
      if (moved('dot')) lines.push(`Colour: ${colourName(str(was.dot)) || '–'} → ${colourName(str(now.dot)) || '–'}`)
      if (typeof was.offered === 'boolean' && was.offered !== now.offered) lines.push(now.offered ? 'Offered for new work' : 'Not offered for new work')
      put('Logo', str(a.avatar_path), str(b.avatar_path))
      put('Background', str(a.cover) || str(a.banner_path), str(b.cover) || str(b.banner_path))
      if (str(a.vision) !== str(b.vision)) lines.push(`Vision: ${said(str(a.vision))} → ${said(str(b.vision))}`)
      if (str(a.mission) !== str(b.mission)) lines.push(`Mission: ${said(str(a.mission))} → ${said(str(b.mission))}`)
      put('Brand book', str(a.book), str(b.book))
    }
    if (!lines.length) continue
    const at = officeTime(str(r.occurred_at))
    out.push({
      id: num(r.id), at: at?.isValid() ? `${shortDay(at.format('YYYY-MM-DD'))}, ${at.format('HH:mm')}` : '',
      who: str(r.actor_name) || (str(r.actor_id) ? 'Removed account' : 'System'), lines,
    })
  }
  return out.sort((x, y) => y.id - x.id)
}

// ── A subsidiary's next dates (the connector's *coming up*) ────────────────────────

export interface SchedItem { id: string; day: string; label: string; title: string; trackId: string | null }

/** Its next n dates — stages due and runs to open, not done, from today on: "Thu 5 Nov" · "Year-End Video · Shoot". */
export function libSchedule(events: readonly CalEvent[], sub: string, today: string, n = 3): SchedItem[] {
  return events
    .filter(e => e.sub?.id === sub && e.day >= today && e.tone !== 'done')
    .slice(0, n)
    .map(e => ({
      id: e.id,
      day: e.day,
      label: longDay(e.day),
      trackId: e.trackId,
      // "Stage 2 · Shoot" → the stage's name; "Run 3 opens · Plan" → "run 3".
      title: `${e.title} · ${e.recur ? e.line2.replace(/^Run (\d+) opens.*$/, 'run $1') : e.line2.replace(/^Stage \d+ · /, '')}`,
    }))
}

// ── A Library file on a task (⑥-4) ─────────────────────────────────────────────────

/** A file put on a task — the Library's own (no copy): where it is, or where a link points; its folder; who put it there. */
export interface TaskFile { id: string; name: string; path: string | null; url: string | null; size: number; mime: string; folder: string; by: string; at: string }

/** mkt_task_library(project) — and mkt_task_attach's / mkt_task_detach's answers. */
export function taskFilesFromRow(v: unknown): TaskFile[] {
  return rows(v).filter(f => str(f.id) && (inBucket(f.path) || str(f.url))).map(f => ({
    id: str(f.id), name: str(f.name), path: inBucket(f.path), url: orNull(f.url), size: num(f.size), mime: str(f.mime), folder: str(f.folder), by: calledName(str(f.by)), at: str(f.at),
  }))
}

// ── Saved as one ZIP ──────────────────────────────────────────────────────────────

/** Several files, or a folder, saved as one ZIP: made in the browser — one made by a function stops at 4.5 MB — so for 1 GB
 * at most, the browser keeping every file until it is saved. */
export const ZIP_MAX_BYTES = 1024 * 1024 * 1024

// eslint-disable-next-line no-control-regex -- a name may carry control characters no file system takes
const plain = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Each file's name inside the ZIP, as its *Download* names it (its name, its extension), in the folder it stands in; a
 * second of one name — in any letters — numbered "(2)", a character no file system takes made a space. */
export function zipNames(list: readonly (Pick<LibFile, 'name' | 'path'> & { in?: readonly string[] })[]): string[] {
  const used = new Set<string>()
  return list.map(f => {
    const ext = extOf(f.path).toLowerCase()
    const at = (f.in ?? []).map(d => `${plain(d) || 'Folder'}/`).join('')
    const base = `${at}${plain(f.name) || 'file'}`
    let name = `${base}.${ext}`
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} (${k}).${ext}`
    used.add(name.toLowerCase())
    return name
  })
}

// ── A file's place in the bucket ──────────────────────────────────────────────────

/** A name safe in a path: letters, digits, dot, dash, underscore; its ending kept; never empty. */
export function tidyFileName(name: string): string {
  const m = /^(.*?)(\.[a-z0-9]{1,6})?$/i.exec(name.trim())
  const stem = (m?.[1] ?? '').normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 100)
  return `${stem || 'file'}${(m?.[2] ?? '').toLowerCase()}`
}
/** library/<uuid>/<name> — the bucket's INSERT policy asks for library/, the Library's row for this shape. */
export const libraryPath = (fileName: string, uuid: string) => `library/${uuid}/${tidyFileName(fileName)}`
/** Beside it, the pictures made of it (`~` is in no tidied name): the small one every list draws, the larger one its window
 * opens, and — where that one is larger than an AI needs — the one it is shown (readSize), which the Library's row does not
 * name. `cut`: nothing stands round what is on it, and the small one's name says so (drawnWhole). */
export const smallPaths = (path: string, cut = false) => {
  const at = path.split('/').slice(0, 2).join('/')
  return { preview: `${at}/preview~${cut ? 'cut' : ''}.webp`, look: `${at}/look~.webp`, read: `${at}/read~.webp` }
}
/** brand/<uuid>/<name> — a company's logo, or a background put there for it. */
export const brandPath = (fileName: string, uuid: string) => `brand/${uuid}/${tidyFileName(fileName)}`
/** Files a stage, or a sub-task, holds at most (the database's twenty). */
export const STAGE_MAX_FILES = 20
/** The name a file is listed under: its own, without its ending. */
export const listedName = (fileName: string) => fileName.replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[\s_]+/g, ' ').trim().slice(0, 200) || 'File'
