// A workflow as one document (Marketing View v2, 2026-12-27 — note 08): its stages in their order and what each asks for, as
// the Builder and New Task both change it. It is what the database keeps, the template's stages and its canvas (workflows.ts,
// canvas.ts), and whatever these two do not show is carried as it is: groups, handoffs, levels of several people, where changes
// go back to, what the PIC reads, the lines of a page, the kinds of field beyond the nine. What is asked for belongs to its
// stage by the stage's key; one that belongs to none stands where saving puts it (mkt_wf_publish_ready). Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import {
  canvasFromRow, canvasId, canvasPayload, ensureStageSections, fieldPayload, newCanvasCol, renameStageSection, withType, type CanvasCol,
  type CanvasField, type CanvasSection, type WfCanvas,
} from './canvas'
import { ASSIGN_ID, levelText, NEXT_ID, PIC_ID, type ApprLevel } from './flow'
import { askSign, NOBODY } from './task-doc'
import { formFromRow, stagesPayload, type ColType, type DraftStage, type FieldAsk, type FieldType, type FormField } from './tasks'
import { insertWfStage, moveWfStage, newSid, removeWfStage, WF_MAX_SLA, WF_MAX_STAGES, wfStageFromRow, wfStagesPayload, type WfStage } from './workflows'

export interface FlowDoc {
  stages: WfStage[]
  canvas: WfCanvas
}
/** How it is changed. `back`: something of it was taken out, and this puts it back into whatever it is by then. */
export type PutDoc = (next: FlowDoc, back?: (now: FlowDoc) => FlowDoc) => void

/** What can be asked for (note 06). */
export type AskKind = 'text' | 'table' | 'file' | 'link' | 'photo' | 'video' | 'tick' | 'date' | 'place'
export const ASK_KINDS: readonly { kind: AskKind; name: string; type: FieldType; ask?: FieldAsk }[] = [
  { kind: 'text', name: 'Text', type: 'Text', ask: 'text' }, { kind: 'table', name: 'Table', type: 'Table' }, { kind: 'file', name: 'File', type: 'File', ask: 'file' },
  { kind: 'link', name: 'Link', type: 'Text', ask: 'link' }, { kind: 'photo', name: 'Photo', type: 'File', ask: 'photo' }, { kind: 'video', name: 'Video', type: 'File', ask: 'video' },
  { kind: 'tick', name: 'Yes / No', type: 'Checkbox' }, { kind: 'date', name: 'Date', type: 'Date' }, { kind: 'place', name: 'Location', type: 'Text', ask: 'place' },
]
/** What a column of a table takes: what a table's cells can hold on a task. */
export const COL_KINDS: readonly { type: ColType; name: string; icon: IconName }[] = [
  { type: 'Text', name: 'Text', icon: 'text' }, { type: 'Number', name: 'Number', icon: 'hash' }, { type: 'Checkbox', name: 'Yes / No', icon: 'tick' },
  { type: 'Date', name: 'Date', icon: 'date' }, { type: 'Person', name: 'Person', icon: 'user' },
]
export const NAME_MAX = 60
export const COL_MAX = 40
const MAX_COLS = 12
const MAX_ROWS = 50
const MAX_ASKS = 100
export const MAX_YES = 3

const blankStage = (name = ''): WfStage =>
  ({ sid: newSid(), name: name.slice(0, 80), dept: '', who: { mode: 'assign', cands: [] }, sla: 1, appr: [], split: false, back: null, picText: '' })
export const blankDoc = (): FlowDoc => ({ stages: [blankStage()], canvas: { req: { pic: true }, sections: [] } })
export const docFromRow = (stages: unknown, canvas: unknown): FlowDoc =>
  ({ stages: Array.isArray(stages) ? stages.map(wfStageFromRow) : [], canvas: canvasFromRow(canvas) })
export const docPayload = (d: FlowDoc) => ({ stages: wfStagesPayload(d.stages), canvas: canvasPayload(d.canvas) })

// ── What it says ─────────────────────────────────────────────────────────────────

