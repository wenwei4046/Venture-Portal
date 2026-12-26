// The task page's top as each viewer sees it (Workflow Builder 2a handoff, `docs/design_handoff_workflow_builder/` ›
// Task Flow.dc.html — 2026-11-13): the header's four facts, the role banner, the compact workflow strip, the focused
// stage's panel, the sections and fields that stage fills in, Next up, and the PIC's simpler page. One model
// (`FlowTask`) is drawn for a running task (`task-flow-page.ts`, from mkt_project) and for the Builder's ▶ Preview
// (`task-flow-sample.ts`, from the draft) — the rules are flow.ts's. Pure.

import { officeTime } from '@/lib/office-time'
import { bodyOf, numberAt, type NoteBlock } from './blocks'
import { shortDay } from './board'
import { personHue } from './shell'
import {
  ASSIGN_ID, actorsNow, addWorkDays, bannerOf, defaultFocus, isWorkDay, lateDays, levelWaits, NEXT_ID, overdueFires, PIC_ID, turnOf,
  type ApprLevel, type FinishCfg, type FlowAt, type FlowStage, type OverdueCfg,
} from './flow'

export interface FlowPerson {
  id: string
  name: string
  role: string
  /** Tasks they have open right now. */
  load: number
}

export interface FlowStageIn {
  name: string
  sla: number
  /** Who does it — null while a 🔓 handoff waits for the stage before to pick. */
  doer: string | null
  /** A 🔓 handoff's shortlist. */
  cands: string[]
  levels: ApprLevel[]
  back: number | null
  /** What the PIC reads on the link while the task is here. */
  picText: string
  /** When it opened (an instant) — its clock restarts when changes send it back. */
  enteredAt: string | null
  /** When its work was last handed in (an instant). */
  submittedAt?: string | null
  dueOn: string | null
  /** When it was done (an instant). */
  doneAt: string | null
}

export interface FlowCol {
  id: string
  name: string
  type: string
  /** The stage that fills the column (an index), null = any. */
  stage: number | null
  req: boolean
  pic: boolean
  /** Added on this task by its doer (× takes it off). */
  added: boolean
}

export interface FlowField {
  id: string
  /** Its id in the canvas (a synced table names the other by it). */
  key?: string
  label: string
  type: string
  stage: number | null
  req: boolean
  pic: boolean
  cols: FlowCol[]
  /** A note that is a block of the page (blocks.ts). */
  block?: NoteBlock
}

/** A section's note, as CanvasBlock draws it: a plain note is text; a synced table the other stage's rows as they stand
 * now (null: that table is not on this task). */
export function noteView(task: Pick<FlowTask, 'sections' | 'rows'>, sec: Pick<FlowSection, 'fields'>, f: FlowField): (NoteBlock & { n: number }) | null {
  const b = f.block ?? { kind: 'text' as const, text: f.label, body: '' }
  const n = numberAt(sec.fields.map(x => ({ block: x.block?.kind })), sec.fields.indexOf(f))
  if (b.kind !== 'sync') return { ...b, n }
  const from = task.sections.flatMap(x => x.fields).find(x => x.type === 'Table' && (x.key ?? x.id) === b.body)
  if (!from) return null
  const cells = (task.rows[from.id] ?? []).map(r => from.cols.map(c => { const v = r.cells[c.id]; return v === true ? '✓' : typeof v === 'string' ? v : '' }))
  return { kind: 'table', text: from.label, body: bodyOf([from.cols.map(c => c.name), ...cells]), n }
}

export interface FlowSection {
  id: string
  emoji: string
  title: string
  stage: number | null
  req: boolean
  pic: boolean
  fields: FlowField[]
}

export type FlowValue = string | boolean | string[]
export interface FlowRow {
  id: string
  cells: Record<string, string | boolean>
  /** Added on this task (× takes it off); a preset row stays. */
  added: boolean
}

export interface FlowLog {
  icon: string
  text: string
  at: string
}

