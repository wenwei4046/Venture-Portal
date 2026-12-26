// A workflow template's canvas (Workflow Builder 2a — 2026-11-13, `docs/design_handoff_workflow_builder/` › Canvas
// template, mig 20261113200000): the task page of a project started from it, laid out — 📋 Requirements first (from the
// intake minutes, read-only), then its sections, then the Free space. The canvas is now the ONLY place fields are
// defined: every field and every table column names the stage that fills it in by the stage's key (`sid`), so a
// stage renamed or moved keeps its fields; one that belongs to none stands where saving puts it (mkt_wf_publish_ready,
// flow-doc.ts). Each section, field and column is ⭐ required before its stage submits or not, 👁 shown to the PIC or
// not. Pure.

import { blockLabel, blockOf, type BlockKind } from './blocks'
import { askOf, calOf, COL_TYPES, FIELD_TYPES, type ColType, type FieldAsk, type FieldCal, type FieldType } from './tasks'

export { COL_TYPES, FIELD_TYPES }
export type { ColType, FieldType }

/** A table's column — filled in at its own stage. */
export interface CanvasCol {
  id: string
  name: string
  type: ColType
  stage: string | null
  req: boolean
  pic: boolean
}

export interface CanvasField {
  id: string
  label: string
  type: FieldType
  /** The stage that fills it in (its sid); null until picked. */
  stage: string | null
  req: boolean
  pic: boolean
  cal?: FieldCal | null
  opts?: string[]
  list?: string
  cols?: CanvasCol[]
  rows?: string[][]
  /** A Note that is a block of the page (blocks.ts): its words are `label`, what it holds `body`. */
  block?: BlockKind
  body?: string
  ask?: FieldAsk
}

export interface CanvasSection {
  id: string
  emoji: string
  title: string
  /** The stage it belongs to (a sid); null = any. */
  stage: string | null
  locked: boolean
  req: boolean
  pic: boolean
  fields: CanvasField[]
}

export interface WfCanvas {
  /** 📋 Requirements: always first, locked, read-only — only whether the PIC sees it is set. */
  req: { pic: boolean }
  sections: CanvasSection[]
}

/** A stage as the canvas needs it: its key and its name. */
export interface StageRef {
  sid: string
  name: string
}

