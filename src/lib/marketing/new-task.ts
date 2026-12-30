// New Task (Marketing View v2, 2026-12-27 — note 08): one window over the page one is on. What it reads (mkt_new_task), what is
// typed in it and kept (a draft, mkt_new_drafts), the days it makes, and the task as createMktTask takes it. Its stages are
// written here, for this task alone, or a saved workflow's: whoever does them, however long they take and whoever says yes are
// this task's to pick; any other change makes the stages this task's own, and the workflow stays as it is. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { shortDay, WEEKDAYS, weekdayOf } from './board'
import { ASSIGN_ID, datesBack, daysBack, daysOn, PIC_ID } from './flow'
import { blankDoc, docFromRow, docPayload, flowDays, flowIcon, isBlank, sameWork, taskStages, tidyDoc, usedDoc, whoOf, type FlowDoc } from './flow-doc'
import { byName, flowCalled, peopleFromRow, type FlowPerson } from './flows'
import { EVERY, everyOf, everyRule, nextOf, ruleFromRow, rulePayload, type Every, type RecurRule } from './recur'
import { formFromRow, type TaskType } from './tasks'
import type { NewTaskInput } from './actions'
import type { TaskFor, TaskLinks } from './new-task-links'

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
/** A product sold: one task for each of its workflows. `name`: the task's, until somebody types another; `tile`: which of them it is. */
export interface Pack {
  name: string
  every: Every | ''
  jobs: { key: string; flow: string; name: string; tile: string }[]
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
  about: { kind: 'campaign' | 'minutes'; name: string; sub: string }[]
  pack: Pack | null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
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
    about: objs(v.about).flatMap(a => ((a.kind === 'campaign' || a.kind === 'minutes') && str(a.name) ? [{ kind: a.kind, name: str(a.name), sub: str(a.sub) }] : [])),
    pack: packFromRow(v.pack, flows),
  }
}

/** A product's workflows, a task each, called as somebody would say it (2026-12-27 — the user: "开出来的 task 名太长"): the workflow, which one of them where the product has more, and what
 * it is for — "Reels video 2, Dealers". Whose it is, and which product, stand beside it. `parts`: which of how many, those started already counted. */
function packFromRow(v: unknown, flows: readonly PickFlow[]): Pack | null {
  if (!isObj(v)) return null
  const ids = (Array.isArray(v.jobs) ? v.jobs : []).filter((x): x is string => typeof x === 'string')
  const told = objs(v.parts)
  const parts = told.length ? told.map(p => ({ flow: str(p.flow), n: Number(p.n) || 1, of: Number(p.of) || 1 }))
    : ids.map((flow, i) => ({ flow, n: ids.slice(0, i + 1).filter(x => x === flow).length, of: ids.filter(x => x === flow).length }))
  const what = str(v.note).trim()
  return parts.length ? {
    name: str(v.name), every: EVERY.find(e => e.v === v.every)?.v ?? '',
    jobs: parts.map((p, i) => {
      const tile = `${flows.find(f => f.id === p.flow)?.name ?? 'To do'}${p.of > 1 ? ` ${p.n}` : ''}`
      return { key: `job${i}`, flow: p.flow, tile, name: what ? `${tile}, ${what}` : tile }
    }),
  } : null
}

// ── What is typed ────────────────────────────────────────────────────────────────

/** What it is made for: linked to it, by this id, once it is made. */
export interface MadeOf {
  id: string
  name: string
  /** Whose it is, where the task has to be the same company's: a campaign's, a sold product's. Minutes are nobody's alone. */
  sub?: string
  /** A campaign's: the working day before it begins, where the due day starts from. */
  day?: string
}
export type MadeFor = { readonly [K in keyof TaskFor]?: MadeOf }

export interface TaskForm {
  name: string
  /** What an idea, or a draft of the older page, came with. */
  brief: string
  sub: string
  every: Every | ''
  /** How a draft of the older page repeats — more weekdays, a day it ends —, kept until somebody changes how often. */
  rule: RecurRule | null
  /** The saved workflow picked; '' for stages written here. */
  flow: string
  /** The day picked; '' while nobody has: the earliest it can be done by. */
  due: string
  /** Its stages' days are every day there is — *Normal day* —, not Monday to Friday (Loo, 31 Dec 2026). */
  allDays: boolean
  /** Who is in charge of it, by staff id: with a stage of it or without. */
  charge: string[]
  own: FlowDoc
  /** A saved workflow's stages with this task's own people, days and approvals, by its id. */
  tuned: Readonly<Record<string, FlowDoc>>
  /** Each task of a pack: the day it is due, and what it is called, once somebody has said so. */
  dues: Readonly<Record<string, string>>
  names: Readonly<Record<string, string>>
  /** The PIC who says yes on their link, where the company names none. */
  pic: { name: string; whatsapp: string } | null
  from: TaskFrom | null
  to: MadeFor
}

