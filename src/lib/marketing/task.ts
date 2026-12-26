// A task's page (`New Task Page.dc.html`; mig 20261023234000's mkt_project): the project, its stages with their forms
// and work, its trail, its series — read here, and what the page draws for whoever looks at it: where it stands, what
// they may do now (Accept, Submit for approval / Complete stage, Approve / Request changes), the stage rail, each stage's
// work, the trail in the store's words (hm-store.js). Pure.

import { officeTime } from '@/lib/office-time'
import {
  approverNow, waitsNow, daysBetween, holidaysFromRow, longDay, personFromRow, projectFromRow, rowsOf, shortDay, sourceFromRow, stageFromRow, subFromRow,
  postedFromRow, subtaskFromRow, type MktDelivery, type MktHoliday, type MktPerson, type MktPosted, type MktProject, type MktProjectStatus, type MktSource,
  type MktStage, type MktStageStatus, type MktSub, type MktSubtask, type MktSubtaskStatus,
} from './board'
import { adsEventText } from './ads'
import { monthLabel } from './billing'
import { isManagerTitle } from './groups'
import { ruleFromRow, ruleText, periodText, type RecurRule } from './recur'
import { formFromRow, missingWork, TASK_TYPES, workFromRow, type FormField, type StageWork, type TaskType } from './tasks'
import { minutesFromRow, type MinutesDoc, type PicReply } from './project'
import { minutesState, picWho } from './task-minutes'
import {
  finishFromRow, levelsText, overdueFromRow, PIC_ID, type FinishCfg, type FlowAt, type FlowStage, type OverdueCfg,
} from './flow'

/** An approval level as a deliverable's template has it (②b-2a): a person, the PIC on the link, or one the manager picks
 * at assignment. */
export type PlanAppr = { kind: 'person'; staff: string } | { kind: 'pic'; all?: boolean } | { kind: 'assign' }

/** The PICs' approvals kept while an approval waits for both (a stage's at its version and level, the minutes' for their
 * sending — mig 20261025035000): whose ("1" · "2"), by name. */
export type PicOk = Partial<Record<'1' | '2', { name: string; at: string | null }>>

export interface TaskStage extends MktStage {
  mode: 'person' | 'assign' | 'prev'
  cands: string[]
  /** The words beside its person ("+ talent"). */
  extra: string | null
  /** Its approval levels in the plan's one-person shape (each level's first), one picked at assignment included — the
   * Assignment Plan's. The levels themselves (any / all, several on one) are `levels` (MktStage). */
  plan: PlanAppr[]
  /** Its stable key in its template (a stage of a version since the Workflow Builder 2a), else null. */
  sid: string | null
  /** When its overdue rule last told its people (mig 20261113210000). */
  lateToldAt: string | null
  /** What the PIC reads of it on the link (≤ 120), null for none. */
  picText: string | null
  /** The PICs' approvals of this version at this level (mig 20261025035000). */
  picOk: PicOk | null
  form: FormField[]
  back: number | null
  work: StageWork
}

/** A sub-task as its own page needs it: the field it is for as it was given (null: a part of its own), what stands in it. */
export interface TaskSubtask extends MktSubtask {
  ask: FormField | null
  work: StageWork
}

export interface TaskEvent {
  id: number
  at: string
  actor: string
  action: string
  stage: number | null
  stageName: string | null
  fromTo: string | null
  reason: string | null
  version: string | null
  data: Record<string, unknown> | null
}

export type FreeType = 'text' | 'heading' | 'check' | 'divider'
export interface FreeBlock {
  id: string
  type: FreeType
  text: string
  done: boolean
  by: string
}

export interface TaskRun {
  id: string
  run: number
  trackId: string
  status: MktProjectStatus
  startsOn: string | null
  dueOn: string | null
  stage: MktStageStatus | null
}

export interface TaskSeries {
  id: string
  trackId: string
  title: string
  status: MktProjectStatus
  rule: RecurRule | null
  runs: TaskRun[]
}

/** What a deliverable is of its product (②b-2a): its category, its action, which of how many. */
export interface TaskDeliv {
  group: string
  item: string
  n: number
  of: number
  /** Its month's run (②b-2f): 1 the month the work started, then one a month — a recurring product's alone. */
  run?: number
}

export interface TaskProject extends MktProject {
  brief: string | null
  qType: TaskType | null
  createdBy: string | null
  /** Who is told once it is done (2026-12-20) — a run's, its series'. */
  notifyDone: string[]
  free: FreeBlock[]
  /** A deliverable's product project. */
  parentProject: { id: string; trackId: string; title: string; status: MktProjectStatus } | null
  deliv: TaskDeliv | null
  /** A deliverable's template is locked: every stage the manager's to assign, no subtasks. */
  locked: boolean
  /** The project's second PIC (the user's answer 29), null for none. */
  pic2: string | null
  /** Its posts marked posted (④-2c — answer 15): "<stage>:<field>" → when, by whom, the link. */
  posted: Record<string, MktPosted>
  /** The project it was opened from (④-4c — answer 23); a run's, its series'. */
  source: MktSource | null
  /** Its minutes go to the PIC (②a-4): where that stands; a run's, its series'. */
  picMinutes: TaskPicMinutes | null
  /** Its stages ask the PIC on the link and its minutes do not (②a-5): the PICs and their links; a run's, its series'. */
  picLink: TaskPicLink | null
  /** ⏰ When a stage is late — its template version's, copied when the work started (mig 20261113210000); null: none. */
  overdue: OverdueCfg | null
  /** 🏁 When the task is done — its template version's; null: none (a quick task). */
  finish: FinishCfg | null
  /** The doer's own table columns on this task: a table field's id (else its label) → its columns. */
  extraCols: Record<string, TaskCol[]>
  /** The workflow it runs on: its category, the template's name, the version. */
  wf: { category: string; tname: string; version: number } | null
  /** The canvas's sections (titles and emoji), each naming the stage (sid) that fills it in, null = any. */
  sections: { id: string; emoji: string; title: string; stage: string | null }[]
}

/** A column a table takes on the task page (+ Add column) — the template's column types. */
export const TASK_COL_TYPES = ['Text', 'Number', 'Checkbox', 'Date', 'Person'] as const
export type TaskColType = (typeof TASK_COL_TYPES)[number]
/** A column the doer added on this task only: who added it (only they take it off), at which stage. */
export interface TaskCol {
  id: string
  name: string
  type: TaskColType
  by: string | null
  stage: number | null
}

export function extraColsFromRow(v: unknown): Record<string, TaskCol[]> {
  if (!isObj(v)) return {}
  return Object.fromEntries(Object.entries(v).map(([k, list]): [string, TaskCol[]] => [k, (Array.isArray(list) ? list : []).filter(isObj).flatMap((c): TaskCol[] => {
    const type = TASK_COL_TYPES.find(t => t === c.type) ?? 'Text'
    return str(c.id) ? [{ id: str(c.id), name: str(c.name), type, by: strOrNull(c.by), stage: typeof c.stage === 'number' ? c.stage : null }] : []
  })]).filter(([, list]) => list.length > 0))
}