/** Each kind's glyph (the prototype's). */
export const TYPE_GLYPH: Record<FieldType, string> = {
  Text: 'Aa', Number: '#', Select: '◉', 'Multi-select': '☰', Date: '▦', Person: '◎', File: '⎘', Checkbox: '☑', Table: '▤', Note: '✎',
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
let seq = 0
/** A new id: short letters and digits, as the database keeps them. */
export const canvasId = (p: 'c' | 'f' | 'k' | 'x') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const isChoice = (t: FieldType) => t === 'Select' || t === 'Multi-select'
const sidOf = (v: unknown) => (typeof v === 'string' && v ? v : null)

function colFromRow(v: unknown): CanvasCol | null {
  if (!isObj(v)) return null
  const type = COL_TYPES.find(t => t === v.type)
  if (!type) return null
  return { id: str(v.id) || canvasId('k'), name: str(v.name), type, stage: sidOf(v.stage), req: v.req === true, pic: v.pic === true }
}

function fieldFromRow(v: unknown): CanvasField | null {
  if (!isObj(v)) return null
  const type = FIELD_TYPES.find(t => t === v.type)
  if (!type) return null
  const f: CanvasField = { id: str(v.id) || canvasId('f'), label: str(v.label), type, stage: sidOf(v.stage), req: type !== 'Note' && v.req === true, pic: v.pic === true }
  if (type === 'Date' && isObj(v.cal)) f.cal = calOf(v.cal)
  const ask = askOf(type, v.ask)
  if (ask) f.ask = ask
  const block = type === 'Note' && isObj(v.block) ? blockOf(v.block.kind) : null
  if (block && isObj(v.block)) {
    f.block = block
    f.label = str(v.block.text)
    if (str(v.block.body)) f.body = str(v.block.body)
  }
  if (isChoice(type)) {
    f.opts = Array.isArray(v.opts) ? v.opts.filter((o): o is string => typeof o === 'string') : []
    if (typeof v.list === 'string' && v.list) f.list = v.list
  }
  if (type === 'Table') {
    f.cols = (Array.isArray(v.cols) ? v.cols : []).map(colFromRow).filter((c): c is CanvasCol => !!c)
    f.rows = Array.isArray(v.rows) ? v.rows.filter(Array.isArray).map(r => (r as unknown[]).map(c => (typeof c === 'string' ? c : ''))) : []
  }
  return f
}

/** The canvas as the database keeps it (mkt_workflows().canvas). */
export function canvasFromRow(v: unknown): WfCanvas {
  const c = isObj(v) ? v : {}
  const req = isObj(c.req) ? c.req : {}
  const sections = Array.isArray(c.sections) ? c.sections.filter(isObj) : []
  return {
    req: { pic: req.pic !== false },
    sections: sections.map(s => ({
      id: str(s.id) || canvasId('c'),
      emoji: str(s.emoji) || '📝',
      title: str(s.title),
      stage: sidOf(s.stage),
      locked: s.locked === true,
      req: s.req === true,
      pic: s.pic === true,
      fields: (Array.isArray(s.fields) ? s.fields : []).map(fieldFromRow).filter((f): f is CanvasField => !!f),
    })),
  }
}

/** A field as mkt_workflow_save takes it. */
export function fieldPayload(f: CanvasField): Record<string, unknown> {
  return {
    id: f.id, label: f.block ? blockLabel(f.block, f.label) : f.label, type: f.type, stage: f.stage, req: f.type !== 'Note' && f.req, pic: f.pic,
    ...(f.type === 'Note' && f.block ? { block: { kind: f.block, text: f.label, body: f.body ?? '' } } : {}),
    ...(f.type === 'Date' && f.cal ? { cal: { kind: f.cal.kind, pic: f.cal.pic } } : {}),
    ...(f.ask ? { ask: f.ask } : {}),
    ...(isChoice(f.type) ? { opts: f.opts ?? [] } : {}),
    ...(isChoice(f.type) && f.list ? { list: f.list } : {}),
    ...(f.type === 'Table' ? {
      cols: (f.cols ?? []).map(c => ({ id: c.id, name: c.name, type: c.type, stage: c.stage, req: c.req, pic: c.pic })),
      rows: (f.rows ?? []).map(r => (f.cols ?? []).map((_, i) => r[i] ?? '')),
    } : {}),
  }
}

/** The canvas as mkt_workflow_save takes it. */
export function canvasPayload(c: WfCanvas): Record<string, unknown> {
  return {
    req: { pic: c.req.pic },
    sections: c.sections.map(s => ({
      id: s.id, emoji: s.emoji, title: s.title, stage: s.stage, locked: s.locked, req: s.req, pic: s.pic,
      fields: s.fields.map(fieldPayload),
    })),
  }
}

/** A stage's own section, as a new stage gets one (🎯, titled by it, required, shown to the PIC). */
export const stageSection = (st: StageRef): CanvasSection =>
  ({ id: canvasId('x'), emoji: '🎯', title: st.name.slice(0, 60), stage: st.sid, locked: false, req: true, pic: true, fields: [] })

/** Every stage with a section of its own: a stage with none gets one, after the last section of the stage before it. */
export function ensureStageSections(c: WfCanvas, stages: readonly StageRef[]): WfCanvas {
  const missing = stages.filter(st => !c.sections.some(s => s.stage === st.sid))
  if (!missing.length) return c
  const sections = [...c.sections]
  for (const st of missing) {
    const at = stages.findIndex(x => x.sid === st.sid)
    const before = new Set(stages.slice(0, at).map(x => x.sid))
    let pos = 0
    sections.forEach((s, i) => { if (s.stage && before.has(s.stage)) pos = i + 1 })
    sections.splice(pos, 0, stageSection(st))
  }
  return { ...c, sections }
}

/** A stage renamed: the sections titled by it follow its name. */
export function renameStageSection(c: WfCanvas, sid: string, was: string, now: string): WfCanvas {
  if (!c.sections.some(s => s.stage === sid && s.title === was.slice(0, 60))) return c
  return { ...c, sections: c.sections.map(s => (s.stage === sid && s.title === was.slice(0, 60) ? { ...s, title: now.slice(0, 60) } : s)) }
}

/** A column added: Text, filled in at the given stage. */
export function newCanvasCol(stage: string | null, name = 'New column'): CanvasCol {
  return { id: canvasId('k'), name, type: 'Text', stage, req: false, pic: false }
}

/** A field with a new kind of answer: options for a choice, a calendar mark only on a date, columns only on a table. */
export function withType(f: CanvasField, type: FieldType, stage: string | null = f.stage): CanvasField {
  const next: CanvasField = { ...f, type }
  if (type !== f.type) delete next.ask
  if (type !== 'Note') {
    delete next.block
    delete next.body
  }
  if (!isChoice(type)) {
    delete next.opts
    delete next.list
  } else if (!next.opts) next.opts = []
  if (type !== 'Date') delete next.cal
  if (type === 'Note') next.req = false
  if (type === 'Table') {
    if (!next.cols?.length) next.cols = [newCanvasCol(stage, 'Column 1')]
    if (!next.rows) next.rows = []
  } else {
    delete next.cols
    delete next.rows
  }
  return next
}