export const blankForm = (): TaskForm => ({
  name: '', brief: '', sub: '', every: '', rule: null, flow: '', due: '', allDays: false, charge: [], own: blankDoc(), tuned: {}, dues: {}, names: {}, pic: null, from: null, to: {},
})

/** The company its task has to be: that of what was sold, or of its campaign; '' while it is anybody's to pick. */
export const heldCo = (f: Pick<TaskForm, 'to'>) => f.to.sold?.sub ?? f.to.campaign?.sub ?? ''

/** Something is in it that would be missed: worth keeping as a draft. A company, a tile or a day alone is not. */
export const typedIn = (f: TaskForm) => !!f.name.trim() || !!f.brief.trim() || !isBlank(f.own) || Object.keys(f.tuned).length > 0

/** Opened for a line sold of which nothing is left to start: begun meanwhile, or not there any more. */
export const nothingLeft = (links: TaskLinks, sheet: NewTaskSheet) => !!links.sold && !sheet.pack

/** Opened with these: what they name stands over what was typed before. */
export function withLinks(f: TaskForm, links: TaskLinks, sheet: NewTaskSheet): TaskForm {
  // What stands in it was typed for something else.
  if (nothingLeft(links, sheet)) return f
  const about = (kind: 'campaign' | 'minutes') => sheet.about.find(a => a.kind === kind)
  const camp = links.campaign ? about('campaign') : undefined
  const min = links.minutes ? about('minutes') : undefined
  const asked = links.sub ? sheet.subs.find(s => s.code === links.sub!.toUpperCase())?.id : undefined
  const of = (id: string | undefined) => (sheet.subs.some(s => s.id === id) ? { sub: id } : {})
  const made: MadeFor = {
    // One that is not there any more is nothing to be made for.
    ...(links.campaign && camp ? { campaign: { id: links.campaign, name: camp.name, ...of(camp.sub), ...(links.day ? { day: links.day } : {}) } } : {}),
    ...(links.minutes && min ? { minutes: { id: links.minutes, name: min.name } } : {}), ...(links.sold ? { sold: { id: links.sold, name: '', ...of(asked) } } : {}),
  }
  // Asked for another company than the one it was held to before: it is not made for that any more.
  const to = Object.keys(made).length ? made : asked && heldCo(f) && heldCo(f) !== asked ? notFor(notFor(f, 'campaign'), 'sold').to : f.to
  // Whose it is: that of what it is made for, else as asked, or that of the task it comes from or of what the minutes are linked to.
  const sub = heldCo({ to }) || (links.sub ? asked : of(camp?.sub || sheet.from?.sub || min?.sub).sub)
  return {
    ...f, to, ...(sub ? { sub } : {}), ...(links.day && links.day >= sheet.today && !links.campaign ? { due: links.day } : {}),
    ...(links.flow && sheet.flows.some(x => x.id === links.flow) ? { flow: links.flow } : {}),
    ...(sheet.from ? { from: { id: sheet.from.id, track: sheet.from.track, title: sheet.from.title } } : {}),
    ...(sheet.pack ? { every: sheet.pack.every, name: f.name || sheet.pack.name, flow: sheet.pack.jobs[0].key } : {}),
  }
}

/** No longer made for it. */
export function notFor(f: TaskForm, kind: keyof TaskFor): TaskForm {
  const to = { ...f.to }
  delete to[kind]
  return { ...f, to }
}

// ── What it comes to ─────────────────────────────────────────────────────────────

/** One task as it would be made: its stages with whoever does them, the day it is due and each stage's day. */
export interface OneTask {
  key: string
  name: string
  /** The saved workflow it follows; null for stages written here. */
  pick: PickFlow | null
  /** As the rows show them. */
  doc: FlowDoc
  /** Without the rows nobody has touched. */
  work: FlowDoc
  /** The day it is due — first due, where it repeats. */
  due: string
  /** Somebody picked that day. */
  picked: boolean
  days: string[]
  /** How it repeats; null for once. */
  rule: RecurRule | null
  /** The day its first run opens; '' for once. */
  opens: string
}

/** How it repeats, first due on that day. An older draft's own rule stands as it was; on a day picked since, it is reckoned from
 * that day — on its weekdays, where that is one of them — and ends when it did. */
function ruleOf(f: TaskForm, first: string, today: string, picked: boolean): RecurRule | null {
  if (!f.every) return null
  const old = f.rule
  if (!old) return everyRule(f.every, first, today)
  if (!picked) return old
  const on = weekdayOf(first) + 1
  return { ...old, start: today, first, days: old.days.includes(on) ? old.days : [on], mday: old.freq === 'monthly' ? `${+first.slice(8, 10)}` : old.mday }
}