/** The task's own columns of one table field (keyed by its id, else its label). */
export const extraColsOf = (p: Pick<TaskProject, 'extraCols'>, f: Pick<FormField, 'label'> & { id?: string }) =>
  p.extraCols[f.id ?? f.label] ?? p.extraCols[f.label] ?? []

/** A level in the plan's one-person shape: legacy {kind}, or a 2a level by its first id. */
function planAppr(a: Record<string, unknown>): PlanAppr[] {
  if (a.kind === 'pic') return [a.all === true ? { kind: 'pic', all: true } : { kind: 'pic' }]
  if (a.kind === 'assign') return [{ kind: 'assign' }]
  if (a.kind === 'person' && typeof a.staff === 'string') return [{ kind: 'person', staff: a.staff }]
  if (Array.isArray(a.ids)) {
    const id = a.ids.find((x): x is string => typeof x === 'string' && x.length > 0)
    if (!id) return []
    // The next stage's person: the one it stands for now, none before they are known.
    if (id === 'next') return typeof a.nextWho === 'string' && a.nextWho ? [{ kind: 'person', staff: a.nextWho }] : []
    return id === PIC_ID ? [a.picAll === true ? { kind: 'pic', all: true } : { kind: 'pic' }] : id === 'assign' ? [{ kind: 'assign' }] : [{ kind: 'person', staff: id }]
  }
  return []
}

/** The running task in the shared rules' terms (flow.ts) — what the task page's strip, banner and focus reckon from:
 * each stage's doer, levels, due day, done; where it stands now (the stage, the level, who approved it). */
export function flowOf(page: Pick<MktTaskPage, 'project' | 'stages'>): { stages: FlowStage[]; at: FlowAt } {
  const p = page.project
  const done = p.status === 'done'
  const stages: FlowStage[] = page.stages.map(s => ({ doer: s.owner, levels: s.levels, dueOn: s.dueOn, done: done || s.status === 'done' }))
  const last = Math.max(0, page.stages.length - 1)
  const at = Math.min(Math.max(0, p.cur), last)
  const cur = page.stages[at]
  return {
    stages,
    at: { cur: at, level: !done && cur?.status === 'review' ? cur.apprIdx : -1, ok: cur?.status === 'review' ? cur.apprOk : {}, done },
  }
}

/** A task's links for the stages the PIC approves (②a-5, mig 20261025235000 — the user's answer 52): its PICs, their
 * WhatsApps, each one's link, made at Create. */
export interface TaskPicLink {
  pic: string
  whatsapp: string
  pic2: string
  whatsapp2: string
  link: string
  link2: string | null
}

export function picLinkFromRow(v: unknown): TaskPicLink | null {
  if (!isObj(v) || !str(v.link)) return null
  return { pic: str(v.pic), whatsapp: str(v.whatsapp), pic2: str(v.pic2), whatsapp2: str(v.whatsapp2), link: str(v.link), link2: strOrNull(v.link2) }
}

/** Where the PIC's approval of a task's minutes stands (②a-4, mig 20261025231000 — the user's answers 52, 53): the task's
 * way to its work ('minutes' not sent yet, 'waiting_pic', 'changes' — then under way), its PICs and their links, the last
 * answer, the manager's start before approval, the edit that sent it back to them. */
export interface TaskPicMinutes {
  status: MktProjectStatus
  pic: string
  whatsapp: string
  pic2: string
  whatsapp2: string
  link: string | null
  link2: string | null
  sentAt: string | null
  reply: PicReply | null
  override: { by: string; at: string | null; reason: string } | null
  /** Whose approvals this sending has while it waits for both PICs. */
  ok: PicOk | null
  /** Sent back to the PIC by an edit after an approval: what changed. */
  edited: string | null
}

/** A task waits for the PIC before its work starts (②a-4): its minutes not sent yet, sent, or sent back with changes. */
export const picWaits = (pm: Pick<TaskPicMinutes, 'status'> | null | undefined) =>
  !!pm && (pm.status === 'minutes' || pm.status === 'waiting_pic' || pm.status === 'changes')

export function picMinutesFromRow(v: unknown): TaskPicMinutes | null {
  if (!isObj(v)) return null
  const reply = isObj(v.reply) ? v.reply : null
  const override = isObj(v.override) ? v.override : null
  return {
    status: projectFromRow({ status: v.status }).status,
    pic: str(v.pic), whatsapp: str(v.whatsapp), pic2: str(v.pic2), whatsapp2: str(v.whatsapp2),
    link: strOrNull(v.link), link2: strOrNull(v.link2), sentAt: strOrNull(v.sentAt),
    reply: reply
      ? { decision: reply.decision === 'approved' ? 'approved' : 'changes', name: str(reply.name), reason: str(reply.reason), at: strOrNull(reply.at),
          pic: reply.pic === 2 ? 2 : 1 }
      : null,
    override: override ? { by: str(override.by), at: strOrNull(override.at), reason: str(override.reason) } : null,
    ok: picOkFromRow(v.ok),
    edited: strOrNull(v.edited),
  }
}

export interface MktTaskPage {
  today: string
  me: string | null
  /** Who looks: their staff id (null off the roster), whether they manage (Marketing · Manage — ⇄ Reassign, Nudge). */
  viewer: { staff: string | null; manages: boolean }
  team: MktPerson[]
  sub: MktSub | null
  project: TaskProject
  stages: TaskStage[]
  subtasks: TaskSubtask[]
  events: TaskEvent[]
  series: TaskSeries | null
  holidays: MktHoliday[]
  /** Its meeting minutes (②a-3 — the user's answers 52–55): a task's own, a run's its series' — its requirements; none when
   * what needs to be done is written. */
  minutes: MinutesDoc | null
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null)
const FREE: readonly FreeType[] = ['text', 'heading', 'check', 'divider']

export function freeFromRow(v: unknown): FreeBlock[] {
  return rowsOf(v)
    .filter(b => str(b.id) && FREE.includes(b.type as FreeType))
    .map(b => ({ id: str(b.id), type: b.type as FreeType, text: str(b.text), done: b.done === true, by: str(b.by) }))
}

/** mkt_project's answer — null when there is no such project. */
/** One line of a trail as the readers give it (mkt_project, mkt_sub_feed, mkt_project_log). */
export function eventFromRow(e: Record<string, unknown>): TaskEvent {
  return {
    id: Number(e.id) || 0,
    at: str(e.at),
    actor: str(e.actor),
    action: str(e.action),
    stage: typeof e.stage === 'number' ? e.stage : null,
    stageName: strOrNull(e.stageName),
    fromTo: strOrNull(e.fromTo),
    reason: strOrNull(e.reason),
    version: strOrNull(e.version),
    data: isObj(e.data) ? e.data : null,
  }
}

