// A workflow's stages as the database keeps them (mig 20261113200000) — each a stable key (`sid`), its group (one of
// Marketing's — mkt_groups), who does it (one named, nobody yet, or 🔓 a handoff from the stage before to one of a
// shortlist), its working days, up to three approval levels of one or more people (any one of them, or everyone —
// flow.ts's ApprLevel), subtasks, where changes go back to, what the PIC reads. The fields live on the canvas
// (canvas.ts); the template-wide overdue rule and finish are flow.ts's. Builder › Workflow changes them as one document
// (flow-doc.ts, 2026-12-27); the AI connector tells them, with the warnings worth a look (marketing_builders). Pure.

import { canvasFromRow, type WfCanvas } from './canvas'
import {
  ASSIGN_ID, finishFromRow, levelsFromRow, MAX_LEVELS, NEXT_ID, overdueFromRow, PIC_ID,
  type ApprLevel, type FinishCfg, type OverdueCfg,
} from './flow'

export interface WfStage {
  /** The stage's key — kept for good, the canvas's fields name it. */
  sid: string
  name: string
  /** Its group's key ('' = none). */
  dept: string
  /** assign: the one in `cands`, or — none — whoever makes the task picks; prev: 🔓 the stage before hands it to one of `cands`. */
  who: { mode: 'assign' | 'prev'; cands: string[] }
  sla: number
  appr: ApprLevel[]
  split: boolean
  /** The earlier stage changes go back to; null = stay on this stage. */
  back: number | null
  picText: string
}

export interface WfGroup {
  key: string
  name: string
  /** oklch hue, 0–359. */
  hue: number
}

export interface WfCategory {
  id: string
  name: string
  emoji: string
  sort: number
}

export interface WfTemplate {
  id: string
  categoryId: string
  /** Its category's name (mkt_workflows.action). */
  category: string
  tname: string
  emoji: string
  note: string
  /** The product's promise, in working days. */
  promise: number | null
  locked: boolean
  draft: WfStage[]
  canvas: WfCanvas
  overdue: OverdueCfg
  finish: FinishCfg
  rev: number
  /** The last version published; 0 = never. */
  version: number
  changed: boolean
  /** The version running now — what the publish review compares with; null = never published. */
  published: { stages: WfStage[]; promise: number | null } | null
  publishedAt: string | null
  publishedBy: string | null
  updatedAt: string | null
  updatedBy: string | null
  /** Projects running on it now, whatever their version. */
  live: number
  /** Anything uses it — a project on it, a product linking it (2026-12-07: only then it stays). */
  inUse: boolean
}

export interface WfBook {
  categories: WfCategory[]
  groups: WfGroup[]
  templates: WfTemplate[]
}

