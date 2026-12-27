// Builder › Minutes (Marketing View v2, 2026-12-27 — note 09; the prototype's `MinutesBuilder`): a template as it is worked on —
// its sections in order, what is already written in each, who is always there, whether the PIC approves — and as the database
// keeps it (`mkt_minutes_templates.fields` and `.rules`). What the page does not draw — the project, the attendees, the meeting's
// own day, a hint, a rule — is carried along as it stands: a product project's own minutes still ask it. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { blank, calledMinutes, colKind, COLS, full, isGrid, isLines, lineKey, lines, onlyFull, OWN_COLS, partOf, PARTS, TABLE_COLS, onTop, word, type Line, type MinPart, type PartKind, type Val } from './minutes-doc'
import { fieldKey, MAX_MINUTES_FIELDS, minutesFieldFromRow, rulesFromRow, type MinutesCol, type MinutesColType, type MinutesField, type MinutesRules } from './minutes'
import { insert, putBack } from './put-back'

export interface FormDoc {
  name: string
  icon: string | null
  /** What new minutes are called to begin with; '' when nothing was written there. */
  title: string
  /** Who is always there. */
  people: readonly string[]
  /** The PIC approves. */
  ok: boolean
  parts: readonly MinPart[]
}
/** What the page does not draw of it, as it was read. */
export interface FormRest { fields: readonly MinutesField[]; rules: MinutesRules }
/** A template: what is worked on, and what the database says of it. */
export interface Form extends FormDoc {
  id: string
  rev: number
  version: number
  /** Changed since it was last saved. */
  edited: boolean
  rest: FormRest
  /** Minutes were written on it, or a product takes it as its intake: it stays. */
  inUse: boolean
  /** Whoever is always there, by name, on the team or gone since. */
  names: Readonly<Record<string, string>>
}
/** What of it is worked on. */
export const docOf = ({ name, icon, title, people, ok, parts }: FormDoc): FormDoc => ({ name, icon, title, people, ok, parts })

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export const FORM_ICONS: readonly { icon: IconName; name: string }[] = [
  { icon: 'note', name: 'Minutes' }, { icon: 'repeat', name: 'Every week' }, { icon: 'flag', name: 'Kickoff' }, { icon: 'store', name: 'Fair' }, { icon: 'pie', name: 'Review' },
  { icon: 'camera', name: 'Shoot' }, { icon: 'sofa', name: 'Product' }, { icon: 'ads', name: 'Ads' }, { icon: 'spark', name: 'Ideas' }, { icon: 'pack', name: 'Launch' },
]
/** Its sign: the one picked, else what its name says. */
export function formIcon(icon: string | null, name: string): IconName {
  const own = FORM_ICONS.find(x => x.icon === icon)?.icon
  if (own) return own
  const says: [RegExp, IconName][] = [[/week|daily|stand/i, 'repeat'], [/kick/i, 'flag'], [/fair|booth/i, 'store'], [/month|review|report/i, 'pie'], [/shoot|photo|video/i, 'camera'], [/idea/i, 'spark'], [/launch/i, 'pack']]
  return says.find(([re]) => re.test(name))?.[1] ?? 'note'
}
/** What one is called until somebody names it (mkt_minutes_form_save): Save asks for a name first. */
export const NEW_FORM = 'New template'
export const unnamedForm = (name: string) => !name.trim() || /^new template( \d+)?$/i.test(name.trim())

/** Something to write on where nothing is written yet: the screen's alone, it is never sent. */
const open = (p: MinPart): MinPart => (isLines(p.t) && !lines(p.pre).length ? { ...p, pre: blank(p) } : p)