export interface FlowTask {
  title: string
  trackId: string
  /** "{category} · {template} v{n}". */
  tplChip: string
  category: string
  /** The day the work started. */
  startOn: string | null
  promise: number | null
  /** The promised day when it is known as a day (a running task's own); else start + promise. */
  deadline?: string | null
  stages: FlowStageIn[]
  at: FlowAt
  sections: FlowSection[]
  values: Record<string, FlowValue>
  rows: Record<string, FlowRow[]>
  overdue: OverdueCfg
  finish: FinishCfg
  people: FlowPerson[]
  /** The PIC's name (for 'pic' on a level). */
  pic: string
  /** When the task was done (an instant). */
  doneAt: string | null
  log: FlowLog[]
}

export type Tone4 = 'ok' | 'wait' | 'red' | 'done'
const DAY = 864e5
const HOUR = 36e5

/** "2d 4h" · "3h" — how long, as the prototype's `dur`. */
export function dur(ms: number): string {
  const d = Math.floor(Math.max(0, ms) / DAY)
  const h = Math.floor((Math.max(0, ms) % DAY) / HOUR)
  return d ? `${d}d ${h}h` : `${Math.max(1, h)}h`
}

const dayOf = (at: string) => officeTime(at).format('YYYY-MM-DD')
const dayText = (day: string | null) => (day ? shortDay(day) : '—')

/** A person's name — 'pic' is the PIC on the link. */
export function personName(task: Pick<FlowTask, 'people' | 'pic'>, id: string | null | undefined): string {
  if (!id) return '—'
  if (id === PIC_ID) return `${task.pic || 'PIC'} (PIC)`
  if (id === NEXT_ID) return 'Next stage’s person'
  return task.people.find(p => p.id === id)?.name ?? '—'
}
export const initialOf = (task: Pick<FlowTask, 'people' | 'pic'>, id: string | null | undefined) =>
  !id ? '?' : id === PIC_ID ? '🔗' : (personName(task, id).charAt(0) || '?')

/** A steady hue for a person's avatar. */
export const hueOf = personHue

/** A level's people as the page names them: 'next' as the next stage's person once known (else its words). */
const shownIds = (task: Pick<FlowTask, 'stages'>, i: number, l: ApprLevel) =>
  [...new Set(l.ids.map(id => (id === NEXT_ID ? (l.nextWho ?? task.stages[i + 1]?.doer ?? NEXT_ID) : id)))]

/** The stages as the rules (flow.ts) take them. */
export const flowStages = (task: Pick<FlowTask, 'stages' | 'at'>): FlowStage[] =>
  task.stages.map((s, i) => ({ doer: s.doer, levels: s.levels, dueOn: s.dueOn, done: task.at.done || i < task.at.cur }))

const isDone = (task: Pick<FlowTask, 'at'>, i: number) => task.at.done || i < task.at.cur
const isCur = (task: Pick<FlowTask, 'at'>, i: number) => !task.at.done && i === task.at.cur

/** How late a stage is: a done one by its finish, the one now by now; later ones never. */
export function stageLate(task: Pick<FlowTask, 'stages' | 'at'>, i: number, now: Date): number {
  const s = task.stages[i]
  if (!s) return 0
  if (isDone(task, i)) return s.doneAt ? lateDays(s.dueOn, new Date(s.doneAt)) : 0
  if (isCur(task, i)) return lateDays(s.dueOn, now)
  return 0
}

/** When each stage is (or is expected to be) due: as planned up to the stage now, then each its SLA after the one
 * before — never from a day already gone. */
export function projected(task: Pick<FlowTask, 'stages' | 'at'>, now: Date): (string | null)[] {
  const today = officeTime(now).format('YYYY-MM-DD')
  const out = task.stages.map(s => s.dueOn)
  let prev = task.stages[task.at.cur]?.dueOn ?? today
  for (let i = task.at.cur + 1; i < task.stages.length; i += 1) {
    let base = prev < today ? today : prev
    while (!isWorkDay(base)) base = addWorkDays(base, 1)
    prev = addWorkDays(base, Math.max(1, task.stages[i].sla))
    out[i] = task.at.done ? task.stages[i].dueOn : prev
  }
  return out
}

/** The promised day: the start plus the promise in working days. */
export function deadlineOf(task: Pick<FlowTask, 'startOn' | 'promise' | 'deadline'>): string | null {
  if (task.deadline !== undefined) return task.deadline
  return task.startOn && task.promise ? addWorkDays(task.startOn, task.promise) : null
}

