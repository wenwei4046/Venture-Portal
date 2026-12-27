// Comments (Marketing View v2, 2026-12-27 — note 07; the prototype's `Talk`): a conversation on one part of a task, a campaign
// or minutes, or on the whole of it. A part goes by a key that outlives an edit — never by its place on the screen —, a spot on
// a photo by where it is on the photo as it was shot, so it stands on the same spot in a tile that crops it, on a phone and
// large. The database (mig 20261227040000) says who said what, whom it told and what is unread. Pure.

import { calledName, noticeAge, personHue } from './shell'
import { thingsFromRows, thingsOf, type Thing } from './things'

export type TalkKind = 'task' | 'campaign' | 'minutes'

export interface TalkSay {
  id: string
  /** Their People record; null for a login nobody's record names. */
  by: string | null
  who: string
  mine: boolean
  body: string
  /** Those named with @. */
  names: string[]
  /** What its words mean by a #, as each is called now. */
  things?: Thing[]
  at: string
}
export interface TalkThread {
  id: string
  part: string
  /** The part's name as it was; '' for the whole page. */
  name: string
  /** Where on a photo, as it was shot: 0 to 1 from its left and its top. */
  x: number | null
  y: number | null
  quote: string | null
  /** Written on a sub-task that was taken back since: what it was called. */
  gone: string | null
  doneAt: string | null
  doneBy: string | null
  /** Unread to whoever looks. */
  fresh: boolean
  says: TalkSay[]
}
export interface TalkPerson { id: string; name: string; full: string; hue: number; login: boolean }
export interface TalkDoc {
  kind: TalkKind
  id: string
  code: string
  name: string
  /** The login, and its People record. */
  user: string
  me: string | null
  /** A manager of Marketing's: may delete anybody's comment. */
  manage: boolean
  /** The conversations all of which was deleted: who did. */
  cut: Readonly<Record<string, string>>
  people: TalkPerson[]
  /** The one last spoken in first. */
  threads: TalkThread[]
}

/** The open conversations of one page, for its row in a list. */
export interface TalkCount { n: number; fresh: boolean; /** The one, when there is one. */ one: string | null }
export type TalkCounts = ReadonlyMap<string, TalkCount>

/** What a new conversation stands on. */
export interface TalkSpot { part: string; name: string; x: number | null; y: number | null; quote: string | null }

export const SAY_MAX = 600
/** What was typed, as the database keeps it. */
export const asSaid = (words: string) => words.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
/** How long the database counts it: by its letters, a pictograph as one. */
export const sayLength = (words: string) => [...words.trim()].length
export const QUOTE_MAX = 160

// ── As the database answers ──

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : [])
const part01 = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : null)
const KINDS: readonly TalkKind[] = ['task', 'campaign', 'minutes']

export function talkFromRow(v: unknown): TalkDoc | null {
  if (!isObj(v) || !isObj(v.doc) || !str(v.doc.id)) return null
  const d = v.doc
  const things = thingsFromRows(v.things)
  return {
    kind: KINDS.find(k => k === d.kind) ?? 'task', id: str(d.id), code: str(d.code), name: str(d.name), user: str(v.user), me: strOrNull(v.me), manage: v.manage === true,
    cut: Object.fromEntries(Object.entries(isObj(v.cut) ? v.cut : {}).filter(([, who]) => str(who)).map(([id, who]) => [id, calledName(str(who))])),
    people: list(v.people).filter(p => str(p.id)).map(p => ({
      id: str(p.id), name: calledName(str(p.first) || str(p.full)), full: calledName(str(p.full)), hue: personHue(str(p.id)), login: p.login === true,
    })),
    threads: list(v.threads).filter(t => str(t.id)).map((t): TalkThread => {
      const [x, y] = [part01(t.x), part01(t.y)]
      return {
        id: str(t.id), part: str(t.part) || PART_TOP, name: str(t.name), x: y === null ? null : x, y: x === null ? null : y, quote: strOrNull(t.quote), gone: strOrNull(t.gone),
        doneAt: strOrNull(t.doneAt), doneBy: t.doneBy ? calledName(str(t.doneBy)) : null, fresh: t.fresh === true,
        says: list(t.says).filter(m => str(m.id)).map((m): TalkSay => ({
          id: str(m.id), by: strOrNull(m.by), who: calledName(str(m.who)) || 'Somebody', mine: m.mine === true, body: str(m.body),
          names: Array.isArray(m.names) ? m.names.filter((x): x is string => typeof x === 'string') : [], at: str(m.at),
          ...(thingsOf(str(m.body), things).length ? { things: thingsOf(str(m.body), things) } : {}),
        })),
      }
    }).filter(t => t.says.length),
  }
}

