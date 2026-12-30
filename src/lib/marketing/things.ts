// What a word of the chat or of a comment means (Marketing View v2, round 2, 28 Dec 2026 — the user, of the chat: "它可以 hashtag 那个 task 或
// hashtag 那个 campaign 跟 minutes … 也可以 attach 出来，包括 library 里面的东西都可以，还有 product，所有一切的 folder 都可以"). The words hold which one
// it is, `#[task:<id>]`, and nothing else of it: what it is called now the database says each time (mkt_things_in, mig 20261228014500), so a
// task goes by its new name in what was said long ago, and one that was deleted says so. While it is typed it reads as its name. Pure.

import { shortDay, STATUS_WORDS } from './board'
import { spanWords } from './space-lanes'
import { productHref } from './stories'

export type ThingKind = 'task' | 'campaign' | 'minutes' | 'product' | 'file' | 'folder' | 'company'
export interface Thing {
  k: ThingKind
  id: string
  /** '' for one that is deleted. */
  name: string
  gone: boolean
  /** Its ID; of a product, its company's. */
  code: string
  /** Whose it is. */
  co: string
  /** Beside its name: its days, or that it is over. */
  note: string
  /** A file's small picture. */
  pic: string | null
}
/** In the order they are offered to be attached. */
export const THINGS: readonly { k: ThingKind; name: string }[] = [
  { k: 'task', name: 'Task' }, { k: 'campaign', name: 'Campaign' }, { k: 'minutes', name: 'Minutes' }, { k: 'product', name: 'Product' },
  { k: 'file', name: 'File' }, { k: 'folder', name: 'Folder' }, { k: 'company', name: 'Company' },
]
const nameOf = (k: ThingKind) => THINGS.find(x => x.k === k)!.name

export const tokenOf = (t: Pick<Thing, 'k' | 'id'>) => `#[${t.k}:${t.id}]`
const TOKEN = /(#\[(?:task|campaign|minutes|product|file|folder|company):[0-9a-f-]{36}(?:\/[^\]\s]{1,80})?\])/g

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const OVER = ['done', 'paused', 'cancelled'] as const
/** As the database says them (`things`; mkt_find). */
export function thingsFromRows(v: unknown): Thing[] {
  return (Array.isArray(v) ? v : []).flatMap((r): Thing[] => {
    const k = THINGS.find(x => x.k === r?.k)?.k
    if (!k || !str(r.id)) return []
    const [from, until] = [str(r.from), str(r.until)]
    return [{
      k, id: r.id, name: str(r.name), gone: r.gone === true || !str(r.name), code: str(r.code), co: str(r.co), pic: str(r.pic) || null,
      note: k === 'task' ? OVER.filter(x => x === r.is).map(x => STATUS_WORDS[x]).join() : from && until && until !== from ? spanWords(from, until) : from ? shortDay(from) : '',
    }]
  })
}
/** Under its name: whose, which, how it stands. */
export const thingNote = (t: Thing) => (t.gone ? '' : [t.co, t.k === 'product' || t.k === 'company' ? '' : t.code, t.note].filter(Boolean).join(' · ') || nameOf(t.k))
/** Said of one that is not there any more. */
export const goneWords = (t: Pick<Thing, 'k'>) => `Deleted ${nameOf(t.k).toLowerCase()}`

export function thingHref(t: Thing): string | null {
  if (t.gone) return null
  const [id, code] = [encodeURIComponent(t.id), encodeURIComponent(t.code)]
  switch (t.k) {
    case 'task': return `/marketing/projects/${code}`
    case 'campaign': return `/marketing/campaigns/${code}`
    case 'minutes': return `/marketing/meeting-minutes/${code}`
    case 'product': return productHref(t.code === '2990' ? '2990' : 'carres', { model: t.id.split('/')[1] })
    case 'file': return `/marketing/library?file=${id}`
    case 'folder': return `/marketing/library?folder=${id}`
    case 'company': return `/marketing/library?co=${code}`
  }
}

/** What was said, taken apart: the words with what stands among them, and what stands after them, or alone: attached. One nobody
 * told of is left out of neither: it is there without a name. */
export function saidParts(body: string, things: readonly Thing[] = []): { line: (string | Thing)[]; under: Thing[] } {
  // Every other piece is one of them: that is what splitting by a group gives.
  const all = body.split(TOKEN).map((v, i): string | Thing => {
    if (i % 2 === 0) return v
    const [k, id] = [v.slice(2, v.indexOf(':')) as ThingKind, v.slice(v.indexOf(':') + 1, -1)]
    return things.find(t => t.k === k && t.id === id) ?? { k, id, name: '', gone: true, code: '', co: '', note: '', pic: null }
  }).filter(Boolean)
  let end = all.length
  while (end > 0 && (typeof all[end - 1] !== 'string' || !(all[end - 1] as string).trim())) end--
  return { line: all.slice(0, end).map((x, i, l) => (i === l.length - 1 && typeof x === 'string' ? x.trimEnd() : x)), under: all.slice(end).filter((x): x is Thing => typeof x !== 'string') }
}
/** …in words alone: for a tooltip, a list, an AI. */
export const saidPlain = (body: string, things: readonly Thing[] = []) => {
  const { line, under } = saidParts(body, things)
  return [...line, ...under.flatMap(t => [' ', t])].map(x => (typeof x === 'string' ? x : `#${x.gone ? goneWords(x).toLowerCase() : x.name}`)).join('').trim()
}
/** Those a text names, of all that came with it. */
export const thingsOf = (body: string, things: readonly Thing[]) => things.filter(t => body.includes(tokenOf(t)))

// ── While one types ──

const LABEL_MAX = 60
/** What it is called in the field: its name on one line, without what would begin another. */
export const nameOnLine = (name: string) => name.replace(/[#＃@＠[\]\s]+/g, ' ').trim().slice(0, LABEL_MAX).trim()
export const labelFor = (t: Thing) => nameOnLine(t.name) || nameOf(t.k)
/** # and what is typed after it, at `end`: from where, and what. Not in the middle of a word or an address (a/#b, &#38;); a number of one or two
 * digits is a number (#1). `picked`: the names that were taken from the list — what follows one of them is the message again. */
export function thingAt(text: string, end: number, picked: readonly string[]): { from: number; q: string } | null {
  const m = /(^|[^A-Za-z0-9/&#＃])[#＃]([^\s#＃@＠[\]][^\n#＃@＠[\]]{0,59})?$/.exec(text.slice(0, end))
  if (!m) return null
  const q = m[2] ?? ''
  if (/^\d{1,2}(?:\D|$)/.test(q) || picked.some(p => q === p || q.startsWith(`${p} `))) return null
  return { from: end - q.length - 1, q }
}
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** What is sent: each name that was taken from the list, where it stands behind its #, as which one it is. The longest first. */
export function withTokens(text: string, picked: ReadonlyMap<string, Thing>): string {
  const names = [...picked.keys()].sort((a, b) => b.length - a.length)
  if (!names.length) return text
  return text.replace(new RegExp(`[#＃](${names.map(escaped).join('|')})(?![A-Za-z0-9])`, 'g'), (_, name: string) => tokenOf(picked.get(name)!))
}
