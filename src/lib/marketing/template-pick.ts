// New Project from a workflow template (2026-12-24, mig 20261224100000 — the user: a task has 7 or 10 stages, "每个 stage
// 可以不一样，也可以有 approval"): the templates published, and one laid out as New Project's stages — each with its days,
// its approval levels as the template has them (one or more people, any one or everyone), where changes go back to, and
// the canvas's fields it fills in with their settings (⭐ the field's or its section's, 👁 both — as mkt_product_begin
// copies them to a deliverable). Who does a stage is picked here; a shortlist of one is them. Pure.

import { levelsFromRow, MAX_LEVELS } from './flow'
import { formFromRow, stageKey, type DraftStage, type PickPerson } from './tasks'
import { wfStageFromRow, type WfStage } from './workflows'

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** A published template at the version running now. */
export interface TemplatePick {
  id: string
  category: string
  name: string
  emoji: string
  version: number
  stages: WfStage[]
  /** The canvas's sections as the database keeps them. */
  sections: Record<string, unknown>[]
}

/** The template a task starts from, as its form keeps it. */
export interface TemplateRef {
  id: string
  version: number
  /** "Video · Standard" */
  name: string
}

/** mkt_workflow_picker(): the templates published, by category. */
export function templatePicksFromRow(v: unknown): TemplatePick[] {
  return (Array.isArray(v) ? v : []).filter(isObj).flatMap(w => {
    const stages = Array.isArray(w.stages) ? w.stages.map(wfStageFromRow) : []
    if (!str(w.id) || !Number.isInteger(w.version) || !stages.length) return []
    const canvas = isObj(w.canvas) ? w.canvas : {}
    return [{
      id: str(w.id), category: str(w.category), name: str(w.name), emoji: str(w.emoji) || '✨', version: w.version as number, stages,
      sections: Array.isArray(canvas.sections) ? canvas.sections.filter(isObj) : [],
    }]
  })
}

export const refOf = (t: TemplatePick): TemplateRef => ({ id: t.id, version: t.version, name: `${t.category} · ${t.name}` })

/** A draft's template put back; null for none. */
export function refFromRow(v: unknown): TemplateRef | null {
  return isObj(v) && str(v.id) && Number.isInteger(v.version) && (v.version as number) > 0
    ? { id: str(v.id), version: v.version as number, name: str(v.name) } : null
}

/** A template's stages as New Project lays them out. */
export function stagesOfTemplate(t: TemplatePick, people: readonly PickPerson[]): DraftStage[] {
  return t.stages.map((w, i): DraftStage => {
    const cands = w.who.cands.filter(id => people.some(p => p.id === id))
    const one = cands.length === 1 ? people.find(p => p.id === cands[0]) ?? null : null
    return {
      key: stageKey(),
      sid: w.sid,
      name: w.name,
      dept: one?.group ?? '',
      who: one?.id ?? null,
      ...(cands.length ? { cands } : {}),
      sla: w.sla,
      appr: [],
      levels: w.appr.slice(0, MAX_LEVELS).map(l => ({ ids: [...l.ids], rule: l.rule })),
      form: formFromRow(t.sections.flatMap(sec => (Array.isArray(sec.fields) ? sec.fields : []).filter(isObj)
        .filter(f => f.stage === w.sid)
        .map(f => ({
          ...f, section: str(sec.id), sectionTitle: str(sec.title),
          req: f.type !== 'Note' && (f.req !== false || sec.req === true),
          pic: f.pic !== false && sec.pic !== false,
        })))),
      back: w.back != null && w.back < i ? w.back : null,
      picText: w.picText,
    }
  })
}

/** What a draft keeps of a template's stage beside the rest. */
export function templatePartOf(s: Record<string, unknown>): Pick<DraftStage, 'sid' | 'levels' | 'cands'> {
  if (!str(s.sid)) return {}
  const raw = Array.isArray(s.levels) ? s.levels : []
  return {
    sid: str(s.sid),
    levels: levelsFromRow(raw).slice(0, MAX_LEVELS).map((l, k) => ({ ids: l.ids, rule: l.rule, ...(isObj(raw[k]) && raw[k].picAll === true ? { picAll: true } : {}) })),
    ...(Array.isArray(s.cands) && s.cands.length ? { cands: s.cands.filter((x): x is string => typeof x === 'string').slice(0, 20) } : {}),
  }
}
