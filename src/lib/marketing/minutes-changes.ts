// What was changed on meeting minutes after they were done (Marketing View v3, 2026-12-27 — mig 20261227220000): who, when, which
// section, what stood there and what stands there since — a text by the words that changed, a list line by line, people by name, a
// day as a day, files by their names. As the page lists it, the latest first; as the AI connector tells it, in words. Pure.

import { periodWords, shortDay } from './board'
import { colKind, cuts, files, isFiles, isLines, lines, onlyFull, partName, valOf, word, type Line, type MinPart, type Val } from './minutes-doc'
import { calledName } from './shell'

/** Words of a change: they stand there still, they are gone, or they are new. */
export interface Piece { s: string; is: 'same' | 'gone' | 'new' }
/** One line of it: taken out, put in, or — `same` — still there and saying something else. */
export interface Changed { is: Piece['is']; says: readonly Piece[] }
export interface PartEdit { id: string; name: string; lines: readonly Changed[] }
/** What one person changed at one sitting. */
export interface Edit { id: string; by: string; staff: string | null; at: string; parts: readonly PartEdit[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const DAY = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i
const day = (s: string) => (DAY.test(s) ? shortDay(s) : s)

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
  for (const c of cuts(was, now)) {
    say(was.slice(at, c.from), 'same')
    say(was.slice(c.from, c.to), 'gone')
    say(c.put, 'new')
    at = c.to
  }
  say(was.slice(at), 'same')
  return out.map((p, i) => (p.is === 'same' ? { ...p, s: near(p.s, i > 0, i < out.length - 1) } : p))
}
const one = (s: string, is: Piece['is']): Piece[] => (s.trim() ? [{ s, is }] : [])
/** One thing that is another now: a day, a person. */
const swap = (was: string, now: string): Changed[] => (was === now ? [] : [{ is: 'same', says: [...one(was, 'gone'), ...one(now, 'new')] }])
/** A text; nothing where it reads as it did. */
const text = (was: string, now: string): Changed[] => {
  const says = pieces(was, now)
  return says.some(p => p.is !== 'same') ? [{ is: 'same', says }] : []
}
/** Those that are gone, then those that are new. */
const names = (was: readonly string[], now: readonly string[], name: (x: string) => string): Changed[] => [
  ...was.filter(x => !now.includes(x)).map((x): Changed => ({ is: 'gone', says: one(name(x), 'gone') })), ...now.filter(x => !was.includes(x)).map((x): Changed => ({ is: 'new', says: one(name(x), 'new') })),
]

// ── A section ────────────────────────────────────────────────────────────────────

type Named = (id: string) => string
const cell = (p: MinPart, i: number, x: string, name: Named) => { const k = colKind(p.cols[i]); return k === 'Person' && x ? name(x) : k === 'Date' ? day(x) : x }
/** What a line says, its cells one after another. */
const said = (p: MinPart, l: Line, name: Named) => l.c.map((x, i) => cell(p, i, x, name)).filter(x => x.trim()).join(' · ')
const DOT: Piece = { s: ' · ', is: 'same' }

/** A list by its lines' own keys: one that is gone stands where it stood, new ones follow. */
function listOf(p: MinPart, was: Val, now: Val, name: Named): Changed[] {
  const [a, b] = [onlyFull(was), onlyFull(now)]
  const left = new Map(b.map(l => [l.id, l]))
  const had = new Set(a.map(l => l.id))
  return [
    ...a.flatMap((x): Changed[] => {
      const y = left.get(x.id)
      if (!y) return [{ is: 'gone', says: one(said(p, x, name), 'gone') }]
      const cells = p.cols.map((c, i): Piece[] => {
        const [u, v] = [cell(p, i, x.c[i] ?? '', name), cell(p, i, y.c[i] ?? '', name)]
        return colKind(c) === 'Text' ? pieces(u, v) : u === v ? one(u, 'same') : [...one(u, 'gone'), ...one(v, 'new')]
      }).filter(c => c.length)
      return cells.some(c => c.some(s => s.is !== 'same')) ? [{ is: 'same', says: cells.flatMap((c, i) => (i ? [DOT, ...c] : c)) }] : []
    }),
    ...b.filter(l => !had.has(l.id)).map((l): Changed => ({ is: 'new', says: one(said(p, l, name), 'new') })),
  ]
}
const period = (s: string) => { const [from = '', to = ''] = s.split('|'); return from && to ? periodWords(from, to) : day(from || to) }

function sectionOf(p: MinPart, was: unknown, now: unknown, name: Named): Changed[] {
  const [a, b] = [valOf(p, was ?? {}), valOf(p, now ?? {})]
  if (p.t === 'people') return names(lines(a).map(l => l.id), lines(b).map(l => l.id), name)
  if (isLines(p.t)) return listOf(p, a, b, name)
  if (isFiles(p.t)) {
    const called = new Map([...files(a), ...files(b)].map(f => [f.path, f.name]))
    return names(files(a).map(f => f.path), files(b).map(f => f.path), x => called.get(x) ?? '')
  }
  if (p.t === 'date') return swap(day(word(a)), day(word(b)))
  if (p.t === 'period') return swap(period(word(a)), period(word(b)))
  return text(word(a), word(b))
}

/** What stands on their top, by its key in the database. */
const TOP: Record<string, string> = { title: 'Title', on: 'Date', writer: 'Assignee', people: 'People' }

/** `mkt_minutes_changed()`: a sitting of one person after another, the latest first. */
export function editsFromRow(v: unknown, parts: readonly MinPart[]): Edit[] {
  const o = isObj(v) ? v : {}
  const called = isObj(o.names) ? o.names : {}
  const name: Named = id => calledName(str(called[id])) || (ID.test(id) ? 'Somebody' : id)
  const out = new Map<string, { id: string; by: string; staff: string | null; at: string; parts: PartEdit[] }>()
  for (const r of (Array.isArray(o.rows) ? o.rows : []).filter(isObj)) {
    const key = str(r.part)
    const p = key.startsWith('v:') ? parts.find(x => x.name === key.slice(2)) : undefined
    if (!p && !TOP[key]) continue
    const changed = p ? sectionOf(p, r.was, r.now, name) : key === 'title' ? text(str(r.was), str(r.now)) : key === 'on' ? swap(day(str(r.was)), day(str(r.now)))
      : key === 'writer' ? swap(r.was ? name(str(r.was)) : '', r.now ? name(str(r.now)) : '') : names(strs(r.was), strs(r.now), name)
    if (!changed.length) continue
    const id = str(r.sitting) || str(r.id)
    const sat = out.get(id) ?? { id, by: calledName(str(r.by)) || 'Somebody', staff: str(r.staff) || null, at: '', parts: [] }
    sat.parts.push({ id: str(r.id), name: p ? partName(p) : TOP[key], lines: changed })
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