export function taskFromRow(v: unknown): MktTaskPage | null {
  if (!isObj(v) || !isObj(v.project)) return null
  const p = v.project
  const base = projectFromRow(p)
  if (!base.id || !base.trackId) return null
  const qType = TASK_TYPES.find(t => t.key === p.qType)?.key ?? null
  const stages: TaskStage[] = rowsOf(v.stages).map(s => {
    const spec = isObj(s.spec) ? s.spec : {}
    return {
      ...stageFromRow(s),
      mode: s.mode === 'assign' || s.mode === 'prev' ? s.mode : 'person',
      cands: Array.isArray(s.cands) ? s.cands.filter((c): c is string => typeof c === 'string') : [],
      extra: typeof s.extra === 'string' && s.extra ? s.extra : null,
      plan: (Array.isArray(s.appr) ? s.appr : []).filter(isObj).flatMap(planAppr),
      sid: typeof spec.sid === 'string' && spec.sid ? spec.sid : null,
      lateToldAt: strOrNull(s.lateToldAt),
      picText: strOrNull(s.picText) ?? (typeof spec.picText === 'string' && spec.picText ? spec.picText : null),
      picOk: picOkFromRow(s.picOk),
      form: formFromRow(spec.form),
      back: typeof spec.back === 'number' ? spec.back : null,
      work: workFromRow(s.work),
    }
  })
  const series = isObj(v.series)
    ? {
        id: str(v.series.id),
        trackId: str(v.series.trackId),
        title: str(v.series.title),
        status: projectFromRow({ status: v.series.status }).status,
        rule: isObj(v.series.recur) ? ruleFromRow(v.series.recur.rule) : null,
        runs: rowsOf(v.series.runs).map(r => ({
          id: str(r.id),
          run: Number(r.run) || 0,
          trackId: str(r.trackId),
          status: projectFromRow({ status: r.status }).status,
          startsOn: day(r.startsOn),
          dueOn: day(r.dueOn),
          stage: typeof r.stage === 'string' ? (r.stage as MktStageStatus) : null,
        })),
      }
    : null
  return {
    today: day(v.today) ?? '',
    me: strOrNull(v.me),
    team: rowsOf(v.team).filter(x => str(x.id)).map(personFromRow),
    sub: isObj(v.sub) ? subFromRow(v.sub) : null,
    project: {
      ...base, brief: strOrNull(p.brief), qType, createdBy: strOrNull(p.createdBy), notifyDone: (Array.isArray(p.notifyDone) ? p.notifyDone : []).filter((x): x is string => typeof x === 'string'), free: freeFromRow(p.free),
      parentProject: parentFromRow(p.parent), deliv: delivFromRow(p.deliv), locked: p.locked === true, pic2: strOrNull(p.pic2),
      posted: Object.fromEntries(Object.entries(isObj(p.posted) ? p.posted : {}).flatMap(([k, x]) => { const m = postedFromRow(x); return m ? [[k, m]] : [] })),
      source: sourceFromRow(p.source),
      picMinutes: picMinutesFromRow(p.picMinutes),
      picLink: picLinkFromRow(p.picLink),
      overdue: isObj(p.overdue) ? overdueFromRow(p.overdue) : null,
      finish: isObj(p.finish) ? finishFromRow(p.finish, str(isObj(p.wf) ? p.wf.category : '') || 'task') : null,
      extraCols: extraColsFromRow(p.extraCols),
      wf: isObj(p.wf) ? { category: str(p.wf.category), tname: str(p.wf.tname), version: Number(p.wf.version) || 0 } : null,
      sections: rowsOf(p.sections).map(x => ({ id: str(x.id), emoji: str(x.emoji), title: str(x.title), stage: typeof x.stage === 'string' && x.stage ? x.stage : null })),
    },
    viewer: { staff: strOrNull(v.me), manages: v.manages === true },
    stages,
    subtasks: rowsOf(v.subtasks).map(t => ({ ...subtaskFromRow(t), ask: formFromRow([t.ask])[0] ?? null, work: workFromRow(t.work) })),
    events: rowsOf(v.events).map(eventFromRow),
    series,
    holidays: holidaysFromRow(v.holidays),
    minutes: isObj(v.minutes) ? minutesFromRow(v.minutes) : null,
  }
}

// ── What the page draws ─────────────────────────────────────────────────────

export type Tone = 'red' | 'waiting' | 'done' | 'draft'
export type TaskAction = 'accept' | 'submit' | 'complete' | 'approve' | 'changes'

export interface TaskViewer {
  /** Marketing · Edit — works the stages that are theirs. */
  edit: boolean
  approve: boolean
  manage: boolean
  /** Marketing · Create — opens a project from this one (④-4c). */
  create?: boolean
}

/** A project may be opened from it (④-4c — answer 23): anything but a series' pattern — its runs are the work. */
export const opensFrom = (p: { kind: MktProject['kind']; series: string | null }) => !(p.kind === 'recurring' && !p.series)

/** New Project, opened from this one. */
export const newFromHref = (trackId: string) => `/marketing/new?from=${encodeURIComponent(trackId)}`

/** New Project's own for each address — the page stays mounted when only its search changes (the top bar's + New
 * Project from ?from=…), so what it was opened from, for whom and the client form start afresh with a new one. */
export const newProjectKey = (from: string | null | undefined, sub?: string, add?: string, minutes?: string, idea?: string, day?: string | null) =>
  `${from ?? ''}|${sub ?? ''}|${add ?? ''}|${minutes ?? ''}${idea ? `|${idea}` : ''}${day ? `|day ${day}` : ''}`

export interface RailStage {
  idx: number
  name: string
  who: string
  appr: string
  due: string
  mark: string
  state: 'done' | 'current' | 'next'
}

export interface WorkSection {
  idx: number
  name: string
  badge: string
  badgeTone: 'done' | 'plain'
  /** The viewer's own stage, open to them now. */
  editable: boolean
  form: FormField[]
  work: StageWork
  /** Has nothing to fill in: notes and links instead. */
  bare: boolean
}

export interface TaskView {
  isSeries: boolean
  tone: Tone
  status: string
  version: string
  actions: { key: TaskAction; label: string; disabled: boolean }[]
  note: string
  noteRed: boolean
  banner: { tone: Tone; text: string } | null
  meta: { k: string; v: string }[]
  rail: RailStage[]
  requirements: { source: string; text: string }
  work: WorkSection[]
  missing: string[]
  /** The stage now, when it is the viewer's to work. */
  mine: TaskStage | null
  /** Who the task waits on now (for Nudge): its stage's owner, or its approver — never the PIC. */
  waitingOn: string | null
  /** The viewer's stage: its subtasks not approved yet — it is handed on only once every one is (②b-2c). */
  subsOut: number
}