export const titled = (s: Pick<WfStage, 'name'>, i: number) => s.name.trim() || `Stage ${i + 1}`
export const flowDays = (d: Pick<FlowDoc, 'stages'>) => d.stages.reduce((n, s) => n + s.sla, 0)
/** "3 stages · 7d" */
export const flowSize = (d: Pick<FlowDoc, 'stages'>) => `${d.stages.length} stage${d.stages.length === 1 ? '' : 's'} · ${flowDays(d)}d`
/** Who does it: the one it names; null while nobody is, or a handoff leaves it to the stage before. */
export const whoOf = (s: Pick<WfStage, 'who'>) => (s.who.cands.length === 1 ? s.who.cands[0] : null)
/** An id of an approval in words. */
export const yesName = (id: string, nameOf: (id: string) => string) =>
  (id === PIC_ID ? 'PIC' : id === ASSIGN_ID ? NOBODY : id === NEXT_ID ? 'Next stage' : nameOf(id) || '–')
export const yesText = (l: ApprLevel, nameOf: (id: string) => string) => levelText(l, id => yesName(id, nameOf))

export interface Ask {
  field: CanvasField
  /** The section it lies in. */
  section: CanvasSection
}

/** The stage a field is filled in at: its own, else its section's, else the last. */
const homeOf = (d: FlowDoc, sec: CanvasSection, f: CanvasField): string | null => {
  const there = (sid: string | null) => !!sid && d.stages.some(s => s.sid === sid)
  return there(f.stage) ? f.stage : there(sec.stage) ? sec.stage : d.stages.at(-1)?.sid ?? null
}

/** What a stage asks for, in its order. */
export function asksOf(d: FlowDoc, i: number): Ask[] {
  const sid = d.stages[i]?.sid
  return d.canvas.sections.flatMap(section => section.fields.filter(field => homeOf(d, section, field) === sid).map(field => ({ field, section })))
}

/** A field's kind; null for one of a kind this editor does not make (a number, a choice, a person, a line of the page). */
export function askKind(f: Pick<CanvasField, 'type' | 'label' | 'ask'>): AskKind | null {
  if (f.type === 'Note') return null
  const sign = askSign(f)
  return ASK_KINDS.find(k => k.kind === sign)?.kind ?? null
}

/** What kind of thing a line asks for, read from its own words until somebody picks one. */
export function guessKind(words: string): AskKind {
  const is = (p: RegExp) => p.test(words)
  if (is(/\btable\b|shot list/i)) return 'table'
  if (is(/video|footage|reel/i)) return 'video'
  if (is(/photo|image|artwork|poster|banner/i)) return 'photo'
  if (is(/link|url/i)) return 'link'
  if (is(/doc|file|pdf|report|sheet/i)) return 'file'
  if (is(/date|deadline/i)) return 'date'
  if (is(/location|address|venue/i)) return 'place'
  return is(/\?$|approved|licensed|checked/i) ? 'tick' : 'text'
}

/** A row nobody has touched. */
const untouched = (d: FlowDoc, i: number) => {
  const s = d.stages[i]
  return !s.name.trim() && !s.who.cands.length && !s.appr.length && !asksOf(d, i).length
}
/** A row that would be missed: its name, who does it, how long, who says yes or what is handed in was somebody's to say. */
export const holds = (d: FlowDoc, i: number) => !untouched(d, i) || d.stages[i].sla !== 1
/** One just added and left empty. */
export const isBlank = (d: FlowDoc) => d.stages.every((_, i) => untouched(d, i))

/** The same work: its stages, their order and what they ask for — whoever does them, however long they take, whoever says yes. */
export function sameWork(a: FlowDoc, b: FlowDoc): boolean {
  const work = (d: FlowDoc) => JSON.stringify([d.stages.map(s => [s.sid, s.name, s.dept, s.split, s.back, s.picText]), canvasPayload(d.canvas)])
  return work(a) === work(b)
}

// ── A stage changed ──────────────────────────────────────────────────────────────

const withStage = (d: FlowDoc, i: number, p: Partial<WfStage>): FlowDoc => ({ ...d, stages: d.stages.map((s, k) => (k === i ? { ...s, ...p } : s)) })
/** Renamed: the section titled by it follows. */
export function setName(d: FlowDoc, i: number, name: string): FlowDoc {
  const s = d.stages[i]
  return { ...withStage(d, i, { name }), canvas: renameStageSection(d.canvas, s.sid, s.name, name) }
}
export const setWho = (d: FlowDoc, i: number, who: string | null) => withStage(d, i, { who: { mode: 'assign', cands: who ? [who] : [] } })
export const setDays = (d: FlowDoc, i: number, n: number) => withStage(d, i, { sla: Math.min(WF_MAX_SLA, Math.max(1, Math.trunc(n) || 1)) })
/** Whoever says yes at a place — one after the last adds one; null takes that place away. */
export function setYes(d: FlowDoc, i: number, at: number, id: string | null): FlowDoc {
  const appr = [...d.stages[i].appr]
  if (id === null) appr.splice(at, 1)
  else if (at < MAX_YES) appr[at] = { ids: [id], rule: 'any' }
  return withStage(d, i, { appr })
}

