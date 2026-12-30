// The Work List (Marketing View v2, 2026-12-26 — note 05; the prototype's `TotalTask`): everything Marketing is doing, of
// everybody, in one list — a task at the stage it is on, each sub-task by itself, every minutes, every campaign (note 10) —
// with the audit trail a row shows beside the pointer. One row type for all, made on the server; the page searches and sorts
// it. Pure.

import type { IconName } from '@/components/mkt/frame/icons'
import { everybody, indexBoard, isSeries, shortDay, stillWith, waitsNow, type MktBoard, type MktPerson, type MktProject, type MktStage, type MktSubtask } from './board'
import { PIC_ID } from './flow'
import { campDays, campFinds, campHref, campLength, campStand, daysWords, giveOf, kindOf, offersOf, type CampRow } from './campaigns'
import type { MinutesRow } from './minutes-list'
import { ownTask } from './projects'
import { nextDue } from './recur'
import { calledName, personHue } from './shell'
import { heldTo, standOf, subtaskStand, taskStand, type Lane, type Stand, type StandLook } from './stand'
import { officeTime } from '../office-time'

export type WorkTab = 'all' | 'task' | 'min' | 'camp'
export type WorkSort = 'co' | 'code' | 'name' | 'who' | 'charge' | 'rank' | 'due'

/** One line of a row's audit trail. */
export interface WorkStep {
  name: string
  who: string
  when: string
  at: 'done' | 'now' | 'next'
  /** Past its day: the line says by how much. */
  late?: boolean
  /** Sent back: what has to change. */
  why?: string
}

/** One line of what a campaign is, at a glance: its sign, its words, whose it is, a day or a figure. */
export interface GistLine {
  icon: IconName | null
  /** Where a task made for it stands, in the sign's place. */
  sign: StandLook | null
  part: number
  name: string
  who: string
  when: string
}

export interface WorkRow {
  key: string
  kind: 'task' | 'part' | 'min' | 'camp'
  code: string
  name: string
  href: string
  /** Whose it is; none: Marketing's own (minutes). */
  co: { code: string; name: string } | null
  who: string
  /** Who is in charge of its task, by name and by their ids; '' for nobody (2026-12-31). */
  charge: string
  leads: string[]
  stand: Stand
  /** The day it is sorted by ('' for none) and how it reads: the one whoever has it is held to — the plan's is `stand`'s. */
  due: string
  day: string
  /** Minutes linked to it, in words. */
  minutes: string | null
  /** The campaigns it is for, by name. */
  campaigns: string | null
  steps: WorkStep[]
  /** A campaign's: its first day, what it is at a glance, its pictures. */
  camp: { from: string; gist: GistLine[]; pics: string[] } | null
  /** Minutes': what was decided, and who does what. */
  gist: GistLine[]
  /** Minutes': the tasks they are linked to; written on a project's page, they are that project's own. */
  linked: string[]
  intake: boolean
  /** What the search looks through, in lower case. */
  find: string
  /** What a right click changes: the task and its stage now, or the sub-task; who has it. */
  task: string
  /** The product project or the series it is one of: deleted, that takes it along. */
  under: string | null
  idx: number
  part: string | null
  staff: string | null
  /** Whoever gave a sub-task: it is never passed to them. */
  giver: string | null
  /** `lead`: say who is in charge of it. */
  may: { pass: boolean; remove: boolean; lead?: boolean }
}

/** Somebody on Marketing's team, as every list to choose from offers them. */
export interface MktMate {
  id: string
  name: string
  hue: number
  /** How many tasks they have in hand. */
  load: number
  /** Without one they press nothing themselves — a manager does for them — and nobody can nudge them. */
  login: boolean
  /** They work here no more: named beside what was theirs, never to choose. */
  left?: true
}

export interface WorkViewer {
  me: string | null
  /** Marketing · Manage. */
  manage: boolean
  /** Marketing · Create or Edit: what they made themselves is theirs to delete, what they gave out theirs to take back. */
  own: boolean
}