// ── The header ─────────────────────────────────────────────────────────────────

export interface HeaderView {
  status: { label: string; tone: Tone4 }
  nowWith: { name: string; init: string; hue: number; done: boolean }
  inStage: string
  inStageRed: boolean
  stageDue: string
  stageDueRed: boolean
  deadline: string
  deadlineRed: boolean
}

export function headerView(task: FlowTask, now: Date): HeaderView {
  const cur = task.stages[task.at.cur]
  const late = task.at.done ? 0 : stageLate(task, task.at.cur, now)
  const act = actorsNow(flowStages(task), task.at)
  const proj = projected(task, now)
  const deadline = deadlineOf(task)
  const last = proj[proj.length - 1]
  const atRisk = !task.at.done && !!deadline && !!last && last > deadline
  const status: HeaderView['status'] = task.at.done
    ? { label: task.finish.after === 'feedback' ? 'Done · PIC feedback open 3 days' : 'Done', tone: 'done' }
    : late ? { label: `${late} day${late > 1 ? 's' : ''} overdue`, tone: 'red' }
      : task.at.level >= 0 ? { label: 'Waiting for approval', tone: 'wait' } : { label: 'On track', tone: 'ok' }
  return {
    status,
    nowWith: task.at.done
      ? { name: '—', init: '✓', hue: 150, done: true }
      : { name: (act.map(id => personName(task, id)).join(' & ') || '—') + (task.at.level >= 0 ? ' (approving)' : ''), init: initialOf(task, act[0]), hue: hueOf(act[0]), done: false },
    inStage: task.at.done || !cur?.enteredAt ? '—' : dur(now.getTime() - new Date(cur.enteredAt).getTime()),
    inStageRed: late > 0,
    stageDue: task.at.done || !cur?.dueOn ? '—' : `${shortDay(cur.dueOn)}${late ? ` · ${late}d overdue` : ''}`,
    stageDueRed: late > 0,
    deadline: deadline ? `${shortDay(deadline)}${atRisk ? ' · at risk' : ''}` : '—',
    deadlineRed: atRisk,
  }
}

// ── The strip ──────────────────────────────────────────────────────────────────

export interface StripCard {
  idx: number
  mark: string
  name: string
  state: 'done' | 'cur' | 'later'
  late: boolean
  you: boolean
  who: string
  init: string
  hue: number
  /** Nobody on it yet (a 🔓 handoff) — a dashed ring. */
  open: boolean
  mini: string
  miniTone: 'ok' | 'red' | 'ink' | 'muted'
  focused: boolean
  /** The line after it is green (it is done). */
  linkDone: boolean
}

/** Who a stage is with in words: the doer, or "🔓 {who} picks". */
function whoOf(task: FlowTask, i: number): { who: string; sub: string; init: string; hue: number; open: boolean } {
  const s = task.stages[i]
  if (s.doer) {
    const p = task.people.find(x => x.id === s.doer)
    return { who: personName(task, s.doer), sub: p?.role ?? '', init: initialOf(task, s.doer), hue: hueOf(s.doer), open: false }
  }
  const before = task.stages[i - 1]
  const picker = before?.doer ? personName(task, before.doer) : before ? `whoever does ${before.name}` : 'MM'
  return { who: `🔓 ${picker} picks`, sub: s.cands.map(c => personName(task, c)).join(' / '), init: '?', hue: 0, open: true }
}

export function stripView(task: FlowTask, me: string | null, focus: number, now: Date): StripCard[] {
  return task.stages.map((s, i) => {
    const done = isDone(task, i)
    const cur = isCur(task, i)
    const late = stageLate(task, i, now)
    const w = whoOf(task, i)
    const mini = done ? (late ? `${late}d late` : '✓') : cur ? (s.enteredAt ? dur(now.getTime() - new Date(s.enteredAt).getTime()) : '—') : `${s.sla}d`
    return {
      idx: i,
      mark: done ? '✓' : String(i + 1),
      name: s.name || 'Untitled stage',
      state: done ? 'done' : cur ? 'cur' : 'later',
      late: cur && late > 0,
      you: !!me && s.doer === me && !done,
      who: w.who,
      init: w.init,
      hue: w.hue,
      open: w.open,
      mini,
      miniTone: done ? (late ? 'red' : 'ok') : cur ? (late ? 'red' : 'ink') : 'muted',
      focused: i === focus,
      linkDone: done,
    }
  })
}

