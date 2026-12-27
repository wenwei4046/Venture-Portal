// Meeting minutes that stand on their own (Marketing View v2, 2026-12-27 — note 09, migs 20261227060000, 20261227220000): what the
// page draws — the day, who writes, who was there, the sections of the template they were started from, who signed once they are
// done —, what of it is sent — only what changed —, and what stands on the screen once somebody else wrote in them meanwhile:
// nothing either typed is lost. A list goes line by line, each by a key of its own; a text both wrote in keeps both. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { tidyFileName } from './library'
import { MINUTES_COL_TYPES, minutesFieldFromRow, startRows, type MinutesCol, type MinutesColType, type MinutesField } from './minutes'

// ── The sections ─────────────────────────────────────────────────────────────────

/** What a section can be. The last three only a template of the older builder has: they are drawn, and offered to nobody. */
export type PartKind = 'text' | 'points' | 'decide' | 'action' | 'table' | 'date' | 'place' | 'photo' | 'file' | 'number' | 'people' | 'period'
export const PARTS: Record<PartKind, { name: string; icon: IconName }> = {
  text: { name: 'Text', icon: 'text' }, points: { name: 'Discussion', icon: 'list' }, decide: { name: 'Decisions', icon: 'decide' }, action: { name: 'Action items', icon: 'task' },
  table: { name: 'Table', icon: 'table' }, date: { name: 'Date', icon: 'date' }, place: { name: 'Location', icon: 'place' }, photo: { name: 'Photo', icon: 'photo' },
  file: { name: 'File', icon: 'file' }, number: { name: 'Number', icon: 'hash' }, people: { name: 'People', icon: 'user' }, period: { name: 'Period', icon: 'cal' },
}
export const PART_KINDS = ['text', 'points', 'decide', 'action', 'table', 'date', 'place', 'photo', 'file'] as const satisfies readonly PartKind[]
export const COLS: Record<MinutesColType, { name: string; icon: IconName }> = {
  Text: { name: 'Text', icon: 'text' }, Number: { name: 'Number', icon: 'hash' }, Person: { name: 'Person', icon: 'user' }, Date: { name: 'Date', icon: 'date' },
}
const col = (name: string, type: MinutesColType): MinutesCol => ({ name, type })
/** The columns of the lists that have their own. */
export const OWN_COLS: Partial<Record<PartKind, readonly MinutesCol[]>> = {
  points: [col('Topic', 'Text'), col('Notes', 'Text')], decide: [col('Decision', 'Text')], action: [col('What', 'Text'), col('Who', 'Person'), col('Due', 'Date')],
}
export const TABLE_COLS: readonly MinutesCol[] = [col('Item', 'Text'), col('Note', 'Text')]

export interface MinPart {
  /** The field's id: a comment stands on it. */
  k: string
  t: PartKind
  name: string
  req: boolean
  help: string
  cols: readonly MinutesCol[]
  /** What is already written in it when new minutes start. */
  pre: Val
  /** Its lines are the template's: none is added or taken off. */
  fixed: boolean
  /** The older builder's open grid, which keeps its columns with what is in it. */
  free: boolean
}
/** One line of a list or a table: a cell a column, and a key of its own, kept for good. */
export interface Line { id: string; c: readonly string[] }
/** `look`: a small picture of it, for its tile. */
export interface MinFile { path: string; name: string; size: number; mime: string; look?: string }
/** What is in a section: words, a day (`2026-12-28`), a period (`from|to`); lines; files. People are lines of one id each. */
export type Val = string | readonly Line[] | readonly MinFile[]
export type Vals = Readonly<Record<string, Val>>

const LINES: readonly PartKind[] = ['points', 'decide', 'action', 'table', 'people']
export const isLines = (t: PartKind) => LINES.includes(t)
export const isFiles = (t: PartKind) => t === 'photo' || t === 'file'
export const isGrid = (t: PartKind) => t === 'action' || t === 'table'
export const lines = (v: Val | undefined): readonly Line[] => (Array.isArray(v) ? (v as readonly (Line | MinFile)[]).filter((x): x is Line => 'c' in x) : [])
export const files = (v: Val | undefined): readonly MinFile[] => (Array.isArray(v) ? (v as readonly (Line | MinFile)[]).filter((x): x is MinFile => 'path' in x) : [])
export const word = (v: Val | undefined): string => (typeof v === 'string' ? v : '')