export const addStage = (d: FlowDoc, at: number, name = ''): FlowDoc =>
  (d.stages.length >= WF_MAX_STAGES ? d : { ...d, stages: insertWfStage(d.stages, at, blankStage(name)) })
export const moveStage = (d: FlowDoc, from: number, to: number): FlowDoc => ({ ...d, stages: moveWfStage(d.stages, from, to) })

/** Taken out, and with it what it asks for. */
export function cutStage(d: FlowDoc, i: number): FlowDoc {
  const { sid } = d.stages[i]
  const sections = d.canvas.sections.flatMap(sec => {
    const fields = sec.fields.filter(f => homeOf(d, sec, f) !== sid)
      .map(f => (f.cols?.some(c => c.stage === sid) ? { ...f, cols: f.cols.map(c => (c.stage === sid ? { ...c, stage: f.stage } : c)) } : f))
    if (sec.stage !== sid) return [{ ...sec, fields }]
    return fields.length ? [{ ...sec, stage: null, fields }] : []
  })
  return { stages: removeWfStage(d.stages, i), canvas: { ...d.canvas, sections } }
}

/** Where one of a list goes among those that are left of it: after the last of those that stood before it. */
function placeOf(left: readonly string[], was: readonly string[], id: string): number {
  const before = was.slice(0, was.indexOf(id))
  return left.reduce((at, x, i) => (before.includes(x) ? i + 1 : at), 0)
}
const insert = <T,>(list: readonly T[], at: number, x: T): T[] => [...list.slice(0, at), x, ...list.slice(at)]
const putBack = (left: readonly CanvasField[], was: readonly CanvasField[], f: CanvasField) => insert(left, placeOf(left.map(x => x.id), was.map(x => x.id), f.id), f)

/** A stage taken out, put back where it stood with all it asked for; whatever was changed since stays as it is. */
export function backStage(now: FlowDoc, was: FlowDoc, sid: string): FlowDoc {
  const i = was.stages.findIndex(s => s.sid === sid)
  if (i < 0 || now.stages.some(s => s.sid === sid) || now.stages.length >= WF_MAX_STAGES) return now
  const sids = was.stages.map(s => s.sid)
  const at = placeOf(now.stages.map(s => s.sid), sids, sid)
  const put = insertWfStage(now.stages, at, { ...was.stages[i], back: null })
  // Where changes went back to: from this one, and to it.
  const own = was.stages[i].back
  const to = own === null ? -1 : put.findIndex(s => s.sid === sids[own])
  const stages = put.map((s, k) => (s.sid === sid ? { ...s, back: to >= 0 && to < k ? to : null } : s.back === null && k > at && was.stages.find(w => w.sid === s.sid)?.back === i ? { ...s, back: at } : s))
  const mine = new Set(asksOf(was, i).map(a => a.field.id))
  const cols = new Set(was.canvas.sections.flatMap(s => s.fields.flatMap(f => (f.cols ?? []).filter(c => c.stage === sid).map(c => c.id))))
  const order = was.canvas.sections.map(s => s.id)
  const sections = was.canvas.sections.reduce<CanvasSection[]>((list, sec) => {
    const fields = sec.fields.filter(f => mine.has(f.id))
    if (!fields.length && sec.stage !== sid) return list
    if (!list.some(s => s.id === sec.id)) return insert(list, placeOf(list.map(s => s.id), order, sec.id), { ...sec, fields })
    return list.map(s => (s.id === sec.id ? { ...s, stage: sec.stage === sid ? sid : s.stage, fields: fields.reduce<CanvasField[]>((l, f) => putBack(l, sec.fields, f), s.fields) } : s))
  }, now.canvas.sections)
  return {
    stages,
    canvas: { ...now.canvas, sections: sections.map(s => ({ ...s, fields: s.fields.map(f => (f.cols?.some(c => cols.has(c.id) && c.stage !== sid) ? { ...f, cols: f.cols.map(c => (cols.has(c.id) ? { ...c, stage: sid } : c)) } : f)) })) },
  }
}

