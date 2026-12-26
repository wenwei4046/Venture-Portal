// New Task (Marketing View v2, 2026-12-27 — note 08): one window over the page one is on. What it reads (mkt_new_task), what is
// typed in it and kept (a draft, mkt_new_drafts), the days it makes, and the task as createMktTask takes it. Its stages are
// written here, for this task alone, or a saved workflow's: whoever does them, however long they take and whoever says yes are
// this task's to pick; any other change makes the stages this task's own, and the workflow stays as it is. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { shortDay, WEEKDAYS, weekdayOf } from './board'
import { addWorkDays, ASSIGN_ID, datesBack, PIC_ID } from './flow'
import { blankDoc, docFromRow, docPayload, flowDays, flowIcon, isBlank, sameWork, taskStages, tidyDoc, usedDoc, whoOf, type FlowDoc } from './flow-doc'
import { byName, flowCalled, peopleFromRow, type FlowPerson } from './flows'
import { EVERY, everyOf, everyRule, ruleFromRow, rulePayload, type Every } from './recur'
import { formFromRow, type TaskType } from './tasks'
import type { NewTaskInput } from './actions'

// ── What it is opened with ───────────────────────────────────────────────────────

/** What a page hands to New Task, as its address or as an object: the contract of `useNewTask()` and `/marketing/new`. */
export interface TaskLinks {
  /** A company's code. */
  sub?: string
  /** The day it is due. */
  day?: string
  /** The Track ID it is opened from. */
  from?: string
  campaign?: string
  minutes?: string
  /** A line of the billing: a product sold, whose workflows are its tasks. */
  sold?: string
  /** A saved workflow, picked. */
  flow?: string
  /** An idea of the Ideation Bank, its words to begin with. */
  idea?: string
  /** One of one's own drafts, by its id. */
  draft?: string
}
/** The part of it that has no table here yet: handed on to the one function that runs once the task is made (task-for.ts). */
export type TaskFor = Pick<TaskLinks, 'campaign' | 'minutes' | 'sold'>

const KEYS = ['sub', 'day', 'from', 'campaign', 'minutes', 'sold', 'flow', 'idea', 'draft'] as const
export const NEW_TASK = '/marketing/new'

export function newTaskHref(links: TaskLinks = {}): string {
  const q = new URLSearchParams(KEYS.flatMap(k => (links[k] ? [[k, links[k]]] : [])))
  return q.size ? `${NEW_TASK}?${q}` : NEW_TASK
}
/** …read back. `minutes=1` was the older page's word for "written as minutes": it names none. */
export function taskLinks(q: URLSearchParams | Readonly<Record<string, string | string[] | undefined>>): TaskLinks {
  const get = (k: string) => { const v = q instanceof URLSearchParams ? q.get(k) : q[k]; return typeof v === 'string' ? v.trim() : '' }
  const links: TaskLinks = Object.fromEntries(KEYS.flatMap(k => (get(k) ? [[k, get(k)]] : [])))
  if (links.minutes === '1') delete links.minutes
  if (links.day && !DAY.test(links.day)) delete links.day
  return links
}
const DAY = /^\d{4}-\d{2}-\d{2}$/

// ── What it reads ────────────────────────────────────────────────────────────────