export const talkCountsFromRow = (v: unknown): TalkCounts =>
  new Map(list(isObj(v) ? v.rows : null).filter(r => str(r.doc) && Number(r.n) > 0).map(r => [str(r.doc), { n: Number(r.n), fresh: r.fresh === true, one: strOrNull(r.one) }]))

// ── Where a conversation is ──

/** What a line of the bell goes by when it is about the team's chat (mig 20261227210500), and where that is. */
export const TEAM_CHAT = 'chat'
export const TEAM_CHAT_HREF = '/marketing?chat=team'
/** The page an ID is of: a campaign's, minutes', the team's chat, else a task's. */
export function talkPage(code: string): string {
  const id = encodeURIComponent(code)
  return code === TEAM_CHAT ? TEAM_CHAT_HREF : /^CMP-/i.test(code) ? `/marketing/campaigns/${id}` : /^MIN-/i.test(code) ? `/marketing/meeting-minutes/${id}` : `/marketing/projects/${id}`
}
/** …with that conversation open on it, or — none named — the list of them all. */
export const talkHash = (thread: string | null | undefined) => (thread ? `#talk-${thread}` : '#talk')
export const talkHref = (code: string, thread?: string | null) => talkPage(code) + talkHash(thread)
/** What an address asks to open. */
export function talkAsked(hash: string): { id: string } | { list: true } | null {
  const m = /^#talk(?:-([0-9a-f-]{36}))?$/i.exec(hash)
  return m && (m[1] ? { id: m[1].toLowerCase() } : { list: true })
}

// ── The parts ──
//
//   top · brief · s:<stage's index> · f:<stage's index>:<field's index>:<its name> · offer:<its id> · product:<its key> ·
//   photo:<its id> · p:<a section of minutes> · any of them with |<file> for one of several photos in it, |<line> for a line of its list

export const PART_TOP = 'top'
const KEY_MAX = 200
export const stagePart = (stage: number) => `s:${stage}`
/** `|` tells a photo apart from its field, so a name has none. */
export const fieldPart = (stage: number, i: number, label: string) => `f:${stage}:${i}:${label.replace(/\|/g, '/').slice(0, KEY_MAX)}`
/** One photo of a part: by the folder it was sent under, which is its own, or its file's name. */
export const filePart = (part: string, path: string) => `${part}|${/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(path)?.[0].toLowerCase() ?? path.split('/').at(-1)?.slice(-60) ?? ''}`

/** A section of minutes, and one line of its list: by the keys they have for good. */
export const minPart = (k: string) => `p:${k}`
export const linePart = (part: string, line: string) => `${part}|${line}`

const FIELD = /^f:(\d+):(\d+):([^]*)$/
/** What a key falls back on while its own part is not on the page: the photo's field, the field's stage, the offer's row, the page. */
export function partsAbove(part: string): string[] {
  const out: string[] = []
  let at = part
  while (at && at !== PART_TOP) {
    const file = at.lastIndexOf('|')
    const field = FIELD.exec(at)
    at = file > 0 ? at.slice(0, file) : field ? stagePart(+field[1]) : /^[sp]:/.test(at) ? '' : at.includes(':') ? at.slice(0, at.indexOf(':')) : ''
    if (at) out.push(at)
  }
  return [...out, PART_TOP]
}

/** Where a conversation stands among the parts that are on the page: on its own; on the field of that name in its stage, or in
 * that place under another name; else on what its part was in; at last on the whole page. It is never lost. */
export function standsOn(part: string, there: ReadonlySet<string>): string {
  if (there.has(part)) return part
  for (const key of [part, ...partsAbove(part)]) {
    if (there.has(key)) return key
    const f = FIELD.exec(key)
    if (!f || key.lastIndexOf('|') > 0) continue
    const near = [...there].map(k => FIELD.exec(k)).filter((k): k is RegExpExecArray => !!k && k[1] === f[1] && !k[0].includes('|'))
    const same = near.find(k => k[3] === f[3]) ?? near.find(k => k[2] === f[2])
    if (same) return same[0]
  }
  return PART_TOP
}

/** The open conversations of each part that is on the page. */
export function byPart(threads: readonly TalkThread[], there: ReadonlySet<string>): Map<string, TalkThread[]> {
  const out = new Map<string, TalkThread[]>()
  // The oldest first, so a new one joins at the end.
  for (const t of [...threads].sort((a, b) => a.says[0].at.localeCompare(b.says[0].at))) {
    if (t.doneAt) continue
    const at = standsOn(t.part, there)
    out.set(at, [...(out.get(at) ?? []), t])
  }
  return out
}