export function nameOf(team: readonly MktPerson[], id: string | null | undefined): string {
  if (!id) return '—'
  const p = team.find(x => x.id === id)
  return p ? p.first || p.full : '—'
}

/** "👤 Rachel → 👤 Daniel" · "🔗 PIC" · "🔗 Both PICs" · "— no approval". */
export function approvalText(team: readonly MktPerson[], s: MktStage): string {
  if (!s.levels.length) return '— no approval'
  return levelsText(s.levels, id => (id === PIC_ID ? (s.appr.some(a => a.kind === 'pic' && a.all) ? '🔗 Both PICs' : '🔗 PIC')
    : id === 'assign' ? '👤 Picked at assignment' : `👤 ${nameOf(team, id)}`))
}

/** Who a PIC level waits for, by the project's own PICs (the user's answer 29): "Kelvin (PIC)"; either of two —
 * "Kelvin or Hana (PIC)"; both — "Kelvin and Hana (PIC)", or, one of them in, the one still to answer. */
export function picApprover(p: { pic: string | null; pic2: string | null }, sub: { pic: string | null } | null, all: boolean, ok: PicOk | null): string {
  const one = (p.pic || sub?.pic || '').trim()
  const two = (p.pic2 || '').trim()
  if (!two) return `${one || 'the PIC'} (PIC)`
  if (!all) return `${one || 'the PIC'} or ${two} (PIC)`
  if (ok?.['1'] && !ok['2']) return `${two} (PIC) · ${ok['1'].name || one} approved`
  if (ok?.['2'] && !ok['1']) return `${one} (PIC) · ${ok['2'].name || two} approved`
  return `${one} and ${two} (PIC)`
}

/** The stage waiting for the PIC now (②a-5): the stage on, in review at a 🔗 level — its name and the version sent. */
export function picWaiting(page: Pick<MktTaskPage, 'project' | 'stages'>): { name: string; ver: number } | null {
  const cur = page.stages[page.project.cur]
  if (!cur || cur.status !== 'review' || page.project.status !== 'active') return null
  return waitsNow(cur).includes(PIC_ID) ? { name: cur.name, ver: cur.ver } : null
}

/** What the WhatsApp to a PIC says (②a-5): the stage ready for their approval — else, the task to follow on the link. */
export function picMessage(who: string, title: string, url: string, waiting: { name: string; ver: number } | null): string {
  const hi = `Hi ${who.trim() || 'there'}`
  return waiting ? `${hi}, ${waiting.name} (version ${waiting.ver}) of ${title} is ready for your approval: ${url}`
    : `${hi}, you can follow ${title} and approve its stages on this link: ${url}`
}

