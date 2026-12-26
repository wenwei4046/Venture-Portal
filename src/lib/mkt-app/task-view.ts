// The Marketing app's task page (2026-11-28, `Marketing App iOS + Android.dc.html` › the task page): the Track ID and
// its status, the title, four facts, ONE banner for whoever is looking, the workflow strip, the stage's fields — the
// doer's to fill in before submit, read-only to everybody else — and the sticky bar's steps. Who may do what now is the
// desktop task page's own model (lib/marketing/task-doc.ts — accept, then start, since 2026-12-26) and what is still
// missing its one rule (tasks.ts › missingWork); this only says it in the phone's places. A sub-task opens as a small task
// of its own. Pure.

import { shortDay } from '@/lib/marketing/board'
import { actorsNow, bannerOf, levelIds, type BannerKind } from '@/lib/marketing/flow'
import { answerWords, choiceOptions, type OptionLists } from '@/lib/marketing/options'
import type { Stand } from '@/lib/marketing/stand'
import type { MktTaskPage, TaskSubtask } from '@/lib/marketing/task'
import { askedOf, partDoc, taskDoc, type TaskAct } from '@/lib/marketing/task-doc'
import { flowFromPage } from '@/lib/marketing/task-flow-page'
import { bannerView, fieldDisplay, flowStages, focusSections, headerView, modalPeople, noteView, personName, stripView, tableNote, type FlowTask, type FlowValue } from '@/lib/marketing/task-flow-view'
import { linkPlace } from '@/lib/marketing/posts'
import { missingWork, tableRows, type FormField, type StageWork } from '@/lib/marketing/tasks'
import type { NoteBlock } from '@/lib/marketing/blocks'
import { fileRoute } from '@/lib/storage/browser'
import type { AppMay, Tone } from './model'

export type BannerTone = 'me' | 'wait' | 'late' | 'calm' | 'done'

export interface FieldView {
  /** `{stage}:{label}` — the flow's own id. */
  id: string
  label: string
  type: string
  req: boolean
  /** The doer's, before submit: an input; everybody else reads it. */
  edit: boolean
  value: FlowValue
  /** A Select's / Multi-select's choices (its own, or a shared list's). */
  options: string[]
  display: string
  filled: boolean
  /** What it says while it is not, in place of *Not filled in yet*: where its person fills it in. */
  empty?: string
  /** What was uploaded or linked for it, each to be opened — whoever says yes has to see it. */
  opens: { name: string; href: string }[]
  /** Only read: a block of the canvas. */
  note?: NoteBlock & { n: number }
}

export interface StripView {
  idx: number
  mark: string
  name: string
  who: string
  state: 'done' | 'cur' | 'late' | 'later'
}

export interface TaskScreenView {
  projectId: string
  trackId: string
  title: string
  status: { label: string; tone: Tone }
  facts: { k: string; v: string; red: boolean }[]
  banner: { icon: string; title: string; text: string; tone: BannerTone }
  kind: BannerKind
  stripHead: string
  strip: StripView[]
  stage: string | null
  fields: FieldView[]
  fill: { text: string; done: boolean } | null
  /** The doer, working it: the box's orange edge. */
  mine: boolean
  /** Before it is begun: Accept and Start, or Start alone once accepted — its person's. */
  take: ('accept' | 'start')[]
  /** Submit for approval / Complete stage — the doer's, with Marketing · Edit. */
  submit: string | null
  /** Request changes + Approve — whoever the level now waits for. */
  decide: boolean
  /** A delivery the stage's owner reviews (a subtask out with somebody, Ready). */
  delivery: { id: string; who: string; title: string } | null
  /** 🔔 Nudge {name} — a manager, on a task that waits on somebody else. */
  nudge: string | null
  nextLine: string
  /** The current stage's doer (first name) and its first level's approvers — who a step's toast says is told. */
  doer: string
  approvers: string[]
  /** The 🔓 handoff: who may take the next stage, when the doer picks at Submit. */
  pick: { stage: string; people: { id: string; name: string; role: string }[] } | null
  /** What it still needs before it is handed on: each field's id, and its name. */
  missing: { id: string; label: string }[]
  done: boolean
}

/** The task with the doer's typed values laid over what was saved, as the desktop page lays them (TaskPage › shown). */
export function withTyped(task: FlowTask, typed: Readonly<Record<string, FlowValue>>): FlowTask {
  return Object.keys(typed).length ? { ...task, values: { ...task.values, ...typed } } : task
}