let seq = 0
/** A line's key: letters and digits, as the database takes them (≤ 24), and nobody else's. */
export const lineKey = () => `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${(seq++).toString(36)}`.slice(0, 24)
const LINE_KEY = /^[A-Za-z0-9_-]{1,24}$/

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export function kindOf(f: Pick<MinutesField, 'type' | 'ask'>): PartKind | null {
  switch (f.type) {
    case 'Long text': return 'text'
    case 'Short text': return f.ask === 'place' ? 'place' : 'text'
    case 'Table': return f.ask === 'points' || f.ask === 'decide' || f.ask === 'action' ? f.ask : 'table'
    case 'Free space': return 'table'
    case 'Date': return 'date'
    case 'File': return f.ask === 'file' ? 'file' : 'photo'
    case 'Number': return 'number'
    case 'People': return 'people'
    case 'Campaign period': return 'period'
    default: return null
  }
}
/** What of a template's fields stands on the page's top and is no section (`mkt_minutes_on_top`): its title, the project, who was
 * there, the meeting's own day. */
export const onTop = (f: Pick<MinutesField, 'type' | 'name' | 'lock'>) =>
  f.type === 'Title' || f.type === 'Project link' || (f.type === 'People' && f.lock) || (f.type === 'Date' && f.name.trim().toLowerCase() === 'meeting date')

/** A template's field as the page's section; null for one that stands on top, and for the signatures: they stand at the foot, always. */
export function partOf(f: MinutesField): MinPart | null {
  const t = kindOf(f)
  if (!t || onTop(f)) return null
  const cols = f.type === 'Free space' ? TABLE_COLS : f.cols ?? OWN_COLS[t] ?? []
  const pre = f.type === 'Table' && f.rows ? startRows(f).map((c, i): Line => ({ id: `s${i}`, c })) : f.pre ?? ''
  return { k: f.key, t, name: f.name, req: f.req, help: f.help ?? '', cols, pre: isLines(t) || isFiles(t) ? (typeof pre === 'string' ? [] : pre) : pre, fixed: f.type === 'Table' && f.staffRows === false, free: f.type === 'Free space' }
}

// ── What is in them ──────────────────────────────────────────────────────────────

const some = (c: readonly string[]) => c.some(x => x.trim() !== '')
/** The lines something is written on: what is read. */
export const onlyFull = (v: Val | undefined): Line[] => lines(v).filter(l => some(l.c))
/** Something is written in it. */
export function full(v: Val | undefined): boolean {
  if (v === undefined) return false
  if (typeof v === 'string') return v.replace('|', '').trim() !== ''
  return v.some(x => ('c' in x ? some(x.c) : true))
}
const row = (cols: readonly MinutesCol[], c: readonly string[] = [], id = lineKey()): Line => ({ id, c: cols.map((_, i) => c[i] ?? '') })
/** What stands there while nothing is written: one line of a list, two of a table. */
export function blank(p: Pick<MinPart, 't' | 'cols'>): Val {
  if (p.t === 'people' || isFiles(p.t)) return []
  if (!isLines(p.t)) return ''
  return isGrid(p.t) ? [row(p.cols), row(p.cols)] : [row(p.cols)]
}
/** What new minutes start with: what the template has written in it, else a blank one. */
export function started(p: MinPart): Val {
  if (typeof p.pre === 'string' || !lines(p.pre).length) return typeof p.pre === 'string' && p.pre ? p.pre : blank(p)
  return lines(p.pre).map(l => row(p.cols, l.c))
}

/** The files of a section, as they are kept. */
export const filesFromRow = (v: unknown): MinFile[] =>
  objs(v).filter(f => str(f.path)).map(f => ({ path: str(f.path), name: str(f.name) || 'File', size: Number(f.size) || 0, mime: str(f.mime), ...(str(f.look) ? { look: str(f.look) } : {}) }))
/** As the database keeps it (`mkt_minutes.vals`), read for this section. */
export function valOf(p: MinPart, raw: unknown): Val {
  if (p.t === 'people') return strs(raw).map(id => ({ id, c: [id] }))
  if (p.t === 'period') return isObj(raw) ? `${str(raw.from)}|${str(raw.to)}` : ''
  if (isFiles(p.t)) return filesFromRow(raw)
  if (!isLines(p.t)) return str(raw)
  const rows = isObj(raw) && Array.isArray(raw.rows) ? raw.rows.filter(Array.isArray) : null
  // Nobody has written in it: the template's own lines, as the database counts them too.
  if (!rows) return raw == null && lines(p.pre).length ? started(p) : blank(p)
  const ids = isObj(raw) ? strs(raw.ids) : []
  const list = rows.map((r, i) => row(p.cols, r.map(str), LINE_KEY.test(ids[i] ?? '') ? ids[i] : `r${i}`))
  return list.length ? list : blank(p)
}
/** The lines worth sending: one begun and not written on yet is the screen's alone — a table whose lines are set keeps them all. */
const kept = (p: MinPart, v: Val) => (p.fixed ? lines(v) : lines(v).filter(l => some(l.c)))
/** …and as the database takes it. */
export function rawOf(p: MinPart, v: Val): unknown {
  if (p.t === 'people') return lines(v).map(l => l.id)
  if (p.t === 'period') { const [from, to] = word(v).split('|'); return from || to ? { from: from || null, to: to || null } : null }
  if (isFiles(p.t)) return files(v).length ? files(v) : null
  if (!isLines(p.t)) return word(v).trim() ? word(v) : null
  const l = kept(p, v)
  // A list emptied is an empty list: left out, the template's own lines would stand there again.
  return p.free ? { cols: p.cols.map(c => c.name), rows: l.map(x => [...x.c]) } : { rows: l.map(x => [...x.c]), ids: l.map(x => x.id) }
}
const same = (p: MinPart, a: Val, b: Val) => JSON.stringify(rawOf(p, a)) === JSON.stringify(rawOf(p, b))