/** `mkt_minutes_templates()`: the templates, by name. */
export function formsFromRow(v: unknown): Form[] {
  const list = isObj(v) && Array.isArray(v.templates) ? v.templates : []
  return list.filter(isObj).flatMap((t): Form[] => {
    if (!str(t.id)) return []
    const fields = (Array.isArray(t.fields) ? t.fields : []).map(minutesFieldFromRow).filter((f): f is MinutesField => !!f)
    const rules = rulesFromRow(t.rules)
    const name = str(t.name)
    const head = fields.find(f => f.type === 'Title')?.name.trim() ?? ''
    return [{
      id: str(t.id), rev: Number(t.rev) || 1, version: Number(t.version) || 0, edited: t.changed !== false, inUse: t.inUse === true, rest: { fields, rules },
      names: isObj(t.names) ? Object.fromEntries(Object.entries(t.names).map(([k, n]) => [k, str(n)])) : {},
      name, icon: str(t.icon) || null, title: head === name ? '' : head, people: strs(t.people), ok: rules.pic, parts: fields.map(partOf).filter((p): p is MinPart => !!p).map(open),
    }]
  }).sort((a, b) => a.name.localeCompare(b.name))
}

// ── As the database takes it ─────────────────────────────────────────────────────

const TYPE: Record<PartKind, Pick<MinutesField, 'type' | 'ask'>> = {
  text: { type: 'Long text' }, points: { type: 'Table', ask: 'points' }, decide: { type: 'Table', ask: 'decide' }, action: { type: 'Table', ask: 'action' }, table: { type: 'Table' },
  date: { type: 'Date' }, place: { type: 'Short text', ask: 'place' }, photo: { type: 'File', ask: 'photo' }, file: { type: 'File', ask: 'file' }, sign: { type: 'Signature' },
  number: { type: 'Number' }, people: { type: 'People' }, period: { type: 'Campaign period' },
}
/** What stands on the top of every minutes: the older pages ask it of a project's own. */
const TOPS: readonly Pick<MinutesField, 'type' | 'name' | 'lock'>[] = [
  { type: 'Title', name: '', lock: false }, { type: 'Project link', name: 'Project (from Projects)', lock: true }, { type: 'People', name: 'Attendees', lock: true },
]
const taken = (names: Set<string>, name: string) => {
  let as = name
  for (let n = 2; names.has(as.toLowerCase()); n++) as = `${name.slice(0, 56)} ${n}`
  names.add(as.toLowerCase())
  return as
}
/** Its sections called something, no two alike — what saving asks of them. */
export function namedParts(parts: readonly MinPart[], rest: Pick<FormRest, 'fields'>): MinPart[] {
  const names = new Set([...rest.fields.filter(f => onTop(f) && f.type !== 'Title').map(f => f.name.trim().toLowerCase()), ...TOPS.map(t => t.name.toLowerCase()).filter(Boolean)])
  return parts.map(p => ({ ...p, name: taken(names, p.name.replace(/\s+/g, ' ').trim() || PARTS[p.t].name) }))
}