/** Due, until somebody picks a day, the earliest it can be done by — for a campaign the working day before it begins, unless the
 * work takes longer. One that repeats is first due on the first day its rule falls on: every working day, never at a weekend. */
export function readTask(f: TaskForm, sheet: NewTaskSheet, key = f.flow): OneTask {
  const job = sheet.pack?.jobs.find(j => j.key === key) ?? null
  const pick = sheet.flows.find(x => x.id === (job ? job.flow : key)) ?? null
  const kept = f.tuned[key]
  const doc = pick ? (kept && sameWork(kept, pick.doc) ? kept : pick.doc) : f.own
  const work = pick ? doc : usedDoc(doc)
  const soon = daysOn(sheet.today, flowDays(work), f.allDays)
  const day = f.to.campaign?.day ?? ''
  const own = (job ? f.dues[key] : f.due) || ''
  const at = own || (day > soon ? day : soon)
  let rule = ruleOf(f, at, sheet.today, !!own)
  let due = at
  let opens = ''
  if (rule?.first) {
    due = nextOf({ ...rule, start: rule.first }, rule.first) || at
    rule = { ...rule, first: due }
    // As mkt_recur_days: as many days before as its stages take, never before it is made.
    const back = daysBack(due, flowDays(work), f.allDays)
    opens = back > sheet.today ? back : sheet.today
  } else if (rule) {
    // The older kind: its days are those a run opens on, and each is due once its stages have had theirs.
    opens = nextOf(rule, sheet.today)
    due = opens ? daysOn(opens, flowDays(work), f.allDays) : at
  }
  return { key, name: job ? f.names[key] ?? job.name : f.name, pick, doc, work, due, picked: !!own, days: datesBack(due, work.stages.map(s => s.sla), f.allDays), rule, opens }
}
/** The day of each of its stages, by the stage's key. */
export const daysOf = (t: OneTask): ReadonlyMap<string, string> => new Map(t.work.stages.map((g, k) => [g.sid, t.days[k]]))
/** Every task it makes: one — or one for each workflow of a pack. */
export const readAll = (f: TaskForm, sheet: NewTaskSheet): OneTask[] => (sheet.pack ? sheet.pack.jobs.map(j => readTask(f, sheet, j.key)) : [readTask(f, sheet)])

/** Its stages changed. A saved workflow's stay its own only while nothing but people, days and approvals differ. */
export function withDoc(f: TaskForm, t: OneTask, next: FlowDoc): TaskForm {
  if (t.pick && sameWork(t.pick.doc, next)) return { ...f, tuned: { ...f.tuned, [t.key]: next } }
  return { ...f, own: next, flow: '' }
}

/** A stage takes more days now, or fewer. */
export const daysMoved = (was: FlowDoc, now: FlowDoc) => now.stages.some(s => was.stages.some(x => x.sid === s.sid && x.sla !== s.sla))
/** The day it is due, counted again from today: a stage takes other days, or its days are of the other kind — also over a day somebody had
 * picked (Loo, 31 Dec 2026: "上面的 day 改动的话，due 就 … 自动计算"). One that repeats keeps its day, which is the one it repeats on. `key`: that
 * one of a pack's; none, all of them. */
export const countedAgain = (f: TaskForm, key?: string): TaskForm =>
  (f.every ? f : { ...f, due: '', dues: key === undefined ? {} : Object.fromEntries(Object.entries(f.dues).filter(([k]) => k !== key)) })