/** A column's kind, for a table read with none. */
export const colKind = (c: MinutesCol | undefined): MinutesColType => MINUTES_COL_TYPES.find(t => t === c?.type) ?? 'Text'

/** Of an action item: by when. A task is made of it with that day (`mkt_minutes_task`). */
const BY = 2
/** A cell of a line as it is said now. An action item that is a task is due when the task is, wherever that day was changed
 * (Loo, 28 Dec 2026: one due date); what was typed at the meeting stays what it was in the minutes. */
export const cellOf = (p: Pick<MinPart, 't'>, l: Line, i: number, its: Pick<MinLink, 'due'> | undefined): string => (p.t === 'action' && i === BY && its?.due) || (l.c[i] ?? '')
/** …and it is the task's day: changed there, not here. */
export const isTaskDay = (p: Pick<MinPart, 't'>, i: number, its: Pick<MinLink, 'due'> | undefined): boolean => p.t === 'action' && i === BY && !!its?.due

// ── A minutes, whole ─────────────────────────────────────────────────────────────

export interface MinSign { name: string; staff: string | null; at: string }
export interface MinLink { id: string; track: string; title: string; sub: string; /** The line it was made of. */ item: string | null; /** The day it is due. */ due?: string }
export interface MinCamp { id: string; code: string; name: string; sub: string }
/** What can be changed on them, as it stands on the screen. */
export interface MinFields { title: string; on: string; writer: string | null; people: readonly string[]; vals: Vals }
export interface MinDoc extends MinFields {
  id: string
  /** MIN-2612-005; '' until they are kept. */
  code: string
  status: 'draft' | 'completed'
  rev: number
  parts: readonly MinPart[]
  template: { id: string; version: number; name: string; icon: string }
  /** Who was there has to be said. */
  crew: boolean
  /** `by`: whoever was done with them; `also`: whoever else was there and signed, as they did. */
  signed: { by: MinSign | null; also: readonly MinSign[] }
  /** Whoever reads them, by their People record: whose signature is asked of this login. */
  me: string | null
  /** Whoever was there and has no login to sign with. */
  noLogin: readonly string[]
  /** Who changed them last since they were done. */
  edited: MinSign | null
  links: readonly MinLink[]
  camps: readonly MinCamp[]
  /** Everybody in them, by name. */
  names: Readonly<Record<string, string>>
  mine: boolean
  today: string
  updatedAt: string
  updatedBy: string
}

const signOf = (v: unknown): MinSign | null => (isObj(v) && str(v.at) ? { name: str(v.name), staff: str(v.staff) || null, at: str(v.at) } : null)
/** `mkt_minutes.signed`, as every function of minutes answers it. */
export const signedOf = (v: unknown): MinDoc['signed'] =>
  ({ by: signOf(isObj(v) ? v.by : null), also: objs(isObj(v) ? v.also : null).map(signOf).filter((x): x is MinSign => !!x) })