/** The fields as `mkt_minutes_save` takes them: what stands on top as it was, or put there; then the sections in their order. */
export function formFields(doc: FormDoc, rest: Pick<FormRest, 'fields'>): Record<string, unknown>[] {
  const was = new Map(rest.fields.map(f => [f.key, f]))
  const tops = [...TOPS.flatMap(t => (rest.fields.some(f => f.type === t.type && f.lock === t.lock) ? [] : [{ key: t.type === 'Title' ? 'title' : t.type === 'People' ? 'people' : 'project', req: false, pic: true, ...t }])), ...rest.fields.filter(onTop)]
  const names = new Set(doc.parts.map(p => p.name.trim().toLowerCase()))
  // It is headed by its own name unless another was written; a section may be called the same.
  const head = (doc.title.trim() || doc.name.trim() || NEW_FORM).slice(0, 60)
  const row = (f: MinutesField): Record<string, unknown> => ({
    id: f.key, name: f.name, type: f.type, req: f.type !== 'Title' && f.req, pic: f.pic, lock: f.lock, ...(f.help ? { help: f.help } : {}), ...(f.ask ? { ask: f.ask } : {}), ...(f.pre ? { pre: f.pre } : {}),
    ...(f.type === 'Table' ? { cols: f.cols ?? [], ...(f.rows ? { rows: f.rows } : {}), staffRows: f.staffRows !== false, staffCols: f.staffCols === true } : {}),
  })
  return [
    ...tops.map(f => row(f.type === 'Title' ? { ...f, name: names.has(head.toLowerCase()) ? `${head.slice(0, 52)} minutes` : head } : f)),
    ...doc.parts.map(p => {
      const old = was.get(p.k)
      // The kind it had, as it had it: a short text stays one, a table keeps what its staff may add.
      const kept = old && partOf(old)?.t === p.t ? old : null
      const pre = lines(p.pre).filter(l => l.c.some(c => c.trim()))
      const type = kept ? { type: kept.type, ask: kept.ask } : TYPE[p.t]
      return row({
        key: p.k, name: p.name, req: p.req, pic: p.pic, lock: kept?.lock ?? false, ...(p.help ? { help: p.help } : {}), type: type.type, ...(type.ask ? { ask: type.ask } : {}),
        ...(word(p.pre) ? { pre: word(p.pre) } : {}),
        ...(type.type === 'Table' ? {
          cols: p.cols.map(c => ({ ...c })), ...(pre.length ? { rows: (p.fixed ? lines(p.pre) : pre).map(l => p.cols.map((_, i) => l.c[i] ?? '')) } : {}), staffRows: !p.fixed, staffCols: kept?.staffCols === true,
        } : {}),
      })
    }),
  ]
}

const plain = (d: FormDoc, rest: Pick<FormRest, 'fields'>) => ({ name: d.name.replace(/\s+/g, ' ').trim(), icon: d.icon, people: [...d.people].sort(), ok: d.ok, fields: JSON.stringify(formFields(d, rest)) })
/** What of it changed since `was` — all of it for one the database has not; null: nothing. */
export function formPatch(was: FormDoc | null, now: FormDoc, rest: FormRest): Record<string, unknown> | null {
  const b = plain(now, rest)
  const rules = { ...rest.rules, pic: now.ok, picAll: now.ok && rest.rules.picAll }
  if (!was) return { ...(b.name ? { name: b.name } : {}), ...(b.icon ? { icon: b.icon } : {}), people: now.people, fields: formFields(now, rest), rules }
  const a = plain(was, rest)
  const patch = {
    ...(b.name && b.name !== a.name ? { name: b.name } : {}), ...(b.icon && b.icon !== a.icon ? { icon: b.icon } : {}), ...(b.people.join() !== a.people.join() ? { people: now.people } : {}),
    ...(b.fields !== a.fields ? { fields: formFields(now, rest) } : {}), ...(b.ok !== a.ok ? { rules } : {}),
  }
  return Object.keys(patch).length ? patch : null
}

// ── A new one ────────────────────────────────────────────────────────────────────

export const newPart = (t: PartKind, over: Partial<MinPart> = {}): MinPart => {
  const cols = OWN_COLS[t] ?? (t === 'table' ? TABLE_COLS : [])
  return { k: fieldKey(), t, name: t === 'text' ? '' : PARTS[t].name, req: false, pic: true, help: '', cols, pre: blank({ t, cols }), fixed: false, free: false, ...over }
}
/** A new template starts with what every meeting needs. */
export const blankForm = (): FormDoc => ({
  name: '', icon: null, title: '', people: [], ok: true,
  parts: [newPart('points', { req: true }), newPart('decide', { req: true }), newPart('action', { req: true }), newPart('date', { name: 'Next meeting' })],
})
export const NO_REST: FormRest = { fields: [], rules: { sign: false, pic: true, picAll: false, project: false, file: false, lock: false } }
const shape = (d: FormDoc) => JSON.stringify([d.icon, d.title, d.people, d.ok, d.parts.map(p => [p.t, p.name, p.req, p.pic, p.cols, full(p.pre)])])
/** Nothing in it but what every new one has. */
export const isBlankForm = (d: FormDoc) => !d.name.trim() && shape(d) === shape(blankForm())
/** A copy of it, as the database will make it (mkt_minutes_form_copy): its sections keep their keys, so what is changed on it until then is
 * found there again. */