export function taskView(page: MktTaskPage, can: TaskViewer): TaskView {
  const { project: p, stages, team, today, me } = page
  const isSeries = p.kind === 'recurring' && !p.series
  const cur = stages[p.cur] ?? stages[stages.length - 1]
  const done = p.status === 'done'
  const notYet = !!p.startsOn && !!today && p.startsOn > today
  const open = p.status === 'active' && !isSeries && !notYet && !!cur
  const owner = cur ? nameOf(team, cur.owner) : '—'
  const appr = cur ? approverNow(cur) : null
  const approver = appr ? (appr.kind === 'pic' ? picApprover(p, page.sub, appr.all === true, cur?.picOk ?? null) : nameOf(team, appr.staff)) : '—'
  const amOwner = open && !!me && cur.owner === me
  // No Accept (Workflow Builder 2a): a stage is its doer's to work as soon as it opens — an old `todo` too.
  const working = amOwner && (cur.status === 'todo' || cur.status === 'accepted' || cur.status === 'changes')
  const amApprover = open && !!me && waitsNow(cur).includes(me)
  const missing = working ? missingWork(cur.form, cur.work, cur.sid) : []
  const subsOut = working ? page.subtasks.filter(t => t.stage === cur.idx && t.status !== 'approved').length : 0
  // Waiting for the PIC to approve its minutes (②a-4): nobody's turn yet — the work starts with the approval.
  const pm = p.picMinutes
  const waits = picWaits(pm) ? pm : null
  const pmState = waits && page.minutes ? minutesState(page.minutes, id => nameOf(team, id), waits) : null

  const actions: TaskView['actions'] = []
  let note = ''
  let noteRed = false
  if (working && can.edit) {
    const held = missing.length > 0 || subsOut > 0
    actions.push(cur.levels.length ? { key: 'submit', label: 'Submit for approval', disabled: held } : { key: 'complete', label: 'Complete stage', disabled: held })
    note = missing.length ? `Fill in ${missing.join(', ')}` : subsOut ? subsOutText(subsOut) : 'Ready'
    noteRed = held
  }
  if (amApprover && can.approve) {
    actions.push({ key: 'changes', label: 'Request changes', disabled: false }, { key: 'approve', label: 'Approve', disabled: false })
  }
  if (!actions.length) {
    note = waits ? `Starts once ${picWho(waits, !!page.minutes?.template.rules.picAll)} approves the minutes`
      : isSeries ? '' : done ? 'All stages done' : p.status === 'planning' ? 'Not planned yet — its people and start day come with the Assignment Plan'
      : notYet ? `Opens ${longDay(p.startsOn as string)}` : !open ? '' : cur.status === 'review' ? `Waiting for ${approver}` : `Now with ${owner}`
  }

  let tone: Tone = 'waiting'
  let status = cur ? `Stage ${cur.idx + 1} · ${cur.name}` : '—'
  if (waits) {
    // The minutes' way to the PIC, in the requirements' words.
    tone = waits.status === 'changes' ? 'red' : waits.status === 'minutes' ? 'draft' : 'waiting'
    status = pmState?.label ?? (waits.status === 'minutes' ? 'Not sent to the PIC yet' : `Waiting for ${picWho(waits)}`)
  } else if (isSeries) {
    tone = p.status === 'active' ? 'waiting' : p.status === 'paused' ? 'draft' : 'done'
    status = p.status === 'active' ? 'Active' : p.status === 'paused' ? 'Paused' : 'Ended'
  } else if (done) {
    tone = 'done'
    status = 'Done'
  } else if (p.status === 'cancelled') {
    tone = 'draft'
    status = 'Cancelled'
  } else if (p.status === 'paused') {
    tone = 'draft'
    status = 'Paused'
  } else if (p.status === 'planning') {
    tone = 'draft'
    status = 'Not planned yet'
  } else if (notYet) {
    tone = 'draft'
    status = `Opens ${longDay(p.startsOn as string)}`
  } else if (cur) {
    if (cur.status === 'todo' || cur.status === 'accepted') status = `In progress · ${owner}`
    if (cur.status === 'review') status = `Waiting for ${approver}`
    if (cur.status === 'changes') {
      tone = 'red'
      status = 'Changes requested'
    }
    if (tone !== 'red' && cur.dueOn && today && cur.dueOn < today) tone = 'red'
  }

  let banner: TaskView['banner'] = null
  if (waits?.status === 'changes' && waits.reply?.decision === 'changes') {
    // The PIC sent the minutes back (②a-4), as a product project's banner says it.
    banner = { tone: 'red', text: `Changes requested by ${waits.reply.name || waits.pic || 'the PIC'} (PIC): "${waits.reply.reason}"` }
  } else if (waits?.status === 'waiting_pic' && waits.edited) {
    banner = { tone: 'waiting', text: `Edited after approval — needs PIC re-approval · ${waits.edited} changed` }
  } else if (open && cur.status === 'changes' && cur.changes) {
    banner = { tone: 'red', text: `Changes requested by ${cur.changes.by}${cur.changes.from ? ` on ${cur.changes.from}` : ''}: "${cur.changes.reason}"` }
  } else if (working && cur.status !== 'changes' && !cur.work.notes && !Object.keys(cur.work.vals).length) {
    banner = { tone: 'waiting', text: `You're up: ${cur.name}${cur.dueOn ? ` · due ${longDay(cur.dueOn)}` : ''}` }
  } else if (amApprover) {
    banner = { tone: 'waiting', text: `${owner} submitted ${cur.name} v${cur.ver} for your approval` }
  } else if (done && !isSeries) {
    banner = { tone: 'done', text: `All ${stages.length} stages done` }
  }

  const typeLabel = TASK_TYPES.find(t => t.key === p.qType)?.label
  const kindText = p.kind === 'quick' ? `⚡ Quick task${typeLabel ? ` · ${typeLabel}` : ''}`
    : p.kind === 'recurring' ? (isSeries ? `🔁 Recurring task${typeLabel ? ` · ${typeLabel}` : ''}` : `🔁 Run ${p.run ?? ''}${typeLabel ? ` · ${typeLabel}` : ''}`)
    : p.kind === 'deliverable' ? `📦 Deliverable${p.deliv && p.deliv.of > 1 ? ` · ${p.deliv.n} of ${p.deliv.of}` : ''}`
    : '📦 Project'
  const meta = [
    { k: 'Subsidiary', v: page.sub?.name ?? '—' },
    { k: 'Owner', v: p.owner ? nameOf(team, p.owner) : p.createdBy ?? '—' },
    { k: 'Now with', v: waits ? (waits.status === 'waiting_pic' ? picWho(waits, !!page.minutes?.template.rules.picAll) : p.owner ? nameOf(team, p.owner) : '—')
      : !open ? '—' : cur.status === 'review' ? approver : owner },
    { k: 'Type', v: kindText },
    { k: 'Deadline', v: p.dueOn ? `Due ${longDay(p.dueOn)}` : '—' },
  ]

  const rail: RailStage[] = stages.map(s => {
    const isDone = !isSeries && (done || s.status === 'done')
    // Waiting for the PIC (②a-4): no stage is on yet.
    const isCur = !isSeries && !waits && !done && s.idx === cur?.idx
    const who = s.owner ? nameOf(team, s.owner) : s.mode === 'prev' ? '🔓 picked by the stage before' : 'Picked at assignment'
    return {
      idx: s.idx,
      name: s.name,
      who,
      appr: approvalText(team, s),
      due: s.dueOn ? shortDay(s.dueOn) : `${s.sla}d`,
      mark: isDone ? '✓' : isCur ? (who.charAt(0) || '?') : String(s.idx + 1),
      state: isDone ? 'done' : isCur ? 'current' : 'next',
    }
  })

  const work: WorkSection[] = isSeries || waits
    ? []
    : stages
        .filter(s => done || s.idx <= (cur?.idx ?? 0) || s.status === 'done')
        .map(s => {
          const fin = done || s.status === 'done'
          const isCur = !done && s.idx === cur?.idx
          return {
            idx: s.idx,
            name: s.name,
            badge: fin ? '✓ Done' : isCur && s.status === 'review' ? 'In review' : `${nameOf(team, s.owner)}${s.dueOn ? ` · due ${shortDay(s.dueOn)}` : ''}`,
            badgeTone: fin ? 'done' : 'plain',
            editable: isCur && working && can.edit,
            form: s.form,
            work: s.work,
            bare: s.form.length === 0,
          } satisfies WorkSection
        })
        .reverse()

  const from = p.owner ? nameOf(team, p.owner) : p.createdBy ?? '—'
  return {
    isSeries,
    tone,
    status,
    version: cur && cur.ver ? `${cur.name} · v${cur.ver}` : 'No version yet',
    actions,
    note,
    noteRed,
    banner,
    meta,
    rail,
    // Written with meeting minutes (②a-3): the minutes are its requirements — the handoff's FROM MEETING MINUTES · KICKOFF · RACHEL.
    requirements: page.minutes
      ? { source: `FROM MEETING MINUTES · ${page.minutes.template.name.toUpperCase()} · ${from.toUpperCase()}`, text: '' }
      : { source: `FROM ${from.toUpperCase()}`, text: p.brief || 'No extra details.' },
    work,
    missing,
    mine: working ? cur : null,
    waitingOn: open && cur.status !== 'review' ? cur.owner : open && appr?.kind === 'person' ? appr.staff : null,
    subsOut,
  }
}

/** "2 subtasks not approved yet" — why a stage is not handed on. */
export const subsOutText = (n: number) => `${n} subtask${n === 1 ? '' : 's'} not approved yet`

// ── Subtasks (②b-2c): ✂️ Split into subtasks, a delivery, Review delivery ──────────────────

/** One subtask of the stage now, as its list draws it (`Task Page.dc.html` › Subtasks · <stage>). */
export interface SubtaskRow {
  id: string
  title: string
  who: string
  /** "Due 24 Oct". */
  due: string
  label: string
  tone: Tone
  /** Returned three times or more: the row framed in red. */
  red: boolean
  status: MktSubtaskStatus
  returns: number
  delivery: MktDelivery | null
  /** Why it was last returned, while it is being revised. */
  returned: string | null
  /** The stage's owner: a delivery to review now. */
  canReview: boolean
  /** The stage's owner: not approved yet, so it may be taken back. */
  canRemove: boolean
  /** The viewer's own, to deliver now. */
  mine: boolean
}

export interface SubtaskView {
  stage: string
  /** The stage's own deadline — a subtask's is on or before it. */
  stageDue: string | null
  rows: SubtaskRow[]
  /** The stage's owner, working it, on a stage that splits. */
  canSplit: boolean
  /** A delivery returned three times (the handoff's red line): whose, and who has been told. */
  alert: { text: string; tail: string } | null
}