/** The stage's own section, made where it has none; its place among the sections is its stage's. */
const withSection = (d: FlowDoc, sid: string): WfCanvas =>
  ensureStageSections(d.canvas, d.stages.filter(s => s.sid === sid || d.canvas.sections.some(x => x.stage === s.sid)))

/** Copied right after itself, with what it asks for. */
export function copyStage(d: FlowDoc, i: number): FlowDoc {
  if (d.stages.length >= WF_MAX_STAGES) return d
  const was = d.stages[i]
  const sid = newSid()
  const next: FlowDoc = { ...d, stages: insertWfStage(d.stages, i + 1, { ...structuredClone(was), sid }) }
  const asks = asksOf(d, i)
  if (!asks.length) return next
  const own = asks[0].section
  const fields = asks.map(({ field }) => ({
    ...structuredClone(field), id: canvasId('f'), stage: sid,
    ...(field.cols ? { cols: field.cols.map(c => ({ ...c, id: isHeads(field) && c === field.cols![0] ? headsId() : canvasId('k'), stage: !c.stage || c.stage === was.sid ? sid : c.stage })) } : {}),
  }))
  const canvas = withSection(next, sid)
  return {
    ...next,
    canvas: { ...canvas, sections: canvas.sections.map(s => (s.stage === sid ? { ...s, emoji: own.emoji, req: own.req, pic: own.pic, locked: own.locked, fields } : s)) },
  }
}

// ── What it asks for, changed ────────────────────────────────────────────────────

const kindFields = (f: CanvasField, kind: AskKind): CanvasField => {
  const k = ASK_KINDS.find(x => x.kind === kind)!
  const next = withType(f, k.type, f.stage)
  if (k.ask) next.ask = k.ask
  if (kind === 'table' && f.type !== 'Table') {
    next.cols = [0, 1, 2].map(() => newCol(f.stage))
    next.rows = [0, 1, 2].map(() => ['', '', ''])
  }
  return next
}
const newCol = (stage: string | null, name = '', type: ColType = 'Text'): CanvasCol => ({ ...newCanvasCol(stage, name), type, req: true, pic: true })

/** Every place a field stands, changed; what is changed belongs to its stage from then on. */
const mapAsk = (d: FlowDoc, id: string, fn: (f: CanvasField) => CanvasField[]): FlowDoc => ({
  ...d,
  canvas: {
    ...d.canvas,
    sections: d.canvas.sections.map(s => (s.fields.some(f => f.id === id) ? { ...s, fields: s.fields.flatMap(f => (f.id === id ? fn({ ...f, stage: homeOf(d, s, f) }) : [f])) } : s)),
  },
})

/** Asked for: required, and shown to the PIC where they say yes. After the one named, else at the end. */
export function addAsk(d: FlowDoc, i: number, label = '', after: string | null = null, kind: AskKind = 'text'): { doc: FlowDoc; id: string } {
  const { sid } = d.stages[i]
  const id = canvasId('f')
  const asks = asksOf(d, i)
  const field = kindFields({ id, label: label.slice(0, NAME_MAX), type: 'Text', stage: sid, req: true, pic: true }, kind)
  const last = asks.find(a => a.field.id === after)?.field.id ?? asks.at(-1)?.field.id
  if (last) {
    const full = asks.length >= MAX_ASKS
    return { doc: full ? d : { ...d, canvas: { ...d.canvas, sections: d.canvas.sections.map(s => ({ ...s, fields: s.fields.flatMap(f => (f.id === last ? [f, field] : [f])) })) } }, id: full ? last : id }
  }
  const canvas = withSection(d, sid)
  const own = canvas.sections.find(s => s.stage === sid)!
  return { doc: { ...d, canvas: { ...canvas, sections: canvas.sections.map(s => (s === own ? { ...s, fields: [...s.fields, field] } : s)) } }, id }
}
export const setAskName = (d: FlowDoc, id: string, label: string) => mapAsk(d, id, f => [{ ...f, label: label.slice(0, NAME_MAX) }])
export const setAskKind = (d: FlowDoc, id: string, kind: AskKind) => mapAsk(d, id, f => (askKind(f) === kind && (f.ask || kind === 'table' || kind === 'tick' || kind === 'date') ? [f] : [kindFields(f, kind)]))
export const cutAsk = (d: FlowDoc, id: string) => mapAsk(d, id, () => [])
/** …and put back where it stood, while its section is there. */
export function backAsk(now: FlowDoc, was: FlowDoc, id: string): FlowDoc {
  const sec = was.canvas.sections.find(s => s.fields.some(f => f.id === id))
  if (!sec || !now.canvas.sections.some(s => s.id === sec.id) || now.canvas.sections.some(s => s.fields.some(f => f.id === id))) return now
  const field = sec.fields.find(f => f.id === id)!
  return { ...now, canvas: { ...now.canvas, sections: now.canvas.sections.map(s => (s.id === sec.id ? { ...s, fields: putBack(s.fields, sec.fields, field) } : s)) } }
}
/** A line of text nobody wrote on: it asks for nothing, and is not missed. */
export const bareAsk = (f: CanvasField) => f.type !== 'Note' && !f.label.trim() && askKind(f) === 'text'