export const copyForm = (d: FormDoc): FormDoc => ({ ...docOf(d), name: `${(d.name.trim() || NEW_FORM).slice(0, 55)} copy` })

// ── What can be changed on it ────────────────────────────────────────────────────

export const onPart = (d: FormDoc, k: string, change: (p: MinPart) => MinPart): FormDoc => ({ ...d, parts: d.parts.map(p => (p.k === k ? change(p) : p)) })
/** Another kind: what was written in it and its columns were the old kind's; its name too, unless it was named. */
export function setKind(p: MinPart, t: PartKind): MinPart {
  if (p.t === t) return p
  return newPart(t, { k: p.k, req: p.req, pic: p.pic, help: p.help, name: !p.name || p.name === PARTS[p.t].name ? (t === 'text' ? '' : PARTS[t].name) : p.name })
}
export function movePart(d: FormDoc, k: string, by: -1 | 1): FormDoc {
  const i = d.parts.findIndex(p => p.k === k)
  if (i < 0 || !d.parts[i + by]) return d
  const parts = [...d.parts]
  parts.splice(i + by, 0, ...parts.splice(i, 1))
  return { ...d, parts }
}
/** The same section once more, right after it, under a key of its own. */
export function copyPart(d: FormDoc, k: string, as: string): FormDoc {
  const i = d.parts.findIndex(p => p.k === k)
  return i < 0 ? d : { ...d, parts: [...d.parts.slice(0, i + 1), { ...d.parts[i], k: as }, ...d.parts.slice(i + 1)] }
}
export const cutPart = (d: FormDoc, k: string): FormDoc => (d.parts.length < 2 ? d : { ...d, parts: d.parts.filter(p => p.k !== k) })
/** …put back where it stood, unless there is no room for it any more. */
export const backPart = (now: FormDoc, was: FormDoc, k: string): FormDoc =>
  (now.parts.length >= MAX_MINUTES_FIELDS || (was.parts.find(p => p.k === k)?.t === 'sign' && now.parts.some(p => p.t === 'sign')) ? now : { ...now, parts: putBack(now.parts, was.parts, k, p => p.k) })
/** As it was, under whatever else was changed since: its kind given back takes what was written in it along. */
export const asPart = (now: FormDoc, was: MinPart): FormDoc => onPart(now, was.k, () => was)
/** One nobody touched: nobody misses it. */
export const isBarePart = (p: MinPart) => !full(p.pre) && !p.req && p.pic && JSON.stringify([p.name.trim() || PARTS[p.t].name, p.cols]) === JSON.stringify([PARTS[p.t].name, newPart(p.t).cols])
/** One set of signatures is enough. */
export const kindsFor = (d: FormDoc, own: PartKind | null) => (t: PartKind) => t !== 'sign' || own === 'sign' || !d.parts.some(p => p.t === 'sign')