export function subtaskView(page: MktTaskPage, can: TaskViewer): SubtaskView | null {
  const { project: p, team, today, me } = page
  const cur = page.stages[p.cur]
  if (!cur || (p.kind === 'recurring' && !p.series)) return null
  const open = p.status === 'active' && !(p.startsOn && today && p.startsOn > today)
  const working = open && (cur.status === 'accepted' || cur.status === 'changes')
  const owner = !!me && cur.owner === me && can.edit
  const lastReturn = (id: string) => [...page.events].reverse().find(e => e.action === 'delivery returned' && e.data?.subtask === id)?.reason ?? null
  const rows: SubtaskRow[] = page.subtasks
    .filter(t => t.stage === cur.idx)
    .map(t => {
      const who = nameOf(team, t.assignee)
      const late = t.status !== 'approved' && t.status !== 'ready' && !!t.dueOn && !!today && t.dueOn < today
      const red = t.status !== 'approved' && t.returns >= 3
      const days = late ? daysBetween(t.dueOn as string, today) : 0
      const label = t.status === 'approved' ? 'Approved'
        : red ? `Returned ${t.returns} times`
        : t.status === 'revising' ? `Returned ${t.returns}× · ${who} is revising`
        : t.status === 'ready' ? (me && t.assignee === me ? `Delivered v${t.delivery?.v ?? 1} · waiting for ${nameOf(team, cur.owner)}` : 'Ready')
        : late ? `Overdue ${days} day${days === 1 ? '' : 's'}` : 'In progress'
      return {
        id: t.id, title: t.title, who, due: t.dueOn ? `Due ${shortDay(t.dueOn)}` : '', label,
        tone: t.status === 'approved' ? 'done' : red || late ? 'red' : 'waiting', red, status: t.status, returns: t.returns,
        delivery: t.delivery, returned: t.status === 'revising' ? lastReturn(t.id) : null,
        canReview: owner && working && t.status === 'ready',
        canRemove: owner && working && t.status !== 'approved',
        mine: working && can.edit && !!me && t.assignee === me && (t.status === 'working' || t.status === 'revising'),
      } satisfies SubtaskRow
    })
  const canSplit = owner && working && cur.split
  if (!rows.length && !canSplit) return null
  const worst = rows.find(r => r.red)
  let alert: SubtaskView['alert'] = null
  if (worst) {
    const told = team.filter(x => x.user && isManagerTitle(x.title) && x.id !== cur.owner).map(x => x.first || x.full)
    const ownerName = nameOf(team, cur.owner)
    alert = {
      text: `${worst.who}'s delivery has been returned ${worst.returns} times.`,
      tail: can.manage ? `Check in with ${worst.who} and ${ownerName} before it slips further.`
        : told.length ? `${told.join(' and ')} ${told.length === 1 ? 'has' : 'have'} been notified.` : '',
    }
  }
  return { stage: cur.name, stageDue: cur.dueOn, rows, canSplit, alert }
}

/** "84 MB" · "1.1 MB" · "38 KB" — a delivered file's size. */
export function sizeText(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1).replace(/\.0$/, '')} GB`
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1).replace(/\.0$/, '')} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

// ── The trail, in the store's words ─────────────────────────────────────────

/** "23 Oct 09:14", on the office's clock. */
export const trailTime = (at: string) => (at ? officeTime(at).format('D MMM HH:mm') : '')

export function picOkFromRow(v: unknown): PicOk | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const r = v as Record<string, unknown>
  const out: PicOk = {}
  for (const k of ['1', '2'] as const) {
    const x = r[k]
    if (x && typeof x === 'object' && !Array.isArray(x)) {
      const o = x as Record<string, unknown>
      out[k] = { name: typeof o.name === 'string' ? o.name : '', at: typeof o.at === 'string' ? o.at : null }
    }
  }
  return Object.keys(out).length ? out : null
}

function parentFromRow(v: unknown): TaskProject['parentProject'] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const r = v as Record<string, unknown>
  const status = typeof r.status === 'string' ? (r.status as MktProjectStatus) : 'active'
  return typeof r.id === 'string' && r.id ? { id: r.id, trackId: String(r.trackId ?? ''), title: String(r.title ?? ''), status } : null
}

/** How a replaced person stood in the place (④-5) — doing a stage says nothing more. */
const REPLACED_AS: Record<string, string> = { cand: ' as a 🔓 candidate', appr: ' as approver', subtask: ' on a subtask', project: ' as the owner', series: ' in the plan' }

/** "SOC-0003 "Raya reel"" — a content on its task's trail. */
const contentName = (e: TaskEvent) => `${typeof e.data?.code === 'string' ? e.data.code : 'a content'}${typeof e.data?.title === 'string' ? ` "${e.data.title}"` : ''}`
/** A subtask's line names the subtask (its trail data keeps the title it had). */
const subTitle = (e: TaskEvent) => (typeof e.data?.title === 'string' ? e.data.title : 'a subtask')

/** " · starts Mon 2 Nov" — a plan's start day, as the trail says it. */
const planStart = (e: TaskEvent) => (typeof e.data?.start === 'string' ? ` · starts ${longDay(e.data.start)}` : '')

export function delivFromRow(v: unknown): TaskDeliv | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const r = v as Record<string, unknown>
  const n = Number(r.n), of = Number(r.of)
  const run = Number(r.run)
  return { group: String(r.group ?? ''), item: String(r.item ?? ''), n: Number.isFinite(n) ? n : 1, of: Number.isFinite(of) ? of : 1,
    ...(Number.isInteger(run) && run >= 1 ? { run } : {}) }
}

/** 1 → '1st', 2 → '2nd', 11 → '11th', 22 → '22nd' (a run day). */
export function ordinal(n: number): string {
  const tens = n % 100, ones = n % 10
  return `${n}${tens >= 11 && tens <= 13 ? 'th' : ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th'}`
}

/** A recurring product's month made (②b-2f) — its words wherever its trail is read. */
export function runMadeText(data: Record<string, unknown> | null | undefined): string {
  const made = Number(data?.made) || 0, toPlan = Number(data?.toPlan) || 0
  return `${billMonthWords(data?.month)}'s work made · ${made} deliverable${made === 1 ? '' : 's'}${toPlan ? ` · ${toPlan} to plan` : ''}`
}

/** Resumed (②b-2g): the months whose run day came while it was paused — "1 month left out", or null for none. */
export function leftOutWords(data: Record<string, unknown> | null | undefined): string | null {
  const left = Number(data?.left) || 0
  return left > 0 ? `${left} month${left === 1 ? '' : 's'} left out` : null
}

/** "Josiah resumed the monthly runs · from Nov 2026 · 1 month left out". */
export function runsResumedText(actor: string, data: Record<string, unknown> | null | undefined): string {
  const left = leftOutWords(data)
  return `${actor} resumed the monthly runs · from ${billMonthWords(data?.from)}${left ? ` · ${left}` : ''}`
}