const firstOf = (name: string) => name.split(/\s+/)[0] || name

/** A stage that asks for nothing by name takes a note. */
export const NOTE = 'note'
/** The stage's work with what is typed laid over it. */
function workNow(work: StageWork, idx: number, typed: Readonly<Record<string, FlowValue>>): StageWork {
  const vals = { ...work.vals }
  for (const [id, v] of Object.entries(typed)) if (id.startsWith(`${idx}:`)) vals[labelOf(id)] = v
  return { ...work, vals, notes: typeof typed[NOTE] === 'string' ? typed[NOTE] : work.notes }
}
/** What is asked for and what of it is missing — a stage of no fields: a note. */
function needs(form: readonly FormField[], work: StageWork, idx: number, sid: string | null) {
  const asked = askedOf(form)
  const total = asked.length ? asked.filter(f => f.req !== false).length : 1
  const missing = missingWork(form, work, sid).map(label => ({ id: asked.length ? `${idx}:${label}` : NOTE, label: asked.length ? label : 'Note' }))
  return { missing, fill: !total ? null : missing.length ? { text: `${Math.max(0, total - missing.length)} of ${total} filled`, done: false } : { text: 'All filled', done: true } }
}
const noteField = (work: StageWork, edit: boolean): FieldView =>
  ({ id: NOTE, label: 'Note', type: 'Text', req: false, edit, value: work.notes, options: [], display: work.notes, filled: !!work.notes.trim(), opens: [] })
/** A table is filled in on a computer: here its rows are counted, and its person is told where. */
const tableShown = (n: number, mine: boolean, todo: boolean, note = '') =>
  (mine ? { text: `${n} row${n === 1 ? '' : 's'}`, filled: !todo && n > 0, empty: 'Fill in on a computer' } : { text: note || `${n} row${n === 1 ? '' : 's'}`, filled: n > 0 })
const isLink = (v: FlowValue): v is string => typeof v === 'string' && /^https?:\/\/\S+$/i.test(v.trim())
const filesFor = (work: StageWork, field: string | null) => work.files.filter(x => (x.field ?? null) === field).map(x => ({ name: x.name, href: fileRoute('marketing', x.path) }))
/** What was given with the work and for no field of it. */
function givenField(work: StageWork): FieldView[] {
  const opens = [...filesFor(work, null), ...work.links.map(l => ({ name: l.label || linkPlace(l.url), href: l.url }))]
  return opens.length ? [{ id: 'given', label: 'Files', type: 'File', req: false, edit: false, value: '', options: [], display: '', filled: true, opens }] : []
}
/** A field's files, and the link written in it once it is only read; its words are what is left. */
function shownOf(work: StageWork, field: string, value: FlowValue, edit: boolean, text: { text: string; filled: boolean }): Pick<FieldView, 'display' | 'filled' | 'opens'> {
  const link = !edit && isLink(value) ? [{ name: linkPlace(value.trim()), href: value.trim() }] : []
  const opens = [...filesFor(work, field), ...link]
  return { opens, display: link.length || (opens.length && !text.filled) ? '' : text.text, filled: text.filled || opens.length > 0 }
}
const TAKES: Partial<Record<TaskAct, TaskScreenView['take']>> = { accept: ['accept', 'start'], start: ['start'] }
const TAKE_BANNER: Partial<Record<TaskAct, TaskScreenView['banner']>> = {
  accept: { icon: '📥', title: 'Assigned to you', text: 'Accept it, or start now.', tone: 'me' },
  start: { icon: '👍', title: 'Accepted', text: 'Start when you begin.', tone: 'me' },
}
const standTone = (s: Stand): Tone => (s.sign === 'late' ? 'red' : s.lane === 'done' || s.lane === 'way' ? 'done' : 'wait')