/** The focus resets when the viewer changes or the task moves on: its key. */
export const focusKey = (task: Pick<FlowTask, 'at'>, me: string | null) =>
  `${task.at.cur}:${task.at.level}:${task.at.done ? 1 : 0}:${me ?? ''}`

// ── The focused stage's panel ───────────────────────────────────────────────────

// ── What the focused stage fills in; what is missing ───────────────────────────────

const fillsAt = (sec: FlowSection, i: number) =>
  sec.stage === i || sec.fields.some(f => f.stage === i || f.cols.some(c => c.stage === i))

/** Only the sections the focused stage fills in (a section's own stage, a field's, a table column's). */
export const focusSections = (task: Pick<FlowTask, 'sections'>, i: number) => task.sections.filter(sec => fillsAt(sec, i))

const empty = (v: FlowValue | undefined) => v === undefined || v === false || v === '' || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)

export interface Missing {
  /** The field's id — a table column's is `<field>:<col>`. */
  id: string
  label: string
}

/** A read-only field's words: its answer, else —. */
export function fieldDisplay(task: Pick<FlowTask, 'values'>, f: FlowField): { text: string; filled: boolean } {
  const v = task.values[f.id]
  if (!empty(v)) return { text: v === true ? '✓ Yes' : Array.isArray(v) ? v.join(', ') : String(v), filled: true }
  return { text: '—', filled: false }
}

/** The table's note under it. */
export function tableNote(task: Pick<FlowTask, 'stages' | 'rows'>, f: FlowField, mine: boolean): string {
  const n = (task.rows[f.id] ?? []).length
  const rows = `${n} row${n === 1 ? '' : 's'}`
  if (mine) return `${rows} · you fill the highlighted columns`
  const owners = [...new Set(f.cols.map(c => (c.stage === null ? null : task.stages[c.stage]?.name)).filter((x): x is string => !!x))]
  return `${rows} · columns are filled at ${owners.join(', ') || 'any stage'}`
}

// ── The banner ─────────────────────────────────────────────────────────────────

export type BannerAction = 'submit' | 'changes' | 'approve' | 'reassign' | 'nudge' | 'replay'
export interface BannerView {
  tone: 'me' | 'late' | 'calm' | 'done'
  icon: string
  title: string
  text: string
  actions: { key: BannerAction; label: string; primary: boolean }[]
}