/** Written with meeting minutes (②a-3): a 'created' record's " · Kickoff minutes", '' for none — " · Kickoff minutes for
 * Kelvin Tan (PIC) to approve" when the PIC approves them (②a-4). */
export function minutesWords(data: Record<string, unknown> | null | undefined): string {
  if (typeof data?.minutes !== 'string' || !data.minutes) return ''
  return ` · ${data.minutes} minutes${typeof data.pic === 'string' && data.pic ? ` for ${data.pic} (PIC) to approve` : ''}`
}

/** The stages the PIC approves on the link (②a-5): a 'created' record's " · 2 stages for Kelvin Tan (PIC) to approve", ''
 * for none. */
export function picStagesWords(data: Record<string, unknown> | null | undefined): string {
  const p = data?.picStages
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ''
  const { n, pic } = p as { n?: unknown; pic?: unknown }
  const count = typeof n === 'number' && n > 0 ? n : 0
  if (!count) return ''
  return ` · ${count} stage${count === 1 ? '' : 's'} for ${typeof pic === 'string' && pic ? pic : 'the PIC'} (PIC) to approve`
}

/** Opened from another (④-4c — answer 23): a 'created' record's " · from TSK-CAR-2610-004", '' for none. */
export function fromWords(data: Record<string, unknown> | null | undefined): string {
  return typeof data?.from === 'string' && data.from ? ` · from ${data.from}` : ''
}

/** "Mei opened TSK-CAR-2610-007 "Resize for Instagram" from this project" — on the trail of the one it was opened from. */
export function openedProjectText(actor: string, data: Record<string, unknown> | null | undefined): string {
  const track = typeof data?.track === 'string' && data.track ? data.track : 'a project'
  const title = typeof data?.title === 'string' && data.title ? ` "${data.title}"` : ''
  return `${actor || 'Somebody'} opened ${track}${title} from this project`
}

/** A trail line's month ('2026-10') in words ('Oct 2026'). */
function billMonthWords(v: unknown): string {
  if (typeof v !== 'string' || !/^[0-9]{4}-[0-9]{2}$/.test(v)) return 'a month'
  return monthLabel(`${v}-01`)
}