// ── A table: names on top and on the left ────────────────────────────────────────

/** A column that holds the rows' names is known by its key — or, in a table made before, by naming every row. */
const HEADS = 'rowhead'
const headsId = () => HEADS + canvasId('k')
const isHeads = (f: Pick<CanvasField, 'cols' | 'rows'>) => {
  const c = f.cols?.[0]
  return !!c && (c.id.startsWith(HEADS) || (c.type === 'Text' && !!f.rows?.length && f.rows.every(r => (r[0] ?? '').trim())))
}

export interface AskTable {
  /** Each row's name. */
  heads: string[]
  cols: CanvasCol[]
  /** What the workflow itself fills in, a row at a time. */
  cells: string[][]
}

/** A table as it is changed: a row's name stands by itself; one that says nothing of its rows shows the three its person gets. */
export function tableOf(f: CanvasField): AskTable {
  const cols = f.cols ?? []
  const rows = f.rows?.length ? f.rows : [[], [], []]
  const from = isHeads(f) ? 1 : 0
  return { heads: rows.map(r => (from ? r[0] ?? '' : '')), cols: cols.slice(from), cells: rows.map(r => cols.slice(from).map((_, k) => r[k + from] ?? '')) }
}

/** What its person typed in it, as a task keeps it: every row led by its name. */
export function tableAnswer(f: CanvasField, typed: readonly string[][]): string[][] {
  const v = tableOf(f)
  const led = isHeads(f)
  return v.heads.map((h, r) => [...(led ? [h] : []), ...v.cols.map((_, c) => v.cells[r][c] || (typed[r]?.[c] ?? ''))])
}

function putTable(f: CanvasField, v: AskTable): CanvasField {
  const was = isHeads(f) ? f.cols![0] : null
  const named = !!was || v.heads.some(h => h)
  const first: CanvasCol[] = named
    ? [{ id: was?.id.startsWith(HEADS) ? was.id : headsId(), name: was?.name || 'Part', type: 'Text', stage: f.stage, req: false, pic: was?.pic ?? true }] : []
  return { ...f, cols: [...first, ...v.cols], rows: v.heads.map((h, r) => [...(named ? [h] : []), ...v.cells[r]]) }
}
const mapTable = (d: FlowDoc, id: string, fn: (v: AskTable) => AskTable) => mapAsk(d, id, f => [putTable(f, fn(tableOf(f)))])