export const calledBy = (p: MktPerson | undefined) => (p ? calledName(p.first || p.full) : '')
/** …beside what is still theirs to do: "Jonas (left)". */
export const heldBy = (p: MktPerson | undefined) => stillWith(calledBy(p), p)
/** "16 Dec, 4:00 pm", on the office's clock. */
export const stampWords = (at: string) => officeTime(at).format('D MMM, h:mm a')
const dayAt = (at: string) => officeTime(at).format('YYYY-MM-DD')
/** "3 tasks" · "1 task" · "Free". */
export const loadWords = (n: number) => (n ? `${n} task${n === 1 ? '' : 's'}` : 'Free')
const NO_LOGIN = 'No login'
/** What a list to choose from says of somebody: what they have in hand, and that they have no login — nothing given to them reaches
 * them by itself (the user, 27 Dec 2026: "没有 login 的人写 No login，现在只写 Free"). They can be chosen all the same. */
export const mateNote = (m: Pick<MktMate, 'load' | 'login'>) => (m.login ? loadWords(m.load) : m.load ? `${loadWords(m.load)} · ${NO_LOGIN}` : NO_LOGIN)
/** …where a list says nothing of what they have in hand. */
export const loginNote = (m: Pick<MktMate, 'login'>) => (m.login ? undefined : NO_LOGIN)

const IN_HAND: readonly Lane[] = ['new', 'todo', 'way', 'back']
const inHand = (s: Stand) => IN_HAND.includes(s.lane)