export function eventText(e: TaskEvent, page: Pick<MktTaskPage, 'project' | 'stages'>): string {
  const n = e.stage != null ? e.stage + 1 : null
  const stage = e.stageName ?? (e.stage != null ? page.stages[e.stage]?.name ?? '' : '')
  const v = e.version ? ` ${e.version}` : ''
  switch (e.action) {
    case 'created': {
      const kind = e.data?.kind
      const rule = ruleFromRow(e.data?.rule)
      if (kind === 'recurring') return `${e.actor} created recurring task "${page.project.title}"${rule ? ` · ${ruleText(rule)} · ${periodText(rule)}` : ''}${minutesWords(e.data)}${picStagesWords(e.data)}${fromWords(e.data)}`
      const count = Number(e.data?.stages) || page.stages.length
      return `${e.actor} created quick task "${page.project.title}" · ${count} stage${count === 1 ? '' : 's'}${minutesWords(e.data)}${picStagesWords(e.data)}${fromWords(e.data)}`
    }
    // A project opened from this one (④-4c — answer 23).
    case 'opened project': return openedProjectText(e.actor, e.data)
    // Its meeting minutes (②a-3): each attendee's signature, complete with the last one (or at once).
    case 'signed': return `${e.actor} signed the ${e.reason || 'meeting'} minutes`
    case 'minutes completed': return `The ${e.reason || 'meeting'} minutes are complete`
    case 'opened': return `Stage ${n} · ${stage} opened for ${e.fromTo ?? '—'}`
    case 'accepted': return `${e.actor} accepted Stage ${n} · ${stage}`
    // Accept, then Start (2026-12-26).
    case 'started': return `${e.actor} started Stage ${n} · ${stage}`
    case 'picked': return `${e.actor} picked ${e.fromTo ?? '—'} for ${stage}`
    case 'submitted': return `${e.actor} submitted ${stage}${v} → ${e.fromTo ?? '—'}`
    case 'completed': return `${e.actor} completed ${stage}`
    case 'approved': return `${e.actor} approved ${stage}${v}${e.fromTo ? ` → ${e.fromTo}` : ''}`
    case 'changes': {
      const to = typeof e.data?.to === 'string' ? ` · back to ${e.data.to}` : ''
      return `${e.actor} requested changes on ${stage}${v}: "${e.reason ?? ''}"${to}`
    }
    case 'nudged': return `${e.actor} nudged ${e.fromTo ?? '—'} · ${stage}`
    case 'closed': return 'All stages done · task closed'
    case 'paused': return `${e.actor} paused the series`
    case 'resumed': return `${e.actor} resumed the series`
    case 'ended': return e.data?.after === 'last run' ? 'The last run is done · the series ended' : `${e.actor} ended the series`
    case 'attached': return `${e.actor} attached "${e.reason ?? ''}" from the Library`
    case 'option added': return `${e.actor} added an option · ${e.fromTo ?? stage}`
    case 'detached': return `${e.actor} took "${e.reason ?? ''}" off the task`
    // A deliverable's Assignment Plan (②b-2a).
    case 'planned': return `${e.actor} saved the plan${planStart(e)}`
    case 'replanned': return `${e.actor} changed the plan${planStart(e)}`
    case 'plan changed': return `${e.actor} changed the plan`
    case 'reassigned': return `${e.actor} moved ${stage}: ${e.fromTo ?? '—'}${e.reason ? ` · "${e.reason}"` : ''}`
    // A stage's due day dragged on the Calendar (2026-12-24), and that taken back.
    case 'moved': return `${e.actor} moved ${stage}: due ${e.fromTo ?? '—'}`
    case 'moved back': return `${e.actor} put ${stage} back: due ${e.fromTo ?? '—'}`
    // Replace Person (④-5): one person for another, in a place of theirs.
    case 'replaced': {
      const role = typeof e.data?.role === 'string' ? REPLACED_AS[e.data.role] ?? '' : ''
      const sub = e.data?.role === 'subtask' && typeof e.data.subtask === 'string' ? ` "${e.data.subtask}"` : ''
      return `${e.actor} replaced ${e.fromTo ?? '—'}${role}${sub}${stage ? ` · ${stage}` : ''}${e.reason ? ` · "${e.reason}"` : ''}`
    }
    // Subtasks (②b-2c), in the handoff's words ("Ali created subtask "Thumbnail" → Siti").
    case 'subtask': {
      const due = typeof e.data?.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.data.due) ? ` · due ${shortDay(e.data.due)}` : ''
      return `${e.actor} created subtask "${subTitle(e)}" → ${e.fromTo ?? '—'}${due}`
    }
    case 'subtask accepted': return `${e.actor} accepted "${subTitle(e)}"`
    case 'subtask reassigned': return `${e.actor} moved "${subTitle(e)}": ${e.fromTo ?? '—'}`
    case 'subtask moved': return `${e.actor} moved "${subTitle(e)}": due ${e.fromTo ?? '—'}`
    case 'delivered': {
      const n = Array.isArray(e.data?.files) ? e.data.files.length : 0
      return `${e.actor} delivered "${subTitle(e)}"${v} → ${e.fromTo ?? '—'}${n ? ` · ${n} file${n === 1 ? '' : 's'}` : ''}`
    }
    case 'delivery returned': return `${e.actor} returned "${subTitle(e)}"${v} to ${e.fromTo ?? '—'}: "${e.reason ?? ''}"`
    case 'delivery approved': return `${e.actor} approved "${subTitle(e)}"${v}`
    case 'subtask removed': return `${e.actor} took back subtask "${subTitle(e)}" from ${e.fromTo ?? '—'}`
    // The PIC on their link (②b-2d) — a task's minutes too (②a-4: no stage, the minutes' name), as a product project's.
    case 'pic approved':
      if (e.stage == null) {
        return `${e.actor} approved the ${e.reason || 'meeting'} minutes on the link${typeof e.data?.waiting === 'string' && e.data.waiting ? ` · waiting for ${e.data.waiting}` : ''}`
      }
      return `${e.actor} approved ${stage}${v} on the link${e.fromTo ? ` → ${e.fromTo}` : ''}`
    case 'pic changes': {
      if (e.stage == null) return `${e.actor} asked for changes to the minutes on the link: "${e.reason ?? ''}"`
      const to = typeof e.data?.to === 'string' ? ` · back to ${e.data.to}` : ''
      return `${e.actor} requested changes on ${stage}${v} on the link: "${e.reason ?? ''}"${to}`
    }
    // A task's minutes on their way to the PIC (②a-4).
    case 'link sent': return `${e.actor} sent the minutes to ${e.reason || 'the PIC'} · tracking link`
    case 'resent': return `${e.actor} resent the minutes to ${e.reason || 'the PIC'}`
    case 'edited after approval': return `${e.actor} changed ${e.reason || 'the minutes'} after approval · back to the PIC`
    case 'started before approval': return `${e.actor} started before PIC approval: "${e.reason ?? ''}"`
    case 'work started': {
      if (typeof e.data?.deliverables === 'number') return `${e.actor} started the work · ${e.data.deliverables} deliverable${e.data.deliverables === 1 ? '' : 's'}`
      const runs = Number(e.data?.runs)
      return Number.isFinite(runs) && e.data?.runs !== undefined
        ? `The work started · ${runs} run${runs === 1 ? '' : 's'} made from today`
        : 'The work started · its stages dated from today'
    }
    // Billing (②b-2b): never its figure — amounts are the manager's, the trail everybody's.
    case 'amount set': return `${e.actor} set the amount`
    case 'billing confirmed': return `${e.actor} confirmed the billing for ${billMonthWords(e.data?.month)}`
    case 'billing withdrawn': return `${e.actor} withdrew the billing for ${billMonthWords(e.data?.month)}`
    case 'stopped': return `${e.actor} stopped the project · billed to ${billMonthWords(e.data?.until)}`
    // A recurring product's months (②b-2f): made each month on its run day, a deliverable's plan carried from the month before.
    case 'run made': return runMadeText(e.data)
    case 'run day': return `${e.actor} moved the monthly run to the ${ordinal(Number(e.data?.to) || 1)}`
    // Paused and resumed (②b-2g): no month's work while paused; resumed from this month.
    case 'runs paused': return `${e.actor} paused the monthly runs`
    case 'runs resumed': return runsResumedText(e.actor, e.data)
    case 'carried': {
      const from = typeof e.data?.from === 'string' ? e.data.from.slice(e.data.from.lastIndexOf('-') + 1) : 'last month'
      const start = typeof e.data?.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.data.start) ? ` · starts ${shortDay(e.data.start)}` : ''
      return `Plan carried from ${from}${start}`
    }
    // A post marked posted, or the mark taken back (④-2c — answer 15).
    case 'posted': return `${e.actor} marked ${typeof e.data?.field === 'string' ? e.data.field : 'the post'} posted`
    case 'unposted': return `${e.actor} took back ${typeof e.data?.field === 'string' ? e.data.field : 'the post'}’s posted mark`
    // A content made for the task (2026-12-24): linked, each step it takes, taken off.
    case 'content linked': return `${e.actor} linked ${contentName(e)}`
    case 'content unlinked': return `${e.actor} took ${contentName(e)} off the task`
    case 'content moved': return `${e.actor} moved ${contentName(e)}: ${e.fromTo ?? '—'}`
    // A record of the formal log corrected (④-3b — answer 19): the correction is a record of its own.
    case 'correction': return `${e.actor} added a correction to the log: “${e.reason ?? ''}”`
    // Its Ads report (2026-10-25 — the user's answer 57).
    default: return adsEventText(e.actor, e.action, e.data) ?? `${e.actor} · ${e.action}`
  }
}

/** The trail newest first — the free space's writes are on it in the database, not on the page. */
export function trailLines(page: MktTaskPage): { id: number; t: string; text: string }[] {
  return page.events
    .filter(e => e.action !== 'free')
    .map(e => ({ id: e.id, t: trailTime(e.at), text: eventText(e, page) }))
    .reverse()
}

/** The series panel: its rule, its period, its runs. */
export function seriesView(page: MktTaskPage): { trackId: string; rule: string; period: string; status: string; tone: Tone; runs: { id: string; label: string; day: string; status: string; tone: Tone; current: boolean }[] } | null {
  const s = page.series
  if (!s) return null
  const status = s.status === 'active' ? 'Active' : s.status === 'paused' ? 'Paused' : 'Ended'
  return {
    trackId: s.trackId,
    rule: s.rule ? ruleText(s.rule) : '—',
    period: s.rule ? periodText(s.rule) : '',
    status,
    tone: s.status === 'active' ? 'waiting' : s.status === 'paused' ? 'draft' : 'done',
    runs: s.runs.map(r => {
      const future = !!r.startsOn && !!page.today && r.startsOn > page.today
      const [label, tone]: [string, Tone] = r.status === 'done' ? ['Done', 'done']
        : r.status === 'cancelled' ? ['Skipped', 'draft']
        : r.status === 'paused' ? ['Paused', 'draft']
        : future ? ['Scheduled', 'draft']
        : r.stage === 'changes' ? ['Changes requested', 'red']
        : r.stage === 'review' ? ['In review', 'waiting']
        : r.stage === 'todo' ? ['To accept', 'waiting']
        : ['In progress', 'waiting']
      return { id: r.id, label: `Run ${r.run}`, day: r.startsOn ? longDay(r.startsOn) : '—', status: label, tone, current: r.id === page.project.id }
    }),
  }
}