export function bannerView(task: FlowTask, me: string | null, isManager: boolean, now: Date, missing: number): BannerView {
  const fs = flowStages(task)
  const kind = bannerOf(fs, task.at, me, isManager)
  const cur = task.stages[task.at.cur]
  const act = actorsNow(fs, task.at)
  const actNames = act.map(id => personName(task, id)).join(' & ') || 'nobody yet'
  const late = task.at.done ? 0 : stageLate(task, task.at.cur, now)
  const deadline = deadlineOf(task)
  const proj = projected(task, now)
  if (kind === 'done') {
    const fin = task.doneAt ? dayOf(task.doneAt) : null
    const before = fin && deadline ? fin <= deadline : false
    return {
      tone: 'done', icon: '🎉', title: 'This task is done',
      text: `Finished ${dayText(fin)}${before && deadline ? `, before the ${shortDay(deadline)} deadline` : deadline && fin ? `, after the ${shortDay(deadline)} deadline` : ''}.${task.finish.after === 'feedback' ? ' PIC can still comment for 3 working days.' : ''}`,
      actions: [{ key: 'replay', label: 'Replay celebration', primary: true }],
    }
  }
  if (kind === 'approver') {
    const lv = cur.levels[task.at.level]
    const how = lv && shownIds(task, task.at.cur, lv).length > 1 ? (lv.rule === 'all' ? 'all must approve' : 'any one is enough') : ''
    const sent = cur.submittedAt ? `Submitted ${officeTime(cur.submittedAt).format('D MMM, HH:mm')}` : 'Submitted'
    return {
      tone: 'me', icon: '👀', title: `Your approval · ${cur.name}`, text: [personName(task, cur.doer), sent, how].filter(Boolean).join(' · '),
      actions: [{ key: 'changes', label: 'Request changes', primary: false }, { key: 'approve', label: 'Approve', primary: true }],
    }
  }
  if (kind === 'doer') {
    return {
      tone: late ? 'late' : 'me', icon: late ? '⏰' : '👉', title: `Your turn · ${cur.name}${late ? ` · ${late}d overdue` : ''}`,
      text: missing ? `${missing} required field${missing > 1 ? 's' : ''} left` : '',
      actions: [{ key: 'submit', label: `Submit ${cur.name}`, primary: true }],
    }
  }
  if (kind === 'submitted') {
    const n = cur.levels.length
    return {
      tone: 'calm', icon: '📨', title: `Submitted · ${cur.name}`,
      text: `Waiting for ${actNames}${n > 1 ? ` · level ${task.at.level + 1} of ${n}` : ''}`,
      actions: [],
    }
  }
  if (kind === 'mm') {
    const held = cur.enteredAt ? dur(now.getTime() - new Date(cur.enteredAt).getTime()) : '—'
    if (overdueFires(late, task.overdue) && task.overdue.action === 'reassign') {
      return {
        tone: 'late', icon: '⏰', title: `${cur.name} is ${late}d overdue · reassign it?`,
        text: `With ${actNames} · ${held}`,
        actions: [{ key: 'nudge', label: '🔔 Nudge', primary: false }, { key: 'reassign', label: '⇄ Reassign now', primary: true }],
      }
    }
    return {
      tone: late ? 'late' : 'calm', icon: '🧭', title: `Now with ${actNames}`,
      text: late ? `${late}d overdue` : '',
      actions: [{ key: 'reassign', label: '⇄ Reassign current', primary: false }, { key: 'nudge', label: '🔔 Nudge', primary: true }],
    }
  }
  // On a later 🔓 stage's shortlist: up next too (the rules count doers and approvers only).
  const listed = !!me && task.stages.some((s, i) => i > task.at.cur && !s.doer && s.cands.includes(me))
  if ((kind === 'upcoming' || ((kind === 'none' || kind === 'finished') && listed)) && me) {
    const mine = task.stages.findIndex((s, i) => i > task.at.cur && (s.doer === me || s.cands.includes(me) || s.levels.some(l => shownIds(task, i, l).includes(me))))
    const at = mine > -1 ? mine : task.at.cur
    const steps = at - task.at.cur
    return {
      tone: 'calm', icon: '⏳', title: `You’re up ${steps <= 1 ? 'next' : `in ${steps} stages`} · ${task.stages[at].name}`,
      text: `Expected ${dayText(proj[at])}`, actions: [],
    }
  }
  const finished = me ? task.stages.filter((s, i) => i < task.at.cur && s.doer === me).map(s => s.name) : []
  return {
    tone: 'calm', icon: '✓', title: finished.length ? `You finished ${finished.join(' and ')}` : 'You’re not on this task',
    text: `Now at ${cur?.name ?? '—'} · ${actNames}`, actions: [],
  }
}

// ── Next up ────────────────────────────────────────────────────────────────────

/** The reassign / handoff modal's people: the shortlist (a handoff), else everybody but the manager; the person now
 * ticked; load red at 5 or more. */
export function modalPeople(task: FlowTask, i: number, kind: 'reassign' | 'pick', exclude: string | null = null) {
  const s = task.stages[i]
  const list = kind === 'pick' ? task.people.filter(p => s.cands.includes(p.id)) : task.people.filter(p => p.id !== exclude)
  return list.map(p => ({ ...p, hue: hueOf(p.id), current: s.doer === p.id, busy: p.load >= 5 }))
}

// ── The PIC's page ─────────────────────────────────────────────────────────────

export interface PicView {
  tone: 'done' | 'wait' | 'calm'
  icon: string
  title: string
  text: string
  /** The PIC is a pending approver now. */
  answer: boolean
  steps: { name: string; state: 'done' | 'cur' | 'next' }[]
  eta: string
  secs: {
    id: string
    emoji: string
    title: string
    /** 📋 Requirements' words. */
    text?: string
    fields: { name: string; text: string; filled: boolean }[]
    table: { cols: string[]; cells: { text: string; filled: boolean }[][] } | null
  }[]
}