export const setHead = (d: FlowDoc, id: string, r: number, name: string) => mapTable(d, id, v => ({ ...v, heads: v.heads.map((h, k) => (k === r ? name.slice(0, COL_MAX) : h)) }))
/** A column's name, or what it takes: of another kind, what stood filled in goes. */
export const setCol = (d: FlowDoc, id: string, c: number, p: { name?: string; type?: ColType }) => mapTable(d, id, v => ({
  ...v, cols: v.cols.map((x, k) => (k === c ? { ...x, ...p, ...(p.name === undefined ? {} : { name: p.name.slice(0, COL_MAX) }) } : x)),
  cells: p.type && p.type !== v.cols[c]?.type ? v.cells.map(r => r.map((x, k) => (k === c ? '' : x))) : v.cells,
}))
export const addRow = (d: FlowDoc, id: string) => mapTable(d, id, v => (v.heads.length >= MAX_ROWS ? v : { ...v, heads: [...v.heads, ''], cells: [...v.cells, v.cols.map(() => '')] }))
export const cutRow = (d: FlowDoc, id: string, r: number) => mapTable(d, id, v => ({ ...v, heads: v.heads.filter((_, k) => k !== r), cells: v.cells.filter((_, k) => k !== r) }))
export const addCol = (d: FlowDoc, id: string) => mapAsk(d, id, f => {
  const v = tableOf(f)
  return [v.cols.length >= MAX_COLS - 1 ? f : putTable(f, { ...v, cols: [...v.cols, newCol(f.stage)], cells: v.cells.map(r => [...r, '']) })]
})
export const cutCol = (d: FlowDoc, id: string, c: number) => mapTable(d, id, v => ({ ...v, cols: v.cols.filter((_, k) => k !== c), cells: v.cells.map(r => r.filter((_, k) => k !== c)) }))
/** Its rows and its columns change places — while every column takes words, as rows take nothing else. */
export const canSwap = (v: AskTable) => v.cols.every(c => c.type === 'Text') && v.heads.length < MAX_COLS && v.cols.length <= MAX_ROWS
export const swapTable = (d: FlowDoc, id: string) => mapAsk(d, id, f => {
  const v = tableOf(f)
  if (!canSwap(v)) return [f]
  return [putTable(f, { heads: v.cols.map(c => c.name), cols: v.heads.map(h => newCol(f.stage, h)), cells: v.cols.map((_, c) => v.cells.map(r => r[c] ?? '')) })]
})

// ── Made ready ───────────────────────────────────────────────────────────────────

/** What a thing to hand in is called while nobody has said: its kind. */
const KIND_NAMES: Partial<Record<FieldType, string>> = { Number: 'Number', Select: 'Choice', 'Multi-select': 'Choices', Person: 'Person' }
const kindName = (f: CanvasField) => ASK_KINDS.find(k => k.kind === askKind(f))?.name ?? KIND_NAMES[f.type] ?? f.type

/** Every row named or none, every column named, one column at least. */
function tidyTable(f: CanvasField): CanvasField {
  const v = tableOf(f)
  // One column of words, every row of it filled in by the workflow: there is nothing left to fill in, and nothing is added.
  if (!v.cols.length && f.cols?.length) return f.cols[0].name.trim() ? f : { ...f, cols: [{ ...f.cols[0], name: 'Part' }] }
  const named = v.heads.some(h => h.trim())
  if (v.cols.length && v.cols.every(c => c.name.trim()) && (named ? v.heads.every(h => h.trim()) : !isHeads(f))) return f
  const heads = v.heads.map((h, r) => (named ? h.trim() || String(r + 1) : ''))
  const cols = (v.cols.length ? v.cols : [newCol(f.stage)]).map((c, k) => ({ ...c, name: c.name.trim() || `Column ${k + 1}`, stage: c.stage ?? f.stage }))
  const cells = v.cells.map(r => cols.map((_, k) => r[k] ?? ''))
  if (named) return putTable(f, { heads, cols, cells })
  return { ...f, cols, rows: f.rows?.length ? cells : [] }
}

/** As it is saved, or made into a task: a stage without a name is called by its number, a thing to hand in by its kind — only an
 * empty line of text, which asks for nothing, goes —, two of one name get numbers. */
export function tidyDoc(d: FlowDoc): FlowDoc {
  const stages = d.stages.map((s, i) => ({ ...s, name: titled(s, i) }))
  const canvas = stages.reduce((c, s, i) => renameStageSection(c, s.sid, d.stages[i].name, s.name), d.canvas)
  const inStage = new Map<string | null, Set<string>>()
  const sections = canvas.sections.map(sec => {
    const inSection = new Set<string>()
    return {
      ...sec,
      fields: sec.fields.flatMap(f => {
        const stage = homeOf(d, sec, f)
        if (f.type === 'Note') return f.block || f.label.trim() ? [{ ...f, stage }] : []
        if (bareAsk(f)) return []
        const label = f.label.trim() || kindName(f)
        const taken = inStage.get(stage) ?? new Set<string>()
        inStage.set(stage, taken)
        let as = label
        for (let n = 2; taken.has(as) || inSection.has(as); n++) as = `${label.slice(0, 54)} (${n})`
        taken.add(as)
        inSection.add(as)
        const next = { ...f, label: as, stage }
        return [f.type === 'Table' ? tidyTable(next) : next]
      }),
    }
  })
  return { stages, canvas: { ...canvas, sections } }
}