/** Marketing's team by name, each with what they have in hand: the stages and sub-tasks out with them, none that waits for a yes. */
export function mktMates(board: MktBoard): MktMate[] {
  const now = new Date(0)
  const ix = indexBoard(board)
  const load = new Map<string, number>()
  const add = (id: string | null) => { if (id) load.set(id, (load.get(id) ?? 0) + 1) }
  const open = new Map(board.projects.filter(p => p.status === 'active' && !isSeries(p)).map(p => [p.id, p]))
  for (const p of open.values()) {
    const s = ix.stagesOf(p.id).find(x => x.idx === p.cur)
    if (s && inHand(taskStand(p, [s], now))) add(s.owner)
  }
  for (const t of board.subtasks) if (open.has(t.project) && inHand(subtaskStand(t, now))) add(t.assignee)
  return board.team
    .map(p => ({ id: p.id, name: calledBy(p), hue: personHue(p.id), load: load.get(p.id) ?? 0, login: !!p.user }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Whoever has left and is named on the board, as a face beside what was theirs. */
export const goneMates = (board: Pick<MktBoard, 'gone'>): MktMate[] =>
  (board.gone ?? []).map(p => ({ id: p.id, name: calledBy(p), hue: personHue(p.id), load: 0, login: false, ...(p.left === undefined ? {} : { left: true }) }))

export const taskHref = (code: string) => `/marketing/projects/${encodeURIComponent(code)}`
/** A sub-task's ID is its task's with -S1, -S2 …: the two of them; null for anything else. */
export const partOf = (key: string): { task: string; part: string } | null => {
  const m = /^(.+)-S\d{1,4}$/i.exec(key.trim())
  return m && { task: m[1], part: m[0] }
}

export function workRows(board: MktBoard, minutes: readonly MinutesRow[], viewer: WorkViewer, now: Date, camps: readonly CampRow[] = []): WorkRow[] {
  const ix = indexBoard(board)
  const first = (id: string | null | undefined) => calledBy(ix.person(id)) || '–'
  const has = (id: string | null | undefined) => heldBy(ix.person(id)) || '–'
  /** Whose it is while it is open; handed in, and only somebody who has left could say yes: them too. */
  const open = (doer: string | null, waits: readonly string[]) => {
    const gone = waits.length && waits.every(id => id !== PIC_ID && ix.person(id)?.left !== undefined) ? waits[0] : null
    return gone && gone !== doer ? `${has(doer)} → ${has(gone)}` : has(doer)
  }
  const byLogin = new Map(everybody(board).flatMap(p => (p.user ? [[p.user, calledBy(p)]] : [])))
  const co = (sub: string) => {
    const s = ix.sub(sub)
    return s ? { code: s.code, name: s.name } : null
  }
  const written = new Map<string, number>()
  for (const m of minutes) for (const t of m.tasks) written.set(t.id, (written.get(t.id) ?? 0) + 1)
  const minutesOf = (p: MktProject) => {
    const n = (written.get(p.id) ?? 0) + (p.series ? written.get(p.series) ?? 0 : 0)
    return n ? (n === 1 ? 'Minutes linked' : `${n} minutes linked`) : null
  }
  const campsOf = (id: string) => camps.filter(c => c.tasks.includes(id) || c.minutes.includes(id)).map(c => c.name).join(', ') || null
  type Own = 'camp' | 'gist' | 'linked' | 'intake' | 'charge' | 'leads'
  const made = (r: Omit<WorkRow, 'find' | 'campaigns' | Own> & Partial<Pick<WorkRow, Own>>, more = ''): WorkRow => ({
    ...r, camp: r.camp ?? null, gist: r.gist ?? [], linked: r.linked ?? [], intake: r.intake ?? false, charge: r.charge ?? '', leads: r.leads ?? [], campaigns: r.camp ? null : campsOf(r.key), find: [r.name, r.code, r.co?.name ?? 'Marketing', r.co?.code, r.who, r.charge ?? '', r.stand.says, r.stand.own.says, more].join(' ').toLowerCase(),
  })

  const leadOf = (p: MktProject) => ({ leads: p.inCharge ?? [], charge: (p.inCharge ?? []).map(has).join(', ') })

  // A series is its runs; with none open its own row leads to it. What was cancelled is nobody's work.
  const running = new Set(board.projects.flatMap(p => (p.series && p.status !== 'done' && p.status !== 'cancelled' ? [p.series] : [])))
  const shown = board.projects.filter(p => p.status !== 'cancelled' && !(isSeries(p) && (p.status === 'done' || running.has(p.id))))
  const on = new Map(shown.map(p => [p.id, p]))

  const tasks = shown.map((p): WorkRow => {
    const stages = ix.stagesOf(p.id)
    const stand = taskStand(p, stages, now)
    const s = stages.find(x => x.idx === p.cur)
    const done = stand.lane === 'done'
    const doer = done ? stages.at(-1)?.owner ?? p.owner : s && p.status === 'active' ? s.owner : p.owner
    const next = isSeries(p) && p.recur ? nextDue(p.recur, board.today, new Set(board.projects.flatMap(x => (x.series === p.id && x.run ? [x.run] : [])))) : null
    const theirs = viewer.manage || (viewer.own && ownTask(p, viewer.me))
    const due = done ? (p.doneAt ? dayAt(p.doneAt) : p.dueOn) : next ?? (s && p.status === 'active' && !isSeries(p) ? heldTo(s) : p.dueOn)
    return made({
      ...leadOf(p), key: p.id, kind: 'task', code: p.trackId, name: p.title, href: taskHref(p.trackId), co: co(p.sub), who: done ? first(doer) : open(doer, s && p.status === 'active' ? waitsNow(s) : []), stand,
      due: due ?? '', day: due ? shortDay(due) : '–', minutes: minutesOf(p), steps: taskSteps(p, stages, stand, first, has),
      task: p.id, under: p.parent ?? p.series, idx: p.cur, part: null, staff: s?.owner ?? null, giver: null,
      may: { pass: !!s && (viewer.manage || (viewer.own && !!viewer.me && s.owner === viewer.me)) && p.status === 'active' && !isSeries(p) && inHand(stand), remove: theirs, lead: theirs && !done && p.kind !== 'product' },
    })
  })
  const parts = board.subtasks.flatMap((t): WorkRow[] => {
    const p = on.get(t.project)
    if (!p) return []
    const giver = ix.stagesOf(p.id).find(x => x.idx === t.stage)?.owner ?? null
    const stand = subtaskStand(t, now)
    const over = stand.lane === 'done' ? t.okAt ?? t.sentAt : null
    const due = over ? dayAt(over) : heldTo(t)
    const theirs = viewer.manage || (viewer.own && !!viewer.me && giver === viewer.me)
    return [made({
      ...leadOf(p), key: t.id, kind: 'part', code: t.code, name: t.title, href: taskHref(t.code), co: co(p.sub), who: stand.lane === 'done' ? first(t.assignee) : open(t.assignee, t.status === 'ready' && giver ? [giver] : []), stand,
      due: due ?? '', day: due ? shortDay(due) : '–', minutes: null, steps: partSteps(t, stand, first, has, byLogin.get(t.by ?? '') ?? '', giver),
      task: p.id, under: p.parent ?? p.series, idx: t.stage, part: t.id, staff: t.assignee, giver,
      may: { pass: theirs && inHand(stand), remove: theirs && stand.lane !== 'done' },
    }, p.title)]
  })
  const written_ = minutes.map((m): WorkRow => {
    // Done once they are done with (note 05); a project's own wait for their PIC there.
    const lane: Lane = m.tone === 'done' ? 'done' : m.tone === 'red' ? 'back' : m.tone === 'waiting' ? 'ok' : 'way'
    return made({
      key: m.id, kind: 'min', code: m.code, name: m.title, href: m.href, co: null, who: calledName(m.by) || '–', stand: standOf({ lane, part: 0.5 }, now), linked: m.tasks.map(t => t.id), intake: m.intake,
      gist: [
        ...m.decided.map((name): GistLine => ({ icon: null, sign: standOf({ lane: 'done', part: 1 }, now), part: 100, name, who: '', when: '' })),
        ...m.acts.map((a): GistLine => ({ icon: 'task', sign: null, part: 0, name: a.what, who: a.who, when: a.due ? shortDay(a.due) : '' })),
      ],
      due: m.day, day: m.day ? shortDay(m.day) : '–', minutes: null, steps: [], task: m.intake ? m.of : '', under: null, idx: 0, part: null, staff: null, giver: null, may: { pass: false, remove: m.mine && viewer.own },
    }, m.find)
  })
  const at = new Map(tasks.map(r => [r.key, r]))
  const deals = camps.map((c): WorkRow => {
    const stand = campStand(c, board.today)
    return made({
      key: c.id, kind: 'camp', code: c.code, name: c.name, href: campHref(c.code), co: c.co, who: c.by || '–', stand, due: board.today < c.from ? c.from : c.until, day: campDays(c), minutes: null, steps: [],
      camp: { from: c.from, gist: campGist(c, c.tasks.flatMap(id => at.get(id) ?? [])), pics: c.pics },
      task: '', under: null, idx: 0, part: null, staff: null, giver: null, may: { pass: false, remove: c.mine && viewer.own },
    }, campFinds(c))
  })
  // A task, then what it was split into: they stand together while nothing else tells them apart.
  const split = new Map<string, WorkRow[]>()
  for (const r of parts) split.set(r.task, [...(split.get(r.task) ?? []), r])
  return [...tasks.flatMap(r => [r, ...(split.get(r.task) ?? [])]), ...written_, ...deals]
}

/** A campaign at a glance: how long, what about, on what, what the customer gets, what is being done for it. */
function campGist(c: CampRow, made: readonly WorkRow[]): GistLine[] {
  const line = (icon: IconName, name: string, when = ''): GistLine => ({ icon, sign: null, part: 0, name, who: '', when })
  const more = (n: number, shown: number) => (n > shown ? `+${n - shown}` : '')
  const goods = c.products.map(p => p.name)
  const offers = offersOf(c)
  return [
    line('date', campDays(c), daysWords(campLength(c))),
    ...(c.theme ? [line(kindOf(c.kind).icon, c.theme)] : []),
    ...(goods.length ? [line('sofa', goods.slice(0, 3).join(', '), more(goods.length, 3))] : []),
    ...offers.slice(0, 4).map((o, i) => line(giveOf(o.kind).icon, o.text || giveOf(o.kind).name, o.kind === 'voucher' && o.value !== null ? `RM ${o.value.toLocaleString('en-MY')}` : i === 3 ? more(offers.length, 4) : '')),
    ...made.slice(0, 4).map((t): GistLine => ({ icon: null, sign: t.stand, part: t.stand.part, name: t.name, who: t.who, when: t.stand.lane === 'done' ? '' : t.day })),
  ]
}

type Named = (id: string | null) => string

/** Made, then stage by stage: what is done and when, where it is now, what is to come. */
function taskSteps(p: MktProject, stages: readonly MktStage[], stand: Stand, first: Named, has: Named): WorkStep[] {
  const run = p.status === 'active' && !isSeries(p)
  return [
    { name: 'Created', who: calledName(p.by ?? ''), when: p.createdAt ? stampWords(p.createdAt) : '', at: 'done' },
    ...stages.map((s): WorkStep => {
      const line = { name: s.name, who: s.owner ? has(s.owner) : '' }
      const day = s.dueOn ? shortDay(s.dueOn) : ''
      if (stand.lane === 'done' || s.status === 'done') return { ...line, who: s.owner ? first(s.owner) : '', when: s.doneAt ? stampWords(s.doneAt) : day, at: 'done' }
      if (!run || s.idx !== p.cur) return { ...line, when: day, at: 'next' }
      const own = heldTo(s)
      return { ...line, when: stand.late ? stand.says : own ? shortDay(own) : '', at: 'now', late: stand.late > 0, why: s.status === 'changes' ? s.changes?.reason : undefined }
    }),
  ]
}

/** A sub-task: given, delivered, reviewed by whoever gave it. */
function partSteps(t: MktSubtask, stand: Stand, first: Named, has: Named, by: string, giver: string | null): WorkStep[] {
  const own = heldTo(t)
  const day = own ? shortDay(own) : ''
  const now: Pick<WorkStep, 'when' | 'at' | 'late'> = { when: stand.late ? stand.says : day, at: 'now', late: stand.late > 0 }
  const sent = t.status === 'ready' || t.status === 'approved'
  return [
    { name: 'Created', who: by, when: t.createdAt ? stampWords(t.createdAt) : '', at: 'done' },
    { name: 'Delivery', who: (sent ? first : has)(t.assignee), ...(sent ? { when: t.sentAt ? stampWords(t.sentAt) : day, at: 'done' } : now) },
    { name: 'Review', who: (t.status === 'approved' ? first : has)(giver), ...(t.status === 'approved' ? { when: t.okAt ? stampWords(t.okAt) : '', at: 'done' } : sent ? now : { when: day, at: 'next' }) },
  ]
}

/** What goes when a row is deleted: a task with its sub-tasks and the minutes it starts from, a product project or a series with its
 * tasks. Minutes that stand on their own go by themselves. */
export const goesWith = (r: WorkRow, gone: WorkRow) =>
  (gone.part || gone.kind === 'camp' || gone.kind === 'min' ? r.key === gone.key : (r.kind !== 'min' || r.intake) && r.kind !== 'camp' && (r.task === gone.task || r.under === gone.task))

/** The tab a row stands under, beside All. */
export const TAB_OF: Record<WorkRow['kind'], WorkTab> = { task: 'task', part: 'task', min: 'min', camp: 'camp' }

/** What the tab and the words typed leave. */
export function findWork(rows: readonly WorkRow[], tab: WorkTab, q: string): WorkRow[] {
  const words = q.trim().toLowerCase()
  return rows.filter(r => (tab === 'all' || TAB_OF[r.kind] === tab) && (!words || r.find.includes(words)))
}

/** By the head pressed; what nobody is in charge of goes last, either way. By the day, what is done goes last, the latest of it first; campaigns by themselves go by the day they start. */
export function sortWork(rows: readonly WorkRow[], by: WorkSort, down: boolean, tab: WorkTab = 'all'): WorkRow[] {
  const dir = down ? -1 : 1
  const day = (r: WorkRow) => (tab === 'camp' && r.camp ? r.camp.from : r.due) || '9999'
  const done = (r: WorkRow) => Number(r.stand.lane === 'done')
  const due = (a: WorkRow, b: WorkRow) => day(a).localeCompare(day(b))
  const key: Record<Exclude<WorkSort, 'due' | 'rank'>, (r: WorkRow) => string> = {
    co: r => r.co?.name ?? 'Marketing', code: r => r.code, name: r => r.name, who: r => r.who, charge: r => r.charge,
  }
  return [...rows].sort((a, b) => {
    if (by === 'charge' && !a.charge !== !b.charge) return a.charge ? -1 : 1
    if (by === 'due') return done(a) - done(b) || (done(a) ? b.due.localeCompare(a.due) : dir * due(a, b))
    return dir * (by === 'rank' ? a.stand.rank - b.stand.rank : key[by](a).localeCompare(key[by](b))) || done(a) - done(b) || due(a, b)
  })
}