export function taskScreenView(
  page: MktTaskPage,
  may: AppMay,
  now: Date,
  typed: Readonly<Record<string, FlowValue>> = {},
  lists: OptionLists = {},
): TaskScreenView {
  const me = page.me
  const task = withTyped(flowFromPage(page), typed)
  const stages = flowStages(task)
  const at = task.at
  const n = task.stages.length
  const cur = task.stages[at.cur]
  const head = headerView(task, now)
  const pageStage = page.stages[at.cur]
  const doc = taskDoc(page, { me, edit: may.edit, approve: may.decide, manage: may.manage }, now)
  const take = TAKES[doc.act] ?? []
  const mine = doc.act === 'do'
  const { missing, fill } = !at.done && pageStage ? needs(pageStage.form, workNow(pageStage.work, at.cur, typed), at.cur, pageStage.sid) : { missing: [], fill: null }
  const kind = n ? bannerOf(stages, at, me, may.manage) : 'none'
  const bv = n ? bannerView(task, me, may.manage, now, missing.length) : null
  const actors = n && !at.done ? actorsNow(stages, at) : []
  const nameOf = (id: string | null | undefined) => personName(task, id)

  // The delivery the stage's owner reviews: a subtask out with somebody, back Ready (the Delegated card's Review).
  const parts = page.subtasks.filter(t => t.stage === at.cur)
  const back = mine ? parts.find(t => t.status === 'ready') : undefined
  const delivery = back ? { id: back.id, who: nameOf(back.assignee), title: back.title } : null

  // ── The banner ──
  let banner: TaskScreenView['banner']
  if (delivery) {
    banner = { icon: '📥', title: `${firstOf(delivery.who)} delivered`, text: 'Review the delivery, or send it back.', tone: 'wait' }
  } else if (TAKE_BANNER[doc.act]) {
    banner = TAKE_BANNER[doc.act] as TaskScreenView['banner']
  } else if (kind === 'doer' && pageStage?.status === 'changes' && pageStage.changes) {
    // The doer after a rejection: the approver's own words, quoted (the desktop flow's banner says only "Your turn").
    banner = { icon: '↩️', title: `${pageStage.changes.by || 'The approver'} asked for changes`, text: `“${pageStage.changes.reason}”`, tone: 'late' }
  } else if (bv) {
    const tone: BannerTone = bv.tone === 'done' ? 'done' : bv.tone === 'late' ? 'late' : kind === 'doer' ? 'me' : kind === 'approver' ? 'wait' : 'calm'
    banner = { icon: bv.icon, title: bv.title, text: bv.text, tone }
  } else {
    banner = { icon: '👀', title: 'Nothing to do here', text: 'This task has no stages yet.', tone: 'calm' }
  }

  // ── The strip ──
  const strip: StripView[] = n
    ? stripView(task, me, at.cur, now).map(c => ({
      // The viewer's own stages say *You* (the handoff's strip); everybody else's, their name.
      idx: c.idx, mark: c.mark, name: c.name, who: me && task.stages[c.idx]?.doer === me ? 'You' : c.who,
      state: c.state === 'done' ? 'done' : c.state === 'cur' ? (c.late ? 'late' : 'cur') : 'later',
    }))
    : []
  const doneCount = at.done ? n : at.cur

  // ── The stage's fields: the current stage's sections, flat ──
  const sections = n ? focusSections(task, at.cur) : []
  /** Given to somebody else: theirs to answer until it is back. */
  const given = new Map(parts.filter(t => t.field && t.status !== 'approved').map(t => [t.field, t]))
  const fields: FieldView[] = sections.flatMap(sec => sec.fields.map(f => ({ f, note: f.type === 'Note' ? noteView(task, sec, f) : undefined })))
    .filter(x => x.note !== null).map(({ f, note }) => {
    const form = f.stage != null ? page.stages[f.stage]?.form.find(x => x.label === f.label) : undefined
    const value: FlowValue = task.values[f.id] ?? (f.type === 'Multi-select' ? [] : '')
    const out = f.stage === at.cur ? given.get(f.label) : undefined
    const shown: { text: string; filled: boolean; empty?: string } = out ? { text: `With ${firstOf(nameOf(out.assignee))}${out.dueOn ? `, due ${shortDay(out.dueOn)}` : ''}`, filled: true }
      : f.type === 'Table' ? tableShown((task.rows[f.id] ?? []).length, mine && f.stage === at.cur, missing.some(m => m.id === f.id), tableNote(task, f, false))
      : value === false ? { text: 'No', filled: true } : fieldDisplay(task, f)
    const edit = mine && !out && f.stage === at.cur && f.type !== 'Note' && f.type !== 'Table'
    const work = f.stage != null && !out ? page.stages[f.stage]?.work : undefined
    return {
      id: f.id,
      label: f.label,
      type: f.type,
      req: f.req && f.type !== 'Note',
      edit,
      value,
      options: form && (f.type === 'Select' || f.type === 'Multi-select') ? choiceOptions(form, lists, value) : [],
      ...(work ? shownOf(work, f.label, value, edit, shown) : { display: shown.text, filled: shown.filled, opens: [] }),
      ...(shown.empty ? { empty: shown.empty } : {}),
      ...(note ? { note } : {}),
    }
  })
  if (!at.done && pageStage && !askedOf(pageStage.form).length && (mine || pageStage.work.notes.trim())) fields.push(noteField(workNow(pageStage.work, at.cur, typed), mine))
  if (!at.done && pageStage) fields.push(...givenField(pageStage.work))

  // ── The bar ──
  const submit = mine && !delivery ? (cur && cur.levels.some(l => levelIds(l).length) ? 'Submit for approval' : 'Complete stage') : null
  const decide = kind === 'approver' && may.decide && !at.done
  const waitsOn = actors.find(id => id !== me) ?? null
  const nudge = kind === 'mm' && may.manage && waitsOn ? firstOf(nameOf(waitsOn)) : null
  const next = task.stages[at.cur + 1] ?? null
  const approvers = cur?.levels[0] ? levelIds(cur.levels[0]).map(id => firstOf(nameOf(id))) : []
  let nextLine = ''
  if (delivery) nextLine = `${firstOf(delivery.who)} is told either way`
  else if (take.length) nextLine = ''
  else if (submit && cur) {
    nextLine = approvers.length
      ? `Next up: ${approvers.join(' or ')} approves · told when you submit`
      : next ? `Next up: ${next.doer ? firstOf(nameOf(next.doer)) : 'you pick who'} · ${next.name}` : 'Last stage — this finishes the task'
  } else if (decide && cur) nextLine = `${firstOf(nameOf(cur.doer))} is told either way`
  else if (nudge) nextLine = 'At most one nudge an hour per person and task'

  const pick = submit && next && !next.doer && next.cands.length
    ? { stage: next.name, people: modalPeople(task, at.cur + 1, 'pick').map(p => ({ id: p.id, name: p.name, role: p.role })) }
    : null

  const youIn = !!me && actors.includes(me)
  const facts = [
    { k: 'Now with', v: at.done ? '—' : youIn ? `${firstOf(nameOf(me))} (you)` : head.nowWith.name, red: false },
    { k: 'Subsidiary', v: page.sub?.name ?? '—', red: false },
    { k: 'Stage due', v: head.stageDue, red: head.stageDueRed },
    { k: 'Stage', v: n ? `${at.done ? n : at.cur + 1} of ${n}` : '—', red: false },
  ]

  return {
    projectId: page.project.id,
    trackId: page.project.trackId,
    title: page.project.title,
    status: { label: doc.stand.says, tone: standTone(doc.stand) },
    facts,
    banner,
    kind,
    stripHead: `Workflow · ${doneCount} of ${n} done`,
    strip,
    stage: cur?.name ?? null,
    fields,
    fill,
    mine,
    take,
    missing,
    submit,
    decide,
    delivery,
    nudge,
    nextLine,
    doer: cur ? firstOf(nameOf(cur.doer)) : '',
    approvers,
    pick,
    done: at.done,
  }
}