export const WF_MAX_STAGES = 20
export const WF_MAX_SLA = 30
export const WF_MAX_APPROVALS = MAX_LEVELS
/** Marketing's own groups, as seeded (decision 4). */
export const DEFAULT_GROUPS: readonly WfGroup[] = [
  { key: 'content', name: 'Content', hue: 295 }, { key: 'social', name: 'Social Media', hue: 235 }, { key: 'design', name: 'Design', hue: 350 },
  { key: 'ads', name: 'Ads', hue: 270 }, { key: 'brand', name: 'Brand', hue: 195 },
]

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null)
let seq = 0
/** A new stage key: short letters and digits, as the database keeps them. */
export const newSid = () => `s${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** A template's stage as the database keeps it. */
export function wfStageFromRow(v: unknown): WfStage {
  const s = isObj(v) ? v : {}
  const who = isObj(s.who) ? s.who : {}
  return {
    sid: str(s.sid) || newSid(),
    name: str(s.name),
    dept: str(s.dept),
    who: { mode: who.mode === 'prev' ? 'prev' : 'assign', cands: Array.isArray(who.cands) ? who.cands.filter((c): c is string => typeof c === 'string') : [] },
    sla: Math.min(WF_MAX_SLA, Math.max(1, int(s.sla) ?? 1)),
    appr: levelsFromRow(s.appr).slice(0, MAX_LEVELS),
    split: s.split === true,
    back: int(s.back),
    picText: str(s.picText),
  }
}

/** mkt_workflows(): the categories, the groups and the templates. */
export function workflowBookFromRow(v: unknown): WfBook {
  const o = isObj(v) ? v : {}
  const categories = (Array.isArray(o.categories) ? o.categories : []).filter(isObj).map((c, i) => ({
    id: str(c.id), name: str(c.name), emoji: str(c.emoji) || '✨', sort: int(c.sort) ?? i,
  }))
  const groups = (Array.isArray(o.groups) ? o.groups : []).filter(isObj).map(g => ({ key: str(g.key), name: str(g.name), hue: int(g.hue) ?? 60 }))
  const templates = (Array.isArray(o.workflows) ? o.workflows : []).filter(isObj).map((w): WfTemplate => {
    const category = str(w.action)
    const pub = Array.isArray(w.pubStages) ? { stages: w.pubStages.map(wfStageFromRow), promise: int(w.pubPromise) } : null
    return {
      id: str(w.id),
      categoryId: str(w.categoryId),
      category,
      tname: str(w.tname),
      emoji: str(w.emoji) || '✨',
      note: str(w.note),
      promise: int(w.promise),
      locked: w.locked === true,
      draft: Array.isArray(w.draft) ? w.draft.map(wfStageFromRow) : [],
      canvas: canvasFromRow(w.canvas),
      overdue: overdueFromRow(w.overdue),
      finish: finishFromRow(w.finish, category),
      rev: int(w.rev) ?? 1,
      version: int(w.version) ?? 0,
      changed: w.changed !== false,
      published: pub,
      publishedAt: strOrNull(w.publishedAt),
      publishedBy: strOrNull(w.publishedBy),
      updatedAt: strOrNull(w.updatedAt),
      updatedBy: strOrNull(w.updatedBy),
      live: int(w.live) ?? 0,
      inUse: typeof w.inUse === 'boolean' ? w.inUse : (int(w.version) ?? 0) > 0,
    }
  })
  return { categories, groups: groups.length ? groups : [...DEFAULT_GROUPS], templates }
}

/** The stages as a version runs them: locked, every stage is MM's to assign — no 🔓 handoffs, no subtasks. */
export function asRun(stages: readonly WfStage[], locked: boolean): WfStage[] {
  return locked ? stages.map(s => ({ ...s, who: { mode: 'assign', cands: s.who.cands }, split: false })) : [...stages]
}

export const totalDays = (stages: readonly WfStage[]) => stages.reduce((n, s) => n + s.sla, 0)
export const picTimes = (stages: readonly WfStage[]) => stages.reduce((n, s) => n + s.appr.filter(l => l.ids.includes(PIC_ID)).length, 0)

// ── Names ────────────────────────────────────────────────────────────────────────

/** …as the Approval section's one-line summary names them. */
export const idShort = (id: string, nameOf: (id: string) => string) =>
  (id === PIC_ID ? '🔗 PIC' : id === ASSIGN_ID ? '👤 Picked at assignment' : id === NEXT_ID ? '⏭ Next stage’s person' : nameOf(id))

/** The Approval section's summary: "Rachel & Daniel → 🔗 PIC" (any one: " / "); "No approval". */
export const apprSummary = (appr: readonly ApprLevel[], nameOf: (id: string) => string) =>
  appr.length ? appr.map(l => l.ids.map(id => idShort(id, nameOf)).join(l.rule === 'all' ? ' & ' : ' / ') || '—').join(' → ') : 'No approval'

/** The Who section's summary: the one named, or nobody yet. */
export function whoSummary(stage: WfStage, at: number, locked: boolean, nameOf: (id: string) => string): string {
  if (locked || stage.who.mode !== 'prev') return stage.who.cands.map(nameOf).filter(Boolean).join(' / ') || '👤 Chosen with the task'
  return stage.who.cands.length ? `🔓 Stage ${at}'s person picks · ${stage.who.cands.map(nameOf).join(' / ')}` : '🔓 Handoff · shortlist empty'
}

// ── Warnings, problems ───────────────────────────────────────────────────────────

/** Where a warning's Fix goes: a stage's Who or Approval section; none for the promise (its stepper is beside it). */
export type WfFix = { section: 'who' | 'appr'; at: number } | null
export interface WfWarning {
  key: string
  text: string
  fix: WfFix
}