export interface NewSub {
  id: string
  code: string
  name: string
  pic: { name: string; whatsapp: string; name2: string; whatsapp2: string } | null
}
/** A saved workflow as New Task offers it: what was last saved. */
export interface PickFlow {
  id: string
  version: number
  name: string
  icon: IconName
  doc: FlowDoc
}
/** A product sold: one task for each of its workflows. */
export interface Pack {
  name: string
  every: Every | ''
  jobs: { key: string; flow: string; name: string }[]
}
export interface DraftLine {
  id: string
  title: string
  sub: string
  at: string
}
export interface TaskFrom {
  id: string
  track: string
  title: string
}
export interface NewTaskSheet {
  today: string
  me: string | null
  people: FlowPerson[]
  subs: NewSub[]
  flows: PickFlow[]
  drafts: DraftLine[]
  from: (TaskFrom & { sub: string }) | null
  /** What it is made for, by name: a campaign, minutes. */
  about: { icon: IconName; name: string; title: string }[]
  pack: Pack | null
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const objs = (v: unknown) => (Array.isArray(v) ? v : []).filter(isObj)

export function sheetFromRow(v: unknown): NewTaskSheet | null {
  if (!isObj(v) || !DAY.test(str(v.today).slice(0, 10))) return null
  const people = peopleFromRow(v.team)
  const here = new Set(people.map(p => p.id))
  const flows = objs(v.workflows).flatMap((w): PickFlow[] => {
    const doc = docFromRow(w.stages, w.canvas)
    if (!str(w.id) || !Number.isInteger(w.version) || !doc.stages.length) return []
    const name = str(w.called) || flowCalled(str(w.category), str(w.name))
    // Whoever has left the team since is nobody's pick.
    const stages = doc.stages.map(s => ({ ...s, who: { ...s.who, cands: s.who.cands.filter(id => here.has(id)) } }))
    return [{ id: str(w.id), version: w.version as number, name, icon: flowIcon(str(w.icon) || null, name), doc: { ...doc, stages } }]
  }).sort(byName)
  const from = isObj(v.from) && str(v.from.id) ? { id: str(v.from.id), track: str(v.from.track), title: str(v.from.title), sub: str(v.from.sub) } : null
  return {
    today: str(v.today).slice(0, 10), me: str(v.me) || null, people, flows, from,
    subs: objs(v.subs).filter(s => str(s.id)).map(s => ({
      id: str(s.id), code: str(s.code), name: str(s.name), pic: str(s.pic) ? { name: str(s.pic), whatsapp: str(s.whatsapp), name2: str(s.pic2), whatsapp2: str(s.whatsapp2) } : null,
    })),
    // A product project's draft of the older page is not this window's to open.
    drafts: objs(v.drafts).filter(d => str(d.id) && d.mode !== 'product').map(d => ({ id: str(d.id), title: str(d.title).trim(), sub: str(d.sub), at: str(d.updatedAt) })),
    about: objs(v.about).filter(a => str(a.name)).map(a => (a.kind === 'campaign' ? { icon: 'ads' as const, name: str(a.name), title: 'Campaign' } : { icon: 'note' as const, name: str(a.name), title: 'Minutes' })),
    pack: packFromRow(v.pack, flows),
  }
}

/** A product's workflows, a task each: one that is in it twice is numbered. */
function packFromRow(v: unknown, flows: readonly PickFlow[]): Pack | null {
  if (!isObj(v) || !Array.isArray(v.jobs) || !v.jobs.length) return null
  const ids = v.jobs.filter((x): x is string => typeof x === 'string')
  const seen = new Map<string, number>()
  return {
    name: str(v.name), every: EVERY.find(e => e.v === v.every)?.v ?? '',
    jobs: ids.map((flow, i) => {
      const n = (seen.get(flow) ?? 0) + 1
      seen.set(flow, n)
      const many = ids.filter(x => x === flow).length
      return { key: `job${i}`, flow, name: `${flows.find(f => f.id === flow)?.name ?? 'To do'}${many > 1 ? ` ${n}/${many}` : ''}` }
    }),
  }
}

// ── What is typed ────────────────────────────────────────────────────────────────

export interface TaskForm {
  name: string
  /** What an idea, or a draft of the older page, came with. */
  brief: string
  sub: string
  every: Every | ''
  /** The saved workflow picked; '' for stages written here. */
  flow: string
  /** The day picked; '' while nobody has: the earliest it can be done by. */
  due: string
  own: FlowDoc
  /** A saved workflow's stages with this task's own people, days and approvals, by its id. */
  tuned: Readonly<Record<string, FlowDoc>>
  /** Each task of a pack: the day it is due. */
  dues: Readonly<Record<string, string>>
  /** The PIC who says yes on their link, where the company names none. */
  pic: { name: string; whatsapp: string } | null
  from: TaskFrom | null
  to: TaskFor
}

export const blankForm = (): TaskForm => ({
  name: '', brief: '', sub: '', every: '', flow: '', due: '', own: blankDoc(), tuned: {}, dues: {}, pic: null, from: null, to: {},
})

/** Something is in it that would be missed: worth keeping as a draft. A company, a tile or a day alone is not. */
export const typedIn = (f: TaskForm) => !!f.name.trim() || !!f.brief.trim() || !isBlank(f.own) || Object.keys(f.tuned).length > 0

/** Opened with these: what they name stands over what was typed before. */
export function withLinks(f: TaskForm, links: TaskLinks, sheet: NewTaskSheet): TaskForm {
  const sub = links.sub ? sheet.subs.find(s => s.code === links.sub!.toUpperCase())?.id : sheet.from && sheet.subs.some(s => s.id === sheet.from!.sub) ? sheet.from.sub : undefined
  const to: TaskFor = { ...(links.campaign ? { campaign: links.campaign } : {}), ...(links.minutes ? { minutes: links.minutes } : {}), ...(links.sold ? { sold: links.sold } : {}) }
  return {
    ...f, ...(sub ? { sub } : {}), ...(links.day && links.day >= sheet.today && !links.campaign ? { due: links.day } : {}),
    ...(links.flow && sheet.flows.some(x => x.id === links.flow) ? { flow: links.flow } : {}),
    ...(sheet.from ? { from: { id: sheet.from.id, track: sheet.from.track, title: sheet.from.title } } : {}),
    ...(Object.keys(to).length ? { to } : {}), ...(sheet.pack ? { every: sheet.pack.every, name: f.name || sheet.pack.name, flow: sheet.pack.jobs[0].key } : {}),
  }
}

// ── What it comes to ─────────────────────────────────────────────────────────────

/** One task as it would be made: its stages with whoever does them, the day it is due and each stage's day. */
export interface OneTask {
  key: string
  /** The saved workflow it follows; null for stages written here. */
  pick: PickFlow | null
  /** As the rows show them. */
  doc: FlowDoc
  /** Without the rows nobody has touched. */
  work: FlowDoc
  due: string
  days: string[]
}

/** `day`: the one it was opened with, for a campaign: the working day before it begins, unless the work takes longer. */
export function readTask(f: TaskForm, sheet: NewTaskSheet, day = '', key = f.flow): OneTask {
  const job = sheet.pack?.jobs.find(j => j.key === key) ?? null
  const pick = sheet.flows.find(x => x.id === (job ? job.flow : key)) ?? null
  const kept = f.tuned[key]
  const doc = pick ? (kept && sameWork(kept, pick.doc) ? kept : pick.doc) : f.own
  const work = pick ? doc : usedDoc(doc)
  const soon = addWorkDays(sheet.today, flowDays(work))
  const due = (job ? f.dues[key] : f.due) || (day > soon ? day : soon)
  return { key, pick, doc, work, due, days: datesBack(due, work.stages.map(s => s.sla)) }
}
/** Every task it makes: one — or one for each workflow of a pack. */
export const readAll = (f: TaskForm, sheet: NewTaskSheet, day = ''): OneTask[] => (sheet.pack ? sheet.pack.jobs.map(j => readTask(f, sheet, day, j.key)) : [readTask(f, sheet, day)])

/** Its stages changed. A saved workflow's stay its own only while nothing but people, days and approvals differ. */
export function withDoc(f: TaskForm, t: OneTask, next: FlowDoc): TaskForm {
  if (t.pick && sameWork(t.pick.doc, next)) return { ...f, tuned: { ...f.tuned, [t.key]: next } }
  return { ...f, own: next, flow: '' }
}

/** What Create still waits for; '' when nothing. */
export function waitsFor(f: TaskForm, tasks: readonly OneTask[]): string {
  if (!f.name.trim()) return 'Task name'
  if (!f.sub) return 'Company'
  for (const t of tasks) {
    const i = t.work.stages.findIndex(s => !whoOf(s))
    if (i >= 0) return `Assignee, stage ${i + 1}`
    const k = t.work.stages.findIndex(s => s.appr.some(l => !l.ids.length || l.ids.includes(ASSIGN_ID)))
    if (k >= 0) return `Approval, stage ${k + 1}`
  }
  return ''
}

/** The PIC says yes to one of its stages; and who they are — the company's, else the one typed. */
export const asksPic = (tasks: readonly OneTask[]) => tasks.some(t => t.work.stages.some(s => s.appr.some(l => l.ids.includes(PIC_ID))))
export const waOk = (v: string) => /^[+0-9 ()-]+$/.test(v.trim()) && v.replace(/\D/g, '').length >= 8
export function picOf(f: TaskForm, sheet: NewTaskSheet): Record<string, string> | null {
  const own = sheet.subs.find(s => s.id === f.sub)?.pic
  if (own && waOk(own.whatsapp)) return { name: own.name, whatsapp: own.whatsapp, ...(own.name2 && waOk(own.whatsapp2) ? { name2: own.name2, whatsapp2: own.whatsapp2 } : {}) }
  return f.pic?.name.trim() && waOk(f.pic.whatsapp) ? { name: f.pic.name.trim(), whatsapp: f.pic.whatsapp.trim() } : null
}

/** The kind of work, as the tables still ask for it: read from its workflow's sign. */
const TYPES: Partial<Record<IconName, TaskType>> = { video: 'content', camera: 'content', photo: 'content', ads: 'ads', share: 'social', repeat: 'social', store: 'brand', flag: 'brand' }

export function taskInput(f: TaskForm, sheet: NewTaskSheet, t: OneTask, draft: string | null): NewTaskInput {
  const work = tidyDoc(t.work.stages.length === 1 && !t.work.stages[0].name.trim() ? { ...t.work, stages: [{ ...t.work.stages[0], name: 'To do' }] } : t.work)
  const job = sheet.pack?.jobs.find(j => j.key === t.key)
  return {
    sub: f.sub, kind: f.every ? 'recurring' : 'quick', title: [f.name.trim(), job?.name].filter(Boolean).join(' · ').slice(0, 140), type: (t.pick && TYPES[t.pick.icon]) || 'other', brief: f.brief,
    stages: taskStages(work, !!t.pick), recur: f.every ? rulePayload(everyRule(f.every, t.due, sheet.today)) : null, due: f.every ? null : t.due,
    from: f.from?.id ?? null, template: t.pick ? { id: t.pick.id, version: t.pick.version } : null, pic: asksPic([t]) ? picOf(f, sheet) : null, links: f.to, draft,
  }
}

/** "Fri, 25 Dec" */
export const dueWords = (day: string) => `${WEEKDAYS[weekdayOf(day)]}, ${shortDay(day)}`

// ── Kept as a draft ──────────────────────────────────────────────────────────────

/** The form as a draft keeps it. `title`, `sub` and `mode` are read by the list of them (mkt_new_drafts). */
export const draftOf = (f: TaskForm): Record<string, unknown> => ({
  v: 2, title: f.name, sub: f.sub, mode: f.every ? 'recurring' : 'task', brief: f.brief, every: f.every, flow: f.flow, due: f.due, own: docPayload(f.own),
  tuned: f.tuned[f.flow] ? docPayload(f.tuned[f.flow]) : null, pic: f.pic, from: f.from, to: f.to,
})

const docOf = (v: unknown): FlowDoc | null => {
  const d = isObj(v) ? docFromRow(v.stages, v.canvas) : null
  return d?.stages.length ? d : null
}

/** A draft put back: whatever it holds that this window cannot take stays blank. One of the older page (v 1) brings its title, its
 * company, how often, and its stages with whoever does them. */
export function formOfDraft(data: unknown, sheet: NewTaskSheet): TaskForm {
  const f = blankForm()
  if (!isObj(data)) return f
  const base = { ...f, name: str(data.title).slice(0, 140), brief: str(data.brief).slice(0, 4000), sub: sheet.subs.some(s => s.id === data.sub) ? str(data.sub) : '' }
  if (data.v !== 2) {
    const rule = data.mode === 'recurring' ? ruleFromRow(data.rule) : null
    const src = isObj(data.source) ? { id: str(data.source.id), track: str(data.source.trackId), title: str(data.source.title) } : null
    return { ...base, every: rule ? everyOf(rule) ?? 'week' : '', own: olderDoc(data.stages) ?? f.own, from: src?.id ? src : null }
  }
  const flow = sheet.flows.some(x => x.id === data.flow) ? str(data.flow) : ''
  const tuned = flow ? docOf(data.tuned) : null
  const from = isObj(data.from) && str(data.from.id) ? { id: str(data.from.id), track: str(data.from.track), title: str(data.from.title) } : null
  const pic = isObj(data.pic) ? { name: str(data.pic.name), whatsapp: str(data.pic.whatsapp) } : null
  const to = isObj(data.to) ? Object.fromEntries((['campaign', 'minutes', 'sold'] as const).flatMap(k => (str((data.to as TaskFor)[k]) ? [[k, str((data.to as TaskFor)[k])]] : []))) : {}
  return {
    ...base, every: EVERY.find(e => e.v === data.every)?.v ?? '', flow, due: DAY.test(str(data.due)) && str(data.due) >= sheet.today ? str(data.due) : '',
    own: docOf(data.own) ?? f.own, tuned: tuned ? { [flow]: tuned } : {}, pic, from, to,
  }
}

/** The stages of the older page's form: a name, a person, days, approvals, fields. */
function olderDoc(v: unknown): FlowDoc | null {
  const rows = objs(v)
  if (!rows.length) return null
  const stages = rows.map((s, i) => ({ sid: `old${i}`, name: str(s.name), who: { mode: 'assign', cands: str(s.who) ? [str(s.who)] : [] }, sla: s.sla, back: s.back, picText: s.picText,
    appr: Array.isArray(s.levels) ? s.levels : (Array.isArray(s.appr) ? s.appr : []).map(a => ({ ids: [a === 'pic:all' ? PIC_ID : a], rule: 'any' })) }))
  const sections = rows.map((s, i) => ({ id: `old${i}x`, title: str(s.name).slice(0, 60), stage: `old${i}`, req: true, pic: true, fields: formFromRow(s.form).map((x, k) => ({ ...x, id: `old${i}f${k}`, stage: `old${i}`, req: x.req !== false, pic: x.pic !== false })) }))
  return docFromRow(stages, { sections: sections.filter(s => s.fields.length) })
}