export const MAX_FORM_COLS = 5
/** A table's columns, and the lines under them that go with each. */
export function addCol(p: MinPart): MinPart {
  if (p.cols.length >= MAX_FORM_COLS) return p
  return { ...p, cols: [...p.cols, { name: '', type: 'Text' }], pre: lines(p.pre).map(l => ({ ...l, c: [...l.c, ''] })) }
}
export function cutCol(p: MinPart, i: number): MinPart {
  if (p.cols.length < 2) return p
  return { ...p, cols: p.cols.filter((_, n) => n !== i), pre: lines(p.pre).map(l => ({ ...l, c: l.c.filter((_, n) => n !== i) })) }
}
/** A column taken off, put back with what stood under it. */
export function backCol(now: MinPart, was: MinPart, i: number): MinPart {
  if (now.t !== was.t || now.cols.length >= MAX_FORM_COLS) return now
  const at = Math.min(i, now.cols.length)
  const old = new Map(lines(was.pre).map(l => [l.id, l.c[i] ?? '']))
  return { ...now, cols: insert(now.cols, at, was.cols[i]), pre: lines(now.pre).map(l => ({ ...l, c: insert(l.c, at, old.get(l.id) ?? '') })) }
}
export const nameCol = (p: MinPart, i: number, name: string): MinPart => ({ ...p, cols: p.cols.map((c, n) => (n === i ? { ...c, name } : c)) })
/** What stood under it was of the kind it had. */
export const typeCol = (p: MinPart, i: number, type: MinutesColType): MinPart =>
  (colKind(p.cols[i]) === type ? p : { ...p, cols: p.cols.map((c, n) => (n === i ? { ...c, type } : c)), pre: lines(p.pre).map(l => ({ ...l, c: l.c.map((x, n) => (n === i ? '' : x)) })) })
/** Saving asks that each column is called something. */
export const namedCols = (cols: readonly MinutesCol[]): MinutesCol[] => {
  const names = new Set<string>()
  return cols.map(c => ({ ...c, name: taken(names, c.name.replace(/\s+/g, ' ').trim() || COLS[colKind(c)].name) }))
}
/** Tidied for Save: every section and every column called something, no line that says nothing. */
export const savedForm = (d: FormDoc, rest: FormRest): FormDoc => ({
  ...docOf(d), name: d.name.replace(/\s+/g, ' ').trim(), title: d.title.trim(),
  parts: namedParts(d.parts, rest).map(p => open({ ...p, cols: p.t === 'table' ? namedCols(p.cols) : p.cols, pre: isLines(p.t) && !p.fixed ? onlyFull(p.pre) : p.pre })),
})

// ── What its card says ───────────────────────────────────────────────────────────

export const sections = (n: number) => `${n} section${n === 1 ? '' : 's'}`
export const formWords = (d: FormDoc) => [d.name, d.title, ...d.parts.map(p => p.name || PARTS[p.t].name)].join(' ').toLowerCase()
export const calledForm = (d: Pick<FormDoc, 'name'>) => d.name.trim() || NEW_FORM
export { calledMinutes }

// ── The lines of a list, on the page and on a template alike ─────────────────────

export const setCell = (v: Val, id: string, i: number, x: string): Line[] => lines(v).map(l => (l.id === id ? { ...l, c: l.c.map((c, n) => (n === i ? x : c)) } : l))
/** A line after that one — at the end without one —, and the key it has. */
export function addLine(v: Val, cols: readonly MinutesCol[], after: string | null): { lines: Line[]; id: string } {
  const l = [...lines(v)]
  const id = lineKey()
  const i = after === null ? l.length - 1 : l.findIndex(x => x.id === after)
  l.splice(i + 1, 0, { id, c: cols.map(() => '') })
  return { lines: l, id }
}
/** …taken off; the last one leaves a blank one behind. */
export function cutLine(v: Val, p: Pick<MinPart, 't' | 'cols'>, id: string): { lines: Line[]; to: string | null } {
  const l = lines(v)
  const i = l.findIndex(x => x.id === id)
  const next = l.filter(x => x.id !== id)
  if (!next.length) { const one = { id: lineKey(), c: p.cols.map(() => '') }; return { lines: [one], to: one.id } }
  return { lines: next, to: next[Math.max(0, i - 1)]?.id ?? null }
}
/** …given back where it stood; the blank one left in its place goes. */
export function backLine(now: Val, was: Val, id: string): Line[] {
  const l = lines(now)
  const old = lines(was)
  const blankOnly = l.length === 1 && l[0].c.every(c => !c.trim()) && !old.some(x => x.id === l[0].id)
  return putBack(blankOnly ? [] : l, old, id, x => x.id)
}
export { isGrid }