/** `mkt_minutes_whole()`. A project's own minutes are its page's: `intake` says so. */
export function minutesFromDoc(v: unknown): MinDoc | { intake: true; project: string } | null {
  if (!isObj(v) || !str(v.id) || !isObj(v.template)) return null
  if (v.intake === true) return { intake: true, project: str(v.project) }
  const t = v.template
  const fields = (Array.isArray(t.fields) ? t.fields : []).map(minutesFieldFromRow).filter((f): f is MinutesField => !!f)
  const parts = fields.map(partOf).filter((p): p is MinPart => !!p)
  const vals = isObj(v.vals) ? v.vals : {}
  const signed = signedOf(v.signed)
  // Whoever signed too: they may be under People no more.
  const names = Object.fromEntries([...[signed.by, ...signed.also].flatMap(x => (x?.staff ? [[x.staff, x.name]] : [])), ...Object.entries(isObj(v.names) ? v.names : {}).map(([k, n]) => [k, str(n)])])
  return {
    id: str(v.id), code: str(v.code), title: str(v.title), on: str(v.on).slice(0, 10) || str(v.today).slice(0, 10), writer: str(v.writer) || null, people: strs(v.people),
    vals: Object.fromEntries(parts.map(p => [p.k, valOf(p, vals[p.name])])), status: v.status === 'completed' ? 'completed' : 'draft', rev: Number(v.rev) || 1, parts, template: { id: str(t.id), version: Number(t.version) || 1, name: str(t.name), icon: str(t.icon) },
    crew: fields.some(f => f.type === 'People' && f.lock && f.req), signed, me: str(v.me) || null, noLogin: strs(v.noLogin),
    edited: signOf(isObj(v.edited) ? { ...v.edited, name: v.edited.by } : null), links: objs(v.links).map(l => ({ id: str(l.id), track: str(l.trackId), title: str(l.title), sub: str(l.sub), item: str(l.item) || null, due: str(l.due).slice(0, 10) })),
    camps: objs(v.campaigns).map(c => ({ id: str(c.id), code: str(c.code), name: str(c.name), sub: str(c.sub) })), names, mine: v.mine === true,
    today: str(v.today).slice(0, 10), updatedAt: str(v.updatedAt), updatedBy: str(v.updatedBy),
  }
}

/** Whose signatures stand under them once they are done: whoever was done with them, everybody who was there — `sign` null while they have
 * not —, and whoever signed and is said to have been there no more. `before`: they were changed since. `login`: they have one to sign with. */
export function signers(d: Pick<MinDoc, 'signed' | 'people' | 'edited' | 'noLogin'>): { staff: string | null; sign: MinSign | null; before: boolean; login: boolean }[] {
  const { by, also } = d.signed
  const of = new Map([by, ...also].flatMap(x => (x?.staff ? [[x.staff, x] as const] : [])))
  const there = d.people.filter(id => id !== by?.staff)
  return [
    ...(by ? [{ staff: by.staff, sign: by }] : []), ...there.map(id => ({ staff: id, sign: of.get(id) ?? null })),
    ...also.filter(x => !x.staff || (x.staff !== by?.staff && !there.includes(x.staff))).map(x => ({ staff: x.staff, sign: x })),
  ].map(x => ({ ...x, before: !!x.sign && !!d.edited && Date.parse(x.sign.at) < Date.parse(d.edited.at), login: !x.staff || !d.noLogin.includes(x.staff) }))
}
/** This login's own signature is under them. */
export const hasSigned = ({ signed: { by, also }, me }: Pick<MinDoc, 'signed' | 'me'>) => !!me && [by, ...also].some(x => x?.staff === me)
/** …and is asked: they were there, and have not signed. */
export const asksSign = (d: Pick<MinDoc, 'status' | 'signed' | 'people' | 'me'>) => d.status === 'completed' && !!d.me && d.people.includes(d.me) && !hasSigned(d)

export const fieldsOf = (d: MinFields): MinFields => ({ title: d.title, on: d.on, writer: d.writer, people: d.people, vals: d.vals })

/** As the database counts it (`mkt_minutes_missing`): a period has both its days. */
const filled = (p: MinPart, v: Val | undefined) => (p.t === 'period' ? word(v).split('|').filter(Boolean).length === 2 : full(v))
/** What Done still waits for, in the page's order: who was there ('people'), then the sections that have to be filled in. */
export function missing(d: Pick<MinDoc, 'crew' | 'people' | 'parts' | 'vals'>): string[] {
  return [...(d.crew && !d.people.length ? ['people'] : []), ...d.parts.filter(p => p.req && !filled(p, d.vals[p.k])).map(p => p.k)]
}
/** What has to be filled in stays so once they are done: what of it was taken out on the screen since, in the page's order — their title
 * too ('title'): they were done with one. Said at its box; the database would not take it. */
export function emptied(d: MinDoc, now: MinFields): string[] {
  if (d.status === 'draft') return []
  const had = missing(d)
  return [...(d.title.trim() && !now.title.trim() ? ['title'] : []), ...missing({ ...d, people: now.people, vals: now.vals }).filter(k => !had.includes(k))]
}
/** The screen with each of those as it is kept: what is read, and what is sent. */
export function asKept(d: MinDoc, now: MinFields): MinFields {
  const off = emptied(d, now)
  if (!off.length) return now
  return {
    ...now, title: off.includes('title') ? d.title : now.title, people: off.includes('people') ? d.people : now.people,
    vals: { ...now.vals, ...Object.fromEntries(d.parts.filter(p => off.includes(p.k)).map(p => [p.k, d.vals[p.k]])) },
  }
}
/** Read, only what was written shows. */
export const written = (d: Pick<MinDoc, 'parts' | 'vals'>) => d.parts.filter(p => full(d.vals[p.k]))
export const calledMinutes = (title: string) => title.trim() || 'Minutes'
/** Where files let go on the page, and on no section, belong: a photo or a film to the first section for photos, the rest to the first for
 * files — or to the one there is. */