/** What Create still waits for; '' when nothing. */
export function waitsFor(f: TaskForm, tasks: readonly OneTask[]): string {
  if (tasks.some(t => !t.name.trim())) return 'Task name'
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

const FOR = ['campaign', 'minutes', 'sold'] as const
const idsOf = (to: MadeFor): TaskFor => Object.fromEntries(FOR.flatMap(k => (to[k] ? [[k, to[k].id]] : [])))
/** The kind of work, as the tables still ask for it: read from its workflow's sign. */
const TYPES: Partial<Record<IconName, TaskType>> = { video: 'content', camera: 'content', photo: 'content', ads: 'ads', share: 'social', repeat: 'social', store: 'brand', flag: 'brand' }

/** The task as createMktTask takes it. `draft`: what it is made from, once — its draft, or an id of the window's own. `now`: the
 * day it is made on; a due day nobody picked, gone by since the window opened, is the database's to say again. */
export function taskInput(f: TaskForm, sheet: NewTaskSheet, t: OneTask, draft: string | null, now = sheet.today): NewTaskInput {
  const work = tidyDoc(t.work.stages.length === 1 && !t.work.stages[0].name.trim() ? { ...t.work, stages: [{ ...t.work.stages[0], name: 'To do' }] } : t.work)
  return {
    sub: f.sub, kind: f.every ? 'recurring' : 'quick', title: t.name.trim().slice(0, 140), type: (t.pick && TYPES[t.pick.icon]) || 'other', brief: f.brief,
    stages: taskStages(work, !!t.pick), recur: t.rule && rulePayload(t.rule), due: f.every || (!t.picked && t.due < now) ? null : t.due,
    from: f.from?.id ?? null, template: t.pick ? { id: t.pick.id, version: t.pick.version } : null, pic: asksPic([t]) ? picOf(f, sheet) : null, links: idsOf(f.to), draft,
    ...(f.allDays ? { everyDay: true } : {}), ...(f.charge.length ? { inCharge: f.charge } : {}),
  }
}

/** "Fri, 25 Dec" */
export const dueWords = (day: string) => `${WEEKDAYS[weekdayOf(day)]}, ${shortDay(day)}`

// ── Kept as a draft ──────────────────────────────────────────────────────────────

/** The form as a draft keeps it. `title`, `sub` and `mode` are read by the list of them (mkt_new_drafts). */
export const draftOf = (f: TaskForm): Record<string, unknown> => ({
  v: 2, title: f.name, sub: f.sub, mode: f.every ? 'recurring' : 'task', brief: f.brief, every: f.every, rule: f.rule && rulePayload(f.rule), flow: f.flow, due: f.due, own: docPayload(f.own),
  tuned: f.tuned[f.flow] ? docPayload(f.tuned[f.flow]) : null, pic: f.pic, from: f.from, to: f.to, allDays: f.allDays, charge: f.charge,
})

/** As a draft holds them, one is what the other is: opened and closed again, nothing was changed. */
export const sameForm = (a: TaskForm, b: TaskForm | null) => a === b || (!!b && JSON.stringify(draftOf(a)) === JSON.stringify(draftOf(b)))

const docOf = (v: unknown): FlowDoc | null => {
  const d = isObj(v) ? docFromRow(v.stages, v.canvas) : null
  return d?.stages.length ? d : null
}

/** A draft put back: whatever it holds that this window cannot take stays blank. One of the older page (v 1) brings its title, its
 * company, how it repeats, whole, and its stages with whoever does them. */
export function formOfDraft(data: unknown, sheet: NewTaskSheet): TaskForm {
  const f = blankForm()
  if (!isObj(data)) return f
  const base = { ...f, name: str(data.title).slice(0, 140), brief: str(data.brief).slice(0, 4000), sub: sheet.subs.some(s => s.id === data.sub) ? str(data.sub) : '' }
  if (data.v !== 2) {
    const rule = data.mode === 'recurring' ? ruleFromRow(data.rule) : null
    const src = isObj(data.source) ? { id: str(data.source.id), track: str(data.source.trackId), title: str(data.source.title) } : null
    return { ...base, every: rule ? everyOf(rule) ?? 'week' : '', rule: rule && ruleFromRow(rulePayload(rule)), own: olderDoc(data.stages) ?? f.own, from: src?.id ? src : null }
  }
  const flow = sheet.flows.some(x => x.id === data.flow) ? str(data.flow) : ''
  const tuned = flow ? docOf(data.tuned) : null
  const from = isObj(data.from) && str(data.from.id) ? { id: str(data.from.id), track: str(data.from.track), title: str(data.from.title) } : null
  const pic = isObj(data.pic) ? { name: str(data.pic.name), whatsapp: str(data.pic.whatsapp) } : null
  const kept = isObj(data.to) ? data.to : {}
  /** Whose a campaign or a sold product is; kept since 2026-12-27, before that as the draft has it. Also a company this sheet does
   * not offer: the window reads whose it is (useNewForm.ts). */
  const of = (k: keyof TaskFor, id: string) => (k !== 'minutes' && id ? { sub: id } : {})
  const to: MadeFor = Object.fromEntries(FOR.flatMap(k => {
    const x = kept[k]
    return isObj(x) && str(x.id) ? [[k, { id: str(x.id), name: str(x.name), ...of(k, str(x.sub) || str(data.sub)), ...(DAY.test(str(x.day)) ? { day: str(x.day) } : {}) }]] : []
  }))
  return {
    ...base, sub: heldCo({ to }) || base.sub, every: EVERY.find(e => e.v === data.every)?.v ?? '', rule: ruleFromRow(data.rule), flow, due: DAY.test(str(data.due)) && str(data.due) >= sheet.today ? str(data.due) : '',
    own: docOf(data.own) ?? f.own, tuned: tuned ? { [flow]: tuned } : {}, pic, from, to,
    allDays: data.allDays === true, charge: (Array.isArray(data.charge) ? data.charge : []).filter((id): id is string => sheet.people.some(p => p.id === id)),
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