/** A sub-task as a small task of its own: Delivery, then Review by whoever gave it. */
export function partScreenView(page: MktTaskPage, t: TaskSubtask, may: AppMay, now: Date, typed: Readonly<Record<string, FlowValue>> = {}, lists: OptionLists = {}): TaskScreenView {
  const doc = partDoc(page, t, { me: page.me, edit: may.edit, approve: may.decide, manage: may.manage }, now)
  const [sent, review] = doc.stages
  const [doer, giver] = [firstOf(sent.who), firstOf(review.who)]
  const mine = doc.act === 'do'
  const work = workNow(t.work, 0, typed)
  const { missing, fill } = needs(sent.form, work, 0, null)
  const why = page.events.filter(e => e.action === 'delivery returned' && e.data?.subtask === t.id).at(-1)?.reason
  const wait = (who: string): TaskScreenView['banner'] => ({ icon: '⏳', title: `Waiting for ${who}`, text: '', tone: 'calm' })
  const banner = TAKE_BANNER[doc.act]
    ?? (doc.act === 'ok' ? { icon: '📥', title: `${doer} delivered`, text: 'Review the delivery, or send it back.', tone: 'wait' as const }
      : mine && t.status === 'revising' ? { icon: '↩️', title: `${giver} asked for changes`, text: why ? `“${why}”` : '', tone: 'late' as const }
      : mine ? { icon: '✏️', title: 'Your turn', text: '', tone: 'me' as const }
      : t.status === 'approved' ? { icon: '✅', title: 'Approved', text: '', tone: 'done' as const } : wait(t.status === 'ready' ? giver : doer))
  const says = (f: FormField): { text: string; filled: boolean; empty?: string } => {
    const v = work.vals[f.label]
    if (f.type === 'Table') return tableShown(tableRows(v).length, mine, missing.some(m => m.id === `0:${f.label}`))
    const words = v === true ? 'Yes' : v === false ? 'No' : answerWords(v)
    return { text: words, filled: !!words }
  }
  const late = sent.late
  return {
    projectId: page.project.id, trackId: t.code, title: t.title, status: { label: doc.stand.says, tone: standTone(doc.stand) },
    facts: [
      { k: 'Now with', v: t.status === 'approved' ? '—' : t.status === 'ready' ? giver : doer, red: false }, { k: 'Subsidiary', v: page.sub?.name ?? '—', red: false },
      { k: 'Due', v: t.dueOn ? `${shortDay(t.dueOn)}${late ? ` · ${doc.stand.late}d overdue` : ''}` : '—', red: late }, { k: 'Task', v: page.project.title, red: false },
    ],
    banner, kind: doc.act === 'ok' ? 'approver' : mine || TAKES[doc.act] ? 'doer' : 'none', stripHead: 'Workflow',
    strip: doc.stages.map((g, i) => ({ idx: i, mark: g.at === 'done' ? '✓' : String(i + 1), name: g.name, who: page.me && g.staff === page.me ? 'You' : firstOf(g.who), state: g.at === 'done' ? 'done' : g.at === 'next' ? 'later' : g.late ? 'late' : 'cur' })),
    stage: sent.name,
    fields: sent.form.length ? sent.form.map(f => {
      const value = (work.vals[f.label] ?? (f.type === 'Multi-select' ? [] : '')) as FlowValue
      const edit = mine && f.type !== 'Table'
      const shown = says(f)
      return { id: `0:${f.label}`, label: f.label, type: f.type, req: true, edit, value, options: choiceOptions(f, lists, value), ...shownOf(work, f.label, value, edit, shown), ...(shown.empty ? { empty: shown.empty } : {}) }
    }) : [noteField(work, mine), ...givenField(work)],
    fill: mine ? fill : null, mine, take: TAKES[doc.act] ?? [], missing: mine ? missing : [], submit: mine ? `Send to ${giver}` : null, decide: doc.act === 'ok', delivery: null, nudge: null,
    nextLine: doc.act === 'ok' ? `${doer} is told either way` : '', doer, approvers: [giver], pick: null, done: t.status === 'approved',
  }
}

/** The fields still empty, as the toast names them ("Fill in Caption, Post date") — a table on a computer. */
export function missingWords(v: Pick<TaskScreenView, 'missing' | 'fields'>): { ids: string[]; text: string } | null {
  if (!v.missing.length) return null
  const far = v.missing.filter(m => v.fields.some(f => f.id === m.id && f.type === 'Table'))
  const names = (list: typeof far) => list.map(m => m.label).join(', ')
  const near = v.missing.filter(m => !far.includes(m))
  return { ids: v.missing.map(m => m.id), text: [near.length ? `Fill in ${names(near)}` : '', far.length ? `Fill in ${names(far)} on a computer` : ''].filter(Boolean).join(' · ') }
}

/** A field's value as `saveMktWork` takes it: words, a tick, picks — an emptied one as null (only what changed is sent). */
export function workValue(v: FlowValue): string | boolean | string[] | null {
  if (Array.isArray(v)) return v.length ? v : null
  if (typeof v === 'boolean') return v
  return v.trim() ? v : null
}

/** The label a field is saved by (`{stage}:{label}` → label). */
export const labelOf = (fieldId: string) => fieldId.slice(fieldId.indexOf(':') + 1)