export function partForFile(parts: readonly MinPart[], mime: string): MinPart | null {
  const of = (t: PartKind) => parts.find(p => p.t === t)
  return (/^(image|video)\//.test(mime) ? of('photo') ?? of('file') : of('file') ?? of('photo')) ?? null
}
export const MAX_FILES = 30
/** minutes/<uuid>/<name> — the bucket's INSERT policy and the database ask for this shape. */
export const minutesPath = (fileName: string, uuid: string) => `minutes/${uuid}/${tidyFileName(fileName)}`

/** What of the template's name, else its own, a section says; the word its + makes another of. */
export const partName = (p: Pick<MinPart, 'name' | 't'>) => p.name || PARTS[p.t].name
/** What a line is called: its first words, else its section. */
export const lineName = (p: Pick<MinPart, 'name' | 't' | 'cols'>, l: Line) => l.c.find((c, i) => c.trim() && colKind(p.cols[i]) === 'Text')?.trim().slice(0, 120) || partName(p)
export const another = (p: Pick<MinPart, 'name' | 't'>) => (p.t === 'points' ? 'Topic' : p.t !== 'decide' ? 'Row' : partName(p) === 'Decisions' ? 'Decision' : 'Line')
export const MAX_LINES = 50

// ── What is sent ─────────────────────────────────────────────────────────────────

/** What is sent of them (`mkt_minutes_write`'s patch): the sections by their names, as the database keeps them. */
export interface MinPatch { title?: string; on?: string; writer?: string | null; people?: readonly string[]; vals?: Record<string, unknown> }
const words = (s: string) => s.replace(/\s+/g, ' ')
const set = (l: readonly string[]) => [...l].sort().join()

/** Only what changed. */
export function patchOf(parts: readonly MinPart[], was: MinFields, now: MinFields): MinPatch {
  const patch: MinPatch = {}
  if (words(now.title) !== words(was.title)) patch.title = words(now.title).slice(0, 100)
  if (now.on !== was.on) patch.on = now.on
  if (now.writer !== was.writer) patch.writer = now.writer
  if (set(now.people) !== set(was.people)) patch.people = now.people
  const vals = Object.fromEntries(parts.flatMap(p => {
    const [a, b] = [was.vals[p.k], now.vals[p.k]]
    return b === undefined || (a !== undefined && (a === b || same(p, a, b))) ? [] : [[p.name, rawOf(p, b)]]
  }))
  if (Object.keys(vals).length) patch.vals = vals
  return patch
}
export const nothing = (p: MinPatch) => !Object.keys(p).length
/** Its changes one by one. */
export function partsOf({ vals, ...rest }: MinPatch): MinPatch[] {
  return [...Object.entries(rest).map(([k, v]): MinPatch => ({ [k]: v })), ...Object.entries(vals ?? {}).map(([k, v]): MinPatch => ({ vals: { [k]: v } }))]
}
const all = (l: readonly MinPatch[]): MinPatch => l.reduce<MinPatch>((a, p) => ({ ...a, ...p, ...(a.vals || p.vals ? { vals: { ...a.vals, ...p.vals } } : {}) }), {})
/** What is left to send: what the database would not take (`refused`) waits on the screen until it is written over, and holds nothing
 * else back. */
export function withoutRefused(patch: MinPatch, refused: readonly MinPatch[]): MinPatch {
  const no = new Set(refused.map(p => JSON.stringify(p)))
  return all(partsOf(patch).filter(p => !no.has(JSON.stringify(p))))
}

// ── Two at once ──────────────────────────────────────────────────────────────────

/** Whether two letters belong to one word: a figure changed by two is two figures, never a third. Chinese has a word a letter. */
const LETTER = /[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/
const joined = (a: string | undefined, b: string | undefined) => !!a && !!b && LETTER.test(a) && LETTER.test(b)
/** Where a text was changed, whole words of it, and what stands there now. */
interface Cut { from: number; to: number; put: string }
function cut(was: string, now: string): Cut {
  let from = 0
  while (from < was.length && from < now.length && was[from] === now[from]) from++
  let end = 0
  while (end < was.length - from && end < now.length - from && was[was.length - 1 - end] === now[now.length - 1 - end]) end++
  // Something put in, or taken out, may be read at more than one place — "Also " before "Ask" shares its A —: it is the one between words.
  if (from + end === Math.min(was.length, now.length)) {
    const [long, short] = was.length > now.length ? [was, now] : [now, was]
    for (let i = from, e = end; ; i--, e++) {
      if (![long[i], long[long.length - e]].some((x, n) => joined(n ? long[long.length - e - 1] : long[i - 1], x)) && !joined(short[i - 1], short[i])) { from = i; end = e; break }
      if (!i || long[i - 1] !== long[long.length - e - 1]) break
    }
  }
  while (from > 0 && (joined(was[from - 1], was[from]) || joined(now[from - 1], now[from]))) from--
  while (end > 0 && (joined(was[was.length - 1 - end], was[was.length - end]) || joined(now[now.length - 1 - end], now[now.length - end]))) end--
  return { from, to: was.length - end, put: now.slice(from, now.length - end) }
}
/** A word, a blank, a letter of Chinese. */
const WORDS = /[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+|[\s\S]/g
/** So many words that stand as they were are no accident: what is changed on each side of them is two places. Where words were only put
 * in, or only taken out, each one that stands is enough. */
const RUN = 3
const weight = (l: readonly string[]) => l.reduce((n, x) => n + (LETTER.test(x) ? 1 : x.trim() ? .5 : 0), 0)
/** Put in, or taken out, at more than one place alike ("two mine Sell": before the blank, or behind it): the last of them between words, as
 * `cut` has it, so that the same thing done by both is at the same place. */
function slid(was: string, c: Cut, until: number): Cut {
  let [best, x] = [c, c]
  while ((!x.put || x.from === x.to) && x.to < until && was[x.to] === (x.put || was.slice(x.from, x.to))[0]) {
    x = { from: x.from + 1, to: x.to + 1, put: x.put.slice(1) + x.put.slice(0, 1) }
    const it = x.put || was.slice(x.from, x.to)
    const [before, after] = [was[x.from - 1], was[x.to]]
    if (!joined(before, it[0]) && !joined(it[it.length - 1], after) && !joined(before, after)) best = x
  }
  return best
}
/** Every place a text was changed at. */
export function cuts(was: string, now: string): Cut[] {
  const one = cut(was, now)
  const [a, b] = [was.slice(one.from, one.to), one.put].map(x => x.match(WORDS) ?? [])
  if (!weight(a) || !weight(b) || a.length * b.length > 2e7) return [one]
  // By word: how many of both are the same from there on.
  const w = b.length + 1
  const same = new Uint16Array((a.length + 1) * w)
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i * w + j] = a[i] === b[j] ? same[(i + 1) * w + j + 1] + 1 : Math.max(same[(i + 1) * w + j], same[i * w + j + 1])
  const runs: { a: number; b: number; n: number }[] = []
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] !== b[j]) { if (same[(i + 1) * w + j] >= same[i * w + j + 1]) i++; else j++; continue }
    const last = runs.at(-1)
    if (last && last.a + last.n === i && last.b + last.n === j) last.n++
    else runs.push({ a: i, b: j, n: 1 })
    i++
    j++
  }
  const heavy = (r: { a: number; n: number }) => weight(a.slice(r.a, r.a + r.n))
  const kept = runs.reduce((n, r) => n + heavy(r), 0)
  const least = kept === weight(a) || kept === weight(b) ? .5 : RUN
  const out: Cut[] = []
  let [i, j, at] = [0, 0, one.from]
  for (const r of [...runs.filter(r => heavy(r) >= least), { a: a.length, b: b.length, n: 0 }]) {
    const [old, put] = [a.slice(i, r.a).join(''), b.slice(j, r.b).join('')]
    if (old !== put) { const c = cut(old, put); out.push({ from: at + c.from, to: at + c.to, put: c.put }) }
    at += old.length + a.slice(r.a, r.a + r.n).join('').length
    ;[i, j] = [r.a + r.n, r.b + r.n]
  }
  return out.map((c, n) => slid(was, c, out[n + 1]?.from ?? was.length))
}
/** Every word of the one stands in the other as it is: one's own, kept a moment ago, come back before or behind what was typed since. */
const inWords = (x: string) => `\n${(x.match(WORDS) ?? []).filter(w => w.trim()).join('\n')}\n`
const holds = (x: string, y: string) => x.startsWith(y) || inWords(x).includes(inWords(y))
/** Both wrote in it: each where they wrote; in the same place, theirs and then ours. */
export function mergeText(mine: string, was: string, theirs: string, between = ' '): string {
  if (mine === was || mine === theirs) return theirs
  if (theirs === was) return mine
  const all = [...cuts(was, mine).map(c => ({ ...c, own: true })), ...cuts(was, theirs).map(c => ({ ...c, own: false }))].sort((x, y) => x.from - y.from || x.to - y.to)
  // One took a piece away and the other wrote right after it: that is one place.
  const apart = (x: Cut, y: Cut) => x.from !== y.from && (x.to < y.from || (x.to === y.from && !!x.put && !!y.put))
  let [out, at] = ['', 0]
  while (all.length) {
    const here = [all.shift()!]
    while (all.length && here.some(x => !apart(x, all[0]))) here.push(all.shift()!)
    const [from, to] = [here[0].from, Math.max(...here.map(c => c.to))]
    const [a, b] = [here.filter(c => c.own), here.filter(c => !c.own)]
    const says = (l: readonly Cut[]) => l.reduce((s, c, i) => s + was.slice(i ? l[i - 1].to : from, c.from) + c.put, '') + was.slice(l.length ? l[l.length - 1].to : from, to)
    const [ours, their] = [says(a), says(b)]
    const alike = a.length === 1 && b.length === 1 && a[0].from === b[0].from && a[0].to === b[0].to
    out += was.slice(at, from) + (!b.length || (alike && holds(ours, their)) ? ours : !a.length || ours === their || (alike && holds(their, ours)) ? their
      : !ours.trim() || !their.trim() ? (their.trim() ? their : ours) : their + (/\s$/.test(their) || /^\s/.test(ours) ? '' : between) + ours)
    at = to
  }
  return out + was.slice(at)
}
const sameLine = (a: Line, b: Line) => a.c.join('\u0000') === b.c.join('\u0000')
/** Line by line: one we took off goes unless they wrote on it since; one they took off stays only if we did; one both wrote on is
 * merged cell by cell — words keep both, a person or a day is ours. New ones stand under the line they were written under. */
