// What was changed on meeting minutes after they were done (Marketing View v3, 2026-12-27 — mig 20261227220000): who, when, which
// section, what stood there and what stands there since — a text by the words that changed, a list line by line, people by name, a
// day as a day, files by their names. As the page lists it, the latest first; as the AI connector tells it, in words. What the
// database kept as a change is said, always: two that would read alike — a day of another year, another Ali — by the longer form of
// each. Pure.

import { periodWords, shortDay } from './board'
import { colKind, cuts, files, isFiles, isLines, lines, onlyFull, partName, valOf, word, type Line, type MinPart, type Val } from './minutes-doc'
import { calledName } from './shell'

/** Words of a change: they stand there still, they are gone, or they are new. */
export interface Piece { s: string; is: 'same' | 'gone' | 'new' }
/** One line of it: taken out, put in, or — `same` — still there and saying something else. */
export interface Changed { is: Piece['is']; says: readonly Piece[] }
/** `at`: when it was changed itself, the last time at that sitting. */
export interface PartEdit { id: string; name: string; at: string; lines: readonly Changed[] }
/** What one person changed at one sitting; `at`: the last of it. */
export interface Edit { id: string; by: string; staff: string | null; at: string; parts: readonly PartEdit[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const DAY = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i
const day = (s: string) => (DAY.test(s) ? shortDay(s) : s)
/** …and which year's. */
const longDay = (s: string) => (DAY.test(s) ? periodWords(s, s) : s)
type Form = (x: string) => string
/** How something is read, and how where two would read alike. */
type Forms = readonly [short: Form, long: Form]
const DAYS: Forms = [day, longDay]
const AS_IS: Forms = [x => x, x => x]
/** Two that are not the same are read as two. */
const both = (a: string, b: string, [short, long]: Forms): [string, string] => (a !== b && short(a) === short(b) ? [long(a), long(b)] : [short(a), short(b)])

// ── Words ────────────────────────────────────────────────────────────────────────

/** So much of what did not change stands beside what did. */
const NEAR = 48
const wordEnd = (s: string) => s.slice(0, NEAR).replace(/\s+\S*$/, '').trimEnd() || s.slice(0, NEAR)
const wordStart = (s: string) => s.slice(-NEAR).replace(/^\S*\s+/, '').trimStart() || s.slice(-NEAR)
/** Words that stand as they were, by their ends: `before`, `after` — something changed there; by how they begin where nothing did. */
function near(s: string, before: boolean, after: boolean): string {
  if (s.length <= NEAR * (before && after ? 2 : 1) + 12) return s
  return `${before || !after ? `${wordEnd(s)} ` : ''}…${after ? ` ${wordStart(s)}` : ''}`
}
/** Only a blank was put in, or taken out, and that makes one word two, or two one — Chinese has a word a letter —: it is said with the words
 * on both sides of it, as far as nothing else changed there. */
function withWords(was: string, c: ReturnType<typeof cuts>[number], after: number, before: number): ReturnType<typeof cuts>[number] {
  const gone = was.slice(c.from, c.to)
  // A blank for another parts what was parted; one beside another, or at an end, parts nothing.
  if ((gone + c.put).trim() || (gone && c.put)) return c
  const [l, r] = [/\S{0,6}$/.exec(was.slice(after, c.from))?.[0] ?? '', /^\S{0,6}/.exec(was.slice(c.to, before))?.[0] ?? '']
  return l && r ? { from: c.from - l.length, to: c.to + r.length, put: l + c.put + r } : c
}
/** One text and what became of it. */
export function pieces(was: string, now: string): Piece[] {
  const out: Piece[] = []
  const put = (s: string, is: Piece['is']) => {
    const last = out.at(-1)
    if (!s) return
    if (is === 'same' && last?.is === 'same') last.s += s
    else out.push({ s, is })
  }
  const say = (s: string, is: Piece['is']) => {
    // A blank more or less is nothing anybody reads, and those round a word that changed are no part of it.
    if (is === 'gone' && !s.trim()) return
    const words = s.trim()
    const from = words ? s.indexOf(words) : s.length
    put(s.slice(0, from), 'same')
    put(words, is)
    put(s.slice(from + words.length), 'same')
  }
  let at = 0
  const all = cuts(was, now)
  for (const [n, x] of all.entries()) {
    const c = withWords(was, x, at, all[n + 1]?.from ?? was.length)
    say(was.slice(at, c.from), 'same')
    say(was.slice(c.from, c.to), 'gone')
    say(c.put, 'new')
    at = c.to
  }
  say(was.slice(at), 'same')
  return out.map((p, i) => (p.is === 'same' ? { ...p, s: near(p.s, i > 0, i < out.length - 1) } : p))
}
const one = (s: string, is: Piece['is']): Piece[] => (s.trim() ? [{ s, is }] : [])
const line = (...says: Piece[][]): Changed => ({ is: 'same', says: says.flat() })
/** One thing that is another now: a day, a person. */
const swap = (was: string, now: string, forms: Forms): Changed[] => {
  if (was === now) return []
  const [a, b] = both(was, now, forms)
  return [line(one(a, 'gone'), one(b, 'new'))]
}
const text = (was: string, now: string): Changed[] => [line(pieces(was, now))]
/** Those that are gone, then those that are new. */
const names = (was: readonly string[], now: readonly string[], [short, long]: Forms): Changed[] => {
  const [gone, come] = [was.filter(x => !now.includes(x)), now.filter(x => !was.includes(x))]
  const of = (l: readonly string[], other: readonly string[], is: 'gone' | 'new') => l.map((x): Changed => ({ is, says: one(other.some(y => short(y) === short(x)) ? long(x) : short(x), is) }))
  return [...of(gone, come, 'gone'), ...of(come, gone, 'new')]
}

// ── A section ────────────────────────────────────────────────────────────────────

const formsOf = (p: MinPart, i: number, people: Forms): Forms => { const k = colKind(p.cols[i]); return k === 'Person' ? people : k === 'Date' ? DAYS : AS_IS }
/** What a line says, its cells one after another. */
const said = (p: MinPart, l: Line, people: Forms) => l.c.map((x, i) => formsOf(p, i, people)[0](x)).filter(x => x.trim()).join(' · ')
const DOT: Piece = { s: ' · ', is: 'same' }

/** Of the lines in both, those that stand elsewhere now: as few as can be, each by where it went. */
function moved(was: readonly string[], now: readonly string[]): ReadonlyMap<string, string> {
  const [a, b] = [was.filter(k => now.includes(k)), now.filter(k => was.includes(k))]
  const from = new Map(a.map((k, i) => [k, i]))
  // The longest of them that still follow one another as they did stay.
  const best = b.map((): number[] => [])
  b.forEach((k, i) => { best[i] = b.slice(0, i).reduce<number[]>((l, x, j) => (from.get(x)! < from.get(k)! && best[j].length > l.length ? best[j] : l), []).concat(i) })
  const stay = new Set(best.reduce<number[]>((l, x) => (x.length > l.length ? x : l), []))
  return new Map(b.flatMap((k, i) => (stay.has(i) ? [] : [[k, [...stay].some(j => j > i && from.get(b[j])! < from.get(k)!) ? 'moved up' : 'moved down'] as const])))
}
/** A list by its lines' own keys, or by what they say where they have none: one that is gone stands where it stood, new ones follow. */
function listOf(p: MinPart, was: Val, now: Val, people: Forms, keyed: boolean): Changed[] {
  const [a, b] = [onlyFull(was), onlyFull(now)].map(l => {
    const seen = new Map<string, number>()
    return l.map(x => {
      if (keyed) return [x.id, x] as const
      const s = JSON.stringify(x.c.map(c => c.trim()))
      seen.set(s, (seen.get(s) ?? 0) + 1)
      return [`${s}${seen.get(s)}`, x] as const
    })
  })
  const [had, left] = [new Map(a), new Map(b)]
  const went = moved(a.map(([k]) => k), b.map(([k]) => k))
  return [
    ...a.flatMap(([k, x]): Changed[] => {
      const y = left.get(k)
      if (!y) return [{ is: 'gone', says: one(said(p, x, people), 'gone') }]
      const cells = p.cols.map((c, i): Piece[] => {
        const [s, t] = [x.c[i] ?? '', y.c[i] ?? '']
        if (colKind(c) === 'Text') return pieces(s, t)
        const [u, v] = both(s, t, formsOf(p, i, people))
        return s === t ? one(u, 'same') : [...one(u, 'gone'), ...one(v, 'new')]
      }).filter(c => c.length)
      if (went.has(k)) cells.push([{ s: went.get(k)!, is: 'new' }])
      return cells.some(c => c.some(s => s.is !== 'same')) ? [line(cells.flatMap((c, i) => (i ? [DOT, ...c] : c)))] : []
    }),
    ...b.filter(([k]) => !had.has(k)).map(([, l]): Changed => ({ is: 'new', says: one(said(p, l, people), 'new') })),
  ]
}
const PERIODS: Forms = [s => { const [from = '', to = ''] = s.split('|'); return from && to ? periodWords(from, to) : day(from || to) }, s => { const [from = '', to = ''] = s.split('|').map(longDay); return `${from} – ${to}`.trim() }]
const hasKeys = (v: unknown) => !isObj(v) || !Array.isArray(v.rows) || !v.rows.length || strs(v.ids).length > 0

function sectionOf(p: MinPart, was: unknown, now: unknown, people: Forms): Changed[] {
  const [a, b] = [valOf(p, was ?? {}), valOf(p, now ?? {})]
  if (p.t === 'people') return names(lines(a).map(l => l.id), lines(b).map(l => l.id), people)
  if (isLines(p.t)) return listOf(p, a, b, people, hasKeys(was) && hasKeys(now))
  if (isFiles(p.t)) {
    const called = new Map([...files(a), ...files(b)].map(f => [f.path, f.name]))
    const name = (x: string) => called.get(x) ?? ''
    return names(files(a).map(f => f.path), files(b).map(f => f.path), [name, name])
  }
  if (p.t === 'date') return swap(word(a), word(b), DAYS)
  if (p.t === 'period') return swap(word(a), word(b), PERIODS)
  return text(word(a), word(b))
}
/** Whatever was kept, as words: of a section nobody draws any more, and of one that reads the same in every form. */
function wordsOf(v: unknown): string {
  if (isObj(v)) return Array.isArray(v.rows) ? v.rows.map(r => strs(r).filter(x => x.trim()).map(day).join(' · ')).filter(Boolean).join('\n') : [...new Set([v.from, v.to].map(str).filter(Boolean).map(day))].join(' – ')
  return Array.isArray(v) ? v.map(x => (isObj(x) ? str(x.name) : str(x))).filter(Boolean).join(', ') : day(str(v))
}

/** What stands on their top, by its key in the database. */
const TOP: Record<string, { name: string; of: (was: unknown, now: unknown, people: Forms) => Changed[] }> = {
  title: { name: 'Title', of: (a, b) => text(str(a), str(b)) }, on: { name: 'Date', of: (a, b) => swap(str(a), str(b), DAYS) },
  writer: { name: 'Assignee', of: (a, b, people) => swap(str(a), str(b), people) }, people: { name: 'People', of: (a, b, people) => names(strs(a), strs(b), people) },
}

/** `mkt_minutes_changed()`: a sitting of one person after another, the latest first. */
export function editsFromRow(v: unknown, parts: readonly MinPart[]): Edit[] {
  const o = isObj(v) ? v : {}
  const [called, whole] = [o.names, o.full].map(x => (isObj(x) ? x : {}))
  const name: Form = id => calledName(str(called[id])) || (ID.test(id) ? 'Somebody' : id)
  const people: Forms = [name, id => calledName(str(whole[id])) || name(id)]
  const out = new Map<string, { id: string; by: string; staff: string | null; at: string; parts: PartEdit[] }>()
  for (const r of (Array.isArray(o.rows) ? o.rows : []).filter(isObj)) {
    const key = str(r.part)
    const p = key.startsWith('v:') ? parts.find(x => x.name === key.slice(2)) : undefined
    let changed = p ? sectionOf(p, r.was, r.now, people) : TOP[key] ? TOP[key].of(r.was, r.now, people) : text(wordsOf(r.was), wordsOf(r.now))
    // It was kept as a change: it is said, though nobody can read what of it changed.
    if (!changed.some(l => l.says.some(x => x.is !== 'same'))) changed = [line([{ s: wordsOf(r.now).trim() || wordsOf(r.was).trim() || '–', is: 'same' }])]
    const id = str(r.sitting) || str(r.id)
    const sat = out.get(id) ?? { id, by: calledName(str(r.by)) || 'Somebody', staff: str(r.staff) || null, at: '', parts: [] }
    sat.parts.push({ id: str(r.id), name: p ? partName(p) : TOP[key]?.name ?? key.replace(/^v:/, ''), at: str(r.at), lines: changed })
    if (str(r.at) > sat.at) sat.at = str(r.at)
    out.set(id, sat)
  }
  return [...out.values()].sort((a, b) => b.at.localeCompare(a.at))
}

/** …in words, for whoever reads it as words: what is gone, and what stands there since. */
export const editWords = (p: PartEdit): { before: string; after: string } => {
  const of = (not: Piece['is']) => p.lines.filter(l => l.is !== not).map(l => l.says.filter(s => s.is !== not).map(s => s.s).join('').trim()).filter(Boolean).join('\n')
  return { before: of('new'), after: of('gone') }
}