/** The handoff's four warnings — worth a look, never a stop — on the stages as they run. */
export function wfWarnings(stages: readonly WfStage[], locked: boolean, promise: number | null): WfWarning[] {
  const run = asRun(stages, locked)
  const out: WfWarning[] = []
  run.forEach((s, i) => {
    if (s.who.mode === 'prev' && !s.who.cands.length) out.push({ key: `short-${s.sid}`, text: `Stage ${i + 1} · 🔓 handoff has no shortlist`, fix: { section: 'who', at: i } })
  })
  const total = totalDays(run)
  if (promise != null && total > promise) out.push({ key: 'promise', text: `Longer than product promise (${total} > ${promise} days)`, fix: null })
  if (picTimes(run) >= 3) {
    const last = run.map((s, i) => (s.appr.some(l => l.ids.includes(PIC_ID)) ? i : -1)).filter(i => i >= 0).pop() ?? 0
    out.push({ key: 'pic3', text: 'PIC approves 3+ times', fix: { section: 'appr', at: last } })
  }
  if (run.length && !run.some(s => s.appr.length)) out.push({ key: 'noappr', text: 'No approval in this workflow', fix: { section: 'appr', at: run.length - 1 } })
  return out
}

// ── New stages and templates ─────────────────────────────────────────────────────

/** A stage added beside another (the prototype's): "New stage", that stage's group, anyone can assign, a day, no approval. */
export function newWfStage(beside?: Pick<WfStage, 'dept'>): WfStage {
  return { sid: newSid(), name: 'New stage', dept: beside?.dept ?? 'design', who: { mode: 'assign', cands: [] }, sla: 1, appr: [], split: false, back: null, picText: '' }
}

/** The stages after one was added, moved, copied or taken out: where changes go back to follows the stage it named (by
 * key), and forgets one gone or no longer before it. */
export function remapBack(prev: readonly WfStage[], next: readonly WfStage[]): WfStage[] {
  return next.map((s, i) => {
    if (s.back == null) return s
    // `back` counts in the old order (a copy carries its original's).
    const sid = prev[s.back]?.sid
    const at = sid ? next.findIndex(x => x.sid === sid) : -1
    const back = at >= 0 && at < i ? at : null
    return back === s.back ? s : { ...s, back }
  })
}

/** A stage moved from one place to another. */
export function moveWfStage(stages: readonly WfStage[], from: number, to: number): WfStage[] {
  if (from === to || from < 0 || from >= stages.length) return [...stages]
  const arr = [...stages]
  const [x] = arr.splice(from, 1)
  arr.splice(Math.max(0, Math.min(to, arr.length)), 0, x)
  return remapBack(stages, arr)
}

/** A stage put in at a place. */
export function insertWfStage(stages: readonly WfStage[], at: number, s: WfStage): WfStage[] {
  const arr = [...stages]
  arr.splice(Math.max(0, Math.min(at, arr.length)), 0, s)
  return remapBack(stages, arr)
}

/** A stage taken out. */
export const removeWfStage = (stages: readonly WfStage[], at: number): WfStage[] => remapBack(stages, stages.filter((_, i) => i !== at))

/** A new template's one stage (the prototype's + Template): named for its category, Design, anyone can assign, two days, the
 * PIC approves. */
export function firstWfStage(category: string): WfStage {
  return { ...newWfStage(undefined), name: category.trim().slice(0, 80) || 'Stage 1', sla: 2, appr: [{ ids: [PIC_ID], rule: 'any' }] }
}

/** A group's name; "—" for none. */
export const groupNameOf = (groups: readonly WfGroup[], key: string) => groups.find(g => g.key === key)?.name ?? (key ? key : '—')

// ── Saving ───────────────────────────────────────────────────────────────────────

/** The stages as mkt_workflow_save takes them. */
export function wfStagesPayload(stages: readonly WfStage[]): Record<string, unknown>[] {
  return stages.map(s => ({
    sid: s.sid,
    name: s.name,
    dept: s.dept,
    who: { mode: s.who.mode, cands: s.who.cands },
    sla: Math.min(WF_MAX_SLA, Math.max(1, Math.trunc(s.sla))),
    appr: s.appr.slice(0, WF_MAX_APPROVALS).map(l => ({ ids: l.ids, rule: l.rule })),
    split: s.split,
    back: s.back,
    picText: s.picText,
  }))
}