function mergeLines(mine: readonly Line[], was: readonly Line[], theirs: readonly Line[], cols: readonly MinutesCol[]): Line[] {
  const by = (l: readonly Line[]) => new Map(l.map(x => [x.id, x]))
  const [m, w, t] = [by(mine), by(was), by(theirs)]
  const out = theirs.flatMap((x): Line[] => {
    const own = m.get(x.id)
    const old = w.get(x.id)
    if (!own) return old && sameLine(old, x) ? [] : [x]
    if (sameLine(own, x)) return [own]
    // Made here, and nobody here knows that it had arrived: it was blank before.
    const from = old ?? { id: x.id, c: x.c.map(() => '') }
    if (sameLine(own, from) || sameLine(x, from)) return [sameLine(x, from) ? own : x]
    return [{ id: x.id, c: x.c.map((c, i) => (own.c[i] === from.c[i] ? c : c === from.c[i] ? own.c[i] : colKind(cols[i]) === 'Text' ? mergeText(own.c[i], from.c[i], c) : own.c[i])) }]
  })
  mine.forEach((x, i) => {
    if (t.has(x.id)) return
    const old = w.get(x.id)
    if (old && some(old.c) && sameLine(old, x)) return
    const under = i ? out.findIndex(y => y.id === mine[i - 1].id) : -1
    if (i && under < 0) out.push(x)
    else out.splice(under + 1, 0, x)
  })
  return out
}
const mergeSet = (mine: readonly string[], was: readonly string[], theirs: readonly string[]) =>
  [...theirs.filter(x => mine.includes(x) || !was.includes(x)), ...mine.filter(x => !theirs.includes(x) && !was.includes(x))]

