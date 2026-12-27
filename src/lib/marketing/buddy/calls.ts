// What a colleague's buddy comes over with (Marketing View v3, 27 Dec 2026 — the user: "所有 tag 到谁的话，tag 的人跟被 tag 的人，他们的宠物都要能够
// 跳出来讲 … 或者在他的 notification 那边会累积下来"): the lines of one's own bell nobody has read and somebody stands behind — one's name in a
// comment or in the team's chat, an answer, work that waits for one (`mkt_buddy_calls()`, mig 20261227210500). Whoever wrote is one call,
// however much they wrote, the newest first; three walk in, one after another, and the rest stands in the bell. Pure: engine.ts walks them
// in, components/mkt/buddy/news.ts reads them and leads there.

import { calledName } from '../called'
import { mktNoticesFromRow, noticeWords, type MktNotice } from '../shell'
import { cleanSet, type BuddyKind } from './rules'

export interface Called extends MktNotice {
  /** The lines it stands for: of one piece of work all of them, else its own. */
  ids: readonly string[]
  /** Whose: their People record; a login nobody's record names goes by its name. */
  by: string
  first: string
  /** The buddy they chose first. None: sent home for good, or nobody's record. */
  kind: BuddyKind | null
}
/** What one person wrote that nobody has read. */
export interface Call {
  /** Its lines in the bell. */
  ids: readonly string[]
  kind: BuddyKind | null
  /** Who, and on what — or how many. */
  from: string
  /** Their first words. */
  words: string
  /** Each of them, the newest first. */
  lines: readonly Called[]
  /** All of them stand in one place: the newest leads there. Else the bell has them. */
  one: boolean
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export function calledFromRow(rows: unknown): Called[] {
  return (Array.isArray(rows) ? rows : []).flatMap(r => {
    const [n] = mktNoticesFromRow([r])
    if (!n || !isObject(r) || typeof r.first !== 'string' || !r.first) return []
    const set = isObject(r.buddy) ? cleanSet(r.buddy) : null
    const by = isObject(r.data) && typeof r.data.by === 'string' ? r.data.by : r.first
    const ids = Array.isArray(r.ids) ? r.ids.filter((x): x is string => typeof x === 'string') : []
    return [{ ...n, ids: ids.length ? ids : [n.id], by, first: calledName(r.first), kind: set?.on ? (set.who[0] ?? null) : null }]
  })
}

/** Where a line leads: a conversation, the team's chat, a task. */
const placeOf = (n: Called) => (n.talk ? `talk ${n.talk.thread}` : (n.ref ?? ''))

/** As wide as two lines of a bubble or three; a letter of Chinese counts for two. */
const WIDE = 92
const wide = (c: string) => (c > '\u2E7F' ? 2 : 1)
export function cutWords(text: string, most = WIDE): string {
  let n = 0
  let out = ''
  for (const c of text.replace(/\s+/g, ' ').trim()) {
    n += wide(c)
    if (n > most) return `${out.replace(/[\s,.;:，。；：、-]+$/, '')}…`
    out += c
  }
  return out
}
/** "@Mei can you …", said to Mei: "can you …". */
export function saidTo(text: string, me: string): string {
  const name = me.trim().toLowerCase()
  if (!name || !/^[@＠]/.test(text) || text.slice(1, 1 + name.length).toLowerCase() !== name || /^[a-z0-9]/i.test(text.slice(1 + name.length))) return text
  return text.slice(1 + name.length).replace(/^[\s,:：，]+/, '') || text
}
const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** One line as its writer's buddy says it: what it is about, and the words. */
function toldOf(n: Called, me: string): { on: string; words: string } {
  if (n.type === 'chat') return { on: 'Team chat', words: saidTo(n.body, me) }
  const w = noticeWords(n)
  if (n.talk) return { on: w.did.replace(/^(?:commented|replied) on /, ''), words: saidTo(n.body, me) }
  // "Changes requested on Design", and why.
  const changes = /^Changes requested on (.+)$/.exec(n.title)
  if (changes) return { on: changes[1], words: `Changes: ${n.body.replace(/^["“]|["”]$/g, '')}` }
  // A new task says its own name; everything else what it is about.
  return { on: /^You['’]re on /.test(n.title) ? '' : w.what, words: w.who ? first(w.did.replace(/^submitted /, '')) : w.did }
}

/** Who calls, each once, the newest first — but for what this device was told already. `many` says how many lines of whom. */
export function callsOf(list: readonly Called[], told: ReadonlySet<string>, me: string, many: (n: number, who: string) => string): Call[] {
  const by = new Map<string, Called[]>()
  for (const n of list) if (!told.has(n.id)) by.set(n.by, [...(by.get(n.by) ?? []), n])
  return [...by.values()].map(lines => {
    const [n] = lines
    const { on, words } = toldOf(n, me)
    return {
      ids: lines.flatMap(x => x.ids), kind: n.kind, lines, one: new Set(lines.map(placeOf)).size === 1,
      from: lines.length > 1 ? many(lines.length, n.first) : [n.first, cutWords(on, 40)].filter(Boolean).join(' · '), words: cutWords(words),
    }
  })
}

export const WALKS = 3
/** So many within so long: whoever else calls waits, and comes with all of it at once. */
export const LULL = 10 * 60_000
/** Who walks in now, if anybody. Of more than three at once the others are left to the bell (`bell`: their lines). */
export function nextCall(calls: readonly Call[], walked: readonly number[], now: number): { call: Call | null; bell: string[] } {
  const lately = walked.filter(t => now - t < LULL).length
  return { call: lately < WALKS ? (calls[0] ?? null) : null, bell: calls.slice(WALKS).flatMap(c => c.ids) }
}
/** How long one stands there: long enough to read it. */
export const stay = (words: string) => Math.min(15_000, Math.max(9000, 4000 + [...words].reduce((n, c) => n + wide(c), 0) * 75))