export const openTalks = (threads: readonly TalkThread[]) => threads.filter(t => !t.doneAt)
export const lastSay = (t: TalkThread) => t.says[t.says.length - 1]
export const manyWords = (n: number) => (n ? `${n} comment${n === 1 ? '' : 's'}` : 'Comments')
/** What a conversation is called: its part, as it was; the sub-task it was on, if that is gone. */
export const talkName = (t: Pick<TalkThread, 'name' | 'gone'>) => [t.gone, t.name].filter(Boolean).join(', ')

// ── A spot on a photo ──

export interface Size { w: number; h: number }
/** Where the whole photo lies in the box that shows it, in the box's own measure: one that is cropped begins outside it. */
export function laidIn(box: Size, ratio: number, fit: 'cover' | 'contain'): Size & { x: number; y: number } {
  // Not here yet, a picture has no shape, and its box may have no height.
  const r = [ratio, box.w / box.h].find(n => n > 0 && Number.isFinite(n)) ?? 1
  const w = fit === 'cover' ? Math.max(box.w, box.h * r) : Math.min(box.w, box.h * r)
  const h = w / r
  return { x: (box.w - w) / 2, y: (box.h - h) / 2, w, h }
}
const keep = (v: number, most: number) => Math.min(most, Math.max(0, v))
/** The spot of the photo under a point of the box, to the ten-thousandth, as it is kept. */
export function spotAt(at: { x: number; y: number }, box: Size, ratio: number, fit: 'cover' | 'contain'): { x: number; y: number } {
  const p = laidIn(box, ratio, fit)
  const of = (v: number, from: number, size: number) => +keep((v - from) / (size || 1), 1).toFixed(4)
  return { x: of(at.x, p.x, p.w), y: of(at.y, p.y, p.h) }
}
/** Where a spot stands in the box, in per cent of it; one on a part that is cropped away stands at the edge it is behind. */
export function pinAt(spot: { x: number; y: number }, box: Size, ratio: number, fit: 'cover' | 'contain'): { left: number; top: number } {
  const p = laidIn(box, ratio, fit)
  const of = (v: number, from: number, size: number, most: number) => +(keep(from + v * size, most) / (most || 1) * 100).toFixed(2)
  return { left: of(spot.x, p.x, p.w, box.w), top: of(spot.y, p.y, p.h, box.h) }
}

// ── The words ──

/** @ and the first letters of a name, being typed at `end`: from where, and who that may be. */
export function namesAt(text: string, end: number, people: readonly TalkPerson[], me: string | null): { from: number; people: TalkPerson[] } | null {
  // Not the @ of an address; Chinese stands right before one.
  const m = /(^|[^A-Za-z0-9._%+-])[@＠]([^\s@＠][^\n@＠]{0,24})?$/.exec(text.slice(0, end))
  if (!m) return null
  const typed = (m[2] ?? '').toLowerCase()
  // Written out: what follows is the comment.
  if (people.some(p => typed === `${p.name.toLowerCase()} `)) return null
  const fits = people.filter(p => p.id !== me && (p.name.toLowerCase().startsWith(typed) || (typed && p.full.toLowerCase().startsWith(typed))))
  return fits.length ? { from: end - (m[2] ?? '').length - 1, people: fits.slice(0, 5) } : null
}
/** The words with `it` in the place of what was typed from `from` to `end`, a space after it, and where one goes on writing. */
export const putAt = (text: string, from: number, end: number, it: string): { words: string; caret: number } =>
  ({ words: `${text.slice(0, from)}${it} ${text.slice(end).replace(/^ /, '')}`, caret: from + it.length + 1 })

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** @Wei Lun before @Wei; a longer word that only begins like a name is none. */
function atNames(people: readonly TalkPerson[]): RegExp | null {
  const names = [...new Set(people.map(p => p.name).filter(Boolean))].sort((a, b) => b.length - a.length)
  return names.length ? new RegExp(`([@＠](?:${names.map(escaped).join('|')})(?![A-Za-z0-9]))`, 'gi') : null
}
/** Those a comment names, by their People record; two of one name are both meant. */
export function namedIn(text: string, people: readonly TalkPerson[]): string[] {
  const at = atNames(people)
  if (!at) return []
  const said = new Set([...text.matchAll(at)].map(m => m[1].slice(1).toLowerCase()))
  return people.filter(p => said.has(p.name.toLowerCase())).map(p => p.id)
}
/** The words of a comment, those it names told apart. */
export function sayBits(text: string, names: readonly string[], people: readonly TalkPerson[]): { v: string; at: boolean }[] {
  const at = atNames(people.filter(p => names.includes(p.id)))
  if (!at) return [{ v: text, at: false }]
  return text.split(at).map((v, i) => ({ v, at: i % 2 === 1 })).filter(b => b.v)
}

/** "Now", "5m", "2h", "3d", then the day, as the bell says it. */
export const talkAge = (at: string, now: Date) => noticeAge(at, now).replace(' ago', '').replace(/^now$/, 'Now')