/** What stands on the screen (`mine`), typed over `was`, now that it reads `theirs`. */
export function rebase(parts: readonly MinPart[], mine: MinFields, was: MinFields, theirs: MinFields): MinFields {
  const vals = Object.fromEntries(parts.map((p): [string, Val] => {
    const [a, b, c] = [mine.vals[p.k] ?? blank(p), was.vals[p.k] ?? blank(p), theirs.vals[p.k] ?? blank(p)]
    // Kept as it stands: the same, but for a line begun and not written on yet.
    if (same(p, a, c)) return [p.k, a]
    if (same(p, a, b)) return [p.k, c]
    if (typeof a === 'string' || typeof b === 'string' || typeof c === 'string') {
      return [p.k, p.t === 'text' || p.t === 'place' ? mergeText(word(a), word(b), word(c), p.t === 'text' ? '\n' : ' ') : a]
    }
    if (isFiles(p.t)) {
      const [x, y, z] = [files(a), files(b), files(c)]
      const paths = mergeSet(x.map(f => f.path), y.map(f => f.path), z.map(f => f.path))
      return [p.k, paths.map(k => [...z, ...x].find(f => f.path === k)!)]
    }
    if (p.t === 'people') return [p.k, mergeSet(lines(a).map(l => l.id), lines(b).map(l => l.id), lines(c).map(l => l.id)).map(id => ({ id, c: [id] }))]
    // Lines begun here and not written on yet are nobody's to merge, but they stay where they stand; one that was emptied here was empty.
    const both = mergeLines(lines(a), lines(b), kept(p, c), p.cols)
    return [p.k, both.length ? both : blank(p)]
  }))
  return {
    title: words(mine.title) === words(theirs.title) ? mine.title : mergeText(mine.title, was.title, theirs.title).slice(0, 100),
    on: mine.on === was.on ? theirs.on : mine.on, writer: mine.writer === was.writer ? theirs.writer : mine.writer, people: mergeSet(mine.people, was.people, theirs.people), vals,
  }
}