/** Only the stages somebody touched — the first where nobody has touched any. */
export function usedDoc(d: FlowDoc): FlowDoc {
  const none = d.stages.flatMap((_, i) => (untouched(d, i) ? [i] : []))
  return none.slice(none.length === d.stages.length ? 1 : 0).reverse().reduce((x, i) => cutStage(x, i), d)
}

/** What a stage asks for as its task page draws it. */
export const formOf = (d: FlowDoc, i: number): FormField[] => formFromRow(asksOf(d, i).map(a => fieldPayload(a.field)))

/** The stages as a task is made of them (mkt_task_create). `kept`: they are a saved workflow's still — keyed by its stages, each
 * thing by its own key and section, as mkt_product_begin copies them. */
export const taskStages = (d: FlowDoc, kept: boolean): Record<string, unknown>[] => stagesPayload(d.stages.map((s, i): DraftStage => ({
  key: s.sid, name: s.name, dept: '', who: whoOf(s), sla: s.sla, appr: [], levels: s.appr.map(l => ({ ids: l.ids, rule: l.rule })), back: s.back, picText: s.picText,
  ...(kept ? { sid: s.sid } : {}),
  form: asksOf(d, i).flatMap(({ field, section }) => formFromRow([fieldPayload(field)]).map(({ id, cols, ...f }): FormField => ({
    ...f, ...(kept ? { id, section: section.id, sectionTitle: section.title } : {}),
    ...(cols ? { cols: cols.map(({ id: key, ...c }) => (kept ? { id: key, ...c } : c)) } : {}),
    req: f.type !== 'Note' && (f.req !== false || section.req), pic: f.pic !== false && section.pic,
  }))),
})))

/** What has changed of a workflow, as mkt_flow_save takes it: only its parts that did; null when none has. */
export function docPatch(was: FlowDoc, now: FlowDoc): { stages?: unknown; canvas?: unknown } | null {
  const [a, b] = [docPayload(was), docPayload(now)]
  const patch = {
    ...(JSON.stringify(a.stages) === JSON.stringify(b.stages) ? {} : { stages: b.stages }),
    ...(JSON.stringify(a.canvas) === JSON.stringify(b.canvas) ? {} : { canvas: b.canvas }),
  }
  return Object.keys(patch).length ? patch : null
}

// ── Its sign ─────────────────────────────────────────────────────────────────────

/** The signs a workflow may take. */
export const FLOW_ICONS: readonly { icon: IconName; name: string }[] = [
  { icon: 'flow', name: 'Workflow' }, { icon: 'video', name: 'Video' }, { icon: 'photo', name: 'Photo' }, { icon: 'camera', name: 'Camera' }, { icon: 'ads', name: 'Ads' },
  { icon: 'share', name: 'Social media' }, { icon: 'flag', name: 'Banner' }, { icon: 'store', name: 'Shop' }, { icon: 'globe', name: 'Website' }, { icon: 'repeat', name: 'Repeat' },
  { icon: 'pack', name: 'Product' }, { icon: 'cal', name: 'Event' }, { icon: 'note', name: 'Note' }, { icon: 'mail', name: 'Mail' },
]
/** The one picked — or, on a workflow from before, what its name says. */
export function flowIcon(icon: string | null, name: string): IconName {
  const own = FLOW_ICONS.find(x => x.icon === icon)
  if (own) return own.icon
  const is = (p: RegExp) => p.test(name)
  return is(/video|reel|film/i) ? 'video' : is(/product (photo|shot)|shoot/i) ? 'camera' : is(/\bads?\b|media buy/i) ? 'ads' : is(/banner|bunting|standee/i) ? 'flag'
    : is(/booth|fair|store|shop|showroom/i) ? 'store' : is(/landing|website|web page/i) ? 'globe' : is(/weekly|monthly|daily/i) ? 'repeat' : is(/social|poster|post\b/i) ? 'share'
    : is(/photo|image|design|visual/i) ? 'photo' : 'flow'
}