/** A save nobody answered, once the minutes are read again: what of it stands there (`sent`) had arrived — whatever somebody else has put on
 * top of it since: put there once more, it would change nothing —, so that is what the rest was typed over; the other parts were typed
 * over what was known before. */
export function arrived(parts: readonly MinPart[], was: MinFields, sent: MinFields, there: MinFields): MinFields {
  const put = rebase(parts, sent, was, there)
  return {
    title: words(put.title) === words(there.title) ? sent.title : was.title, on: put.on === there.on ? sent.on : was.on, writer: put.writer === there.writer ? sent.writer : was.writer,
    people: set(put.people) === set(there.people) ? sent.people : was.people,
    vals: Object.fromEntries(parts.map(p => { const b = blank(p); return [p.k, (same(p, put.vals[p.k] ?? b, there.vals[p.k] ?? b) ? sent : was).vals[p.k] ?? b] })),
  }
}

// ── New minutes ──────────────────────────────────────────────────────────────────

/** A template as New Minutes offers it (`mkt_minutes_picker`): what was last saved. */
export interface MinPick { id: string; version: number; name: string; icon: string; people: string[]; crew: boolean; title: string; parts: MinPart[] }
export function picksFromRow(v: unknown): MinPick[] {
  return objs(v).flatMap((t): MinPick[] => {
    const fields = (Array.isArray(t.fields) ? t.fields : []).map(minutesFieldFromRow).filter((f): f is MinutesField => !!f)
    const name = str(t.name)
    if (!str(t.id) || !name || !Number.isInteger(t.version)) return []
    const head = fields.find(f => f.type === 'Title')?.name.trim() ?? ''
    return [{
      id: str(t.id), version: t.version as number, name, icon: str(t.icon), people: strs(t.people),
      crew: fields.some(f => f.type === 'People' && f.lock && f.req), title: head === name ? '' : head, parts: fields.map(partOf).filter((p): p is MinPart => !!p),
    }]
  })
}

/** Where new ones open: under an id of the browser's own, with what they start from. */
export function newMinutesHref(id: string, template: string, { task, campaign, day }: { task?: string; campaign?: string; day?: string } = {}): string {
  const q = new URLSearchParams({ template, ...(task ? { task } : {}), ...(campaign ? { campaign } : {}), ...(day ? { day } : {}) })
  return `/marketing/meeting-minutes/${id}?${q}`
}
/** New minutes, as they stand before anything is typed: what the template has, today, written by whoever starts them — with whoever is
 * always there and still on the team (`team`), else with them alone. Nothing is kept yet; `id` is what they will be kept under.
 * `name`: what whoever starts them is called: they may be on nobody's team here. */
export function newMinutes(id: string, pick: MinPick, by: { me: string | null; name?: string; team: readonly string[]; today: string; day?: string; links: readonly MinLink[]; camps: readonly MinCamp[] }): MinDoc {
  const always = pick.people.filter(x => by.team.includes(x))
  return {
    id, code: '', title: pick.title || pick.name, on: by.day || by.today, writer: by.me, people: always.length || !by.me ? always : [by.me], status: 'draft', rev: 0, parts: pick.parts,
    vals: Object.fromEntries(pick.parts.map(p => [p.k, started(p)])), template: { id: pick.id, version: pick.version, name: pick.name, icon: pick.icon },
    crew: pick.crew, signed: { by: null, also: [] }, me: by.me, noLogin: [], edited: null, links: by.links, camps: by.camps,
    names: by.me && by.name ? { [by.me]: by.name } : {},
    mine: true, today: by.today, updatedAt: '', updatedBy: '',
  }
}
/** All of new minutes, for the write that makes them: the template's own words too, and what the database fills in by itself left out. */
export function firstPatch(d: MinDoc, now: MinFields): MinPatch & { template: string; version: number; tasks: string[]; campaign: string | null } {
  // A list emptied before the first word is kept is sent empty: left out, the template's own lines would stand there again.
  const vals = Object.fromEntries(d.parts.filter(p => full(now.vals[p.k]) || lines(p.pre).length > 0).map(p => [p.name, rawOf(p, now.vals[p.k])]))
  return {
    template: d.template.id, version: d.template.version, tasks: d.links.map(l => l.id), campaign: d.camps[0]?.id ?? null,
    title: words(now.title).slice(0, 100), on: now.on, writer: now.writer, people: now.people, ...(Object.keys(vals).length ? { vals } : {}),
  }
}
