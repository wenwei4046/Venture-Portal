// One task on one page, one line from the first stage to the last (Marketing View v2, 2026-12-26 — note 06; the prototype's
// `Task`): where it stands, every stage with who, when, what it asks for or was given, its records in one line each and its
// sub-tasks — and what whoever looks may do on it now. A sub-task is a small task of its own: Delivery, then Review by
// whoever gave it. The database decides again whatever is pressed. Pure.

import { everybody, isSeries, shortDay, waitsNow, type MktProject, type MktStage } from './board'
import { ASSIGN_ID, backTarget, levelIds, levelWaits, NEXT_ID, PIC_ID, type ApprLevel } from './flow'
import { heldTo, standOf, subtaskStand, taskStand, type Stand } from './stand'
import { picApprover, picWaits, type MktTaskPage, type TaskEvent, type TaskStage, type TaskSubtask } from './task'
import type { FormField, StageWork } from './tasks'
import { PAUSED, startsAfter, UNPLANNED, whyNot, type WhyFacts } from './why'
import { calledBy, heldBy, stampWords, taskHref } from './work-list'

/** accept, start and do: its person's · ok: whose yes it waits for · wait: somebody else's yes · '': only to read. */
export type TaskAct = 'accept' | 'start' | 'do' | 'ok' | 'wait' | ''

export interface DocViewer {
  me: string | null
  /** Marketing · Edit: works what is theirs. */
  edit: boolean
  approve: boolean
  /** Marketing · Manage. */
  manage: boolean
  /** Seen as somebody: read only. */
  as?: { name: string; staff: string | null } | null
}

/** One record of a stage, or somebody who still has to say yes to it. */
export interface DocLine {
  key: string
  icon: 'inbox' | 'bell' | 'back' | 'stamp' | 'mup' | 'date' | 'swap' | 'text'
  /** Who did what — *Rachel approved v2* —, or who has to. The sign alone told nobody which it was (Loo, 28 Dec 2026). */
  says: string
  when: string
  /** What has to change, in their words. */
  why?: string
  look?: 'yes' | 'back' | 'now'
  /** A yes still to come: whose, by name alone; and its place, so a manager may ask somebody else. */
  who?: string
  seat?: { level: number; from: string; staff: string | null }
  /** The PIC's yes, on their link. */
  pic?: boolean
}

export interface DocSub {
  id: string
  code: string
  href: string
  name: string
  /** The field it is for. */
  field: string | null
  who: string
  when: string
  stand: Stand
}

export interface DocStage {
  idx: number
  name: string
  at: 'done' | 'now' | 'next'
  /** Its key in its template: a table's columns name the stage that fills them in. */
  sid: string | null
  who: string
  staff: string | null
  when: string
  late: boolean
  /** The day whoever has it is held to; before anybody has it, the plan's. */
  day: string | null
  /** The plan's day beside theirs, on the stage in hand. */
  plan: Pick<Stand, 'plan' | 'behind'> | null
  may: { pass: boolean; move: boolean }
  /** What it asks for, what was handed in, or its fields to fill in. */
  shows: 'asks' | 'gave' | 'fill'
  form: FormField[]
  work: StageWork
  log: DocLine[]
  subs: DocSub[]
  /** Why whoever looks can press nothing on it (why.ts): on the stage in hand, and on their own to come. */
  why?: string
}

export interface TaskDoc {
  /** Changes when what is typed belongs to another hand or version. */
  key: string
  project: string
  /** The sub-task it is; null: the task itself. */
  part: string | null
  code: string
  name: string
  brief: string
  /** When all of it is due, by the plan. */
  due: string
  /** The day it opens, while that has not come; '' once it is open. */
  opens: string
  stand: Stand
  /** The task a sub-task is of. */
  over: { name: string; href: string } | null
  /** The stage it is at; one past the last once it is done. */
  at: number
  act: TaskAct
  /** With whoever has to say yes. */
  sent: boolean
  /** Its minutes came back from the PIC: what they want changed. */
  asked: DocLine | null
  stages: DocStage[]
  /** The black button on the stage in hand; `pick`: the next stage's person is this one's to choose, from these. */
  go: { says: string; stamp: boolean; pick: string[] | null }
  /** Sent back, it goes to this stage; null: it stays. */
  back: string | null
  /** A part of it may be given to somebody else. */
  splits: boolean
  /** Whoever looks may nudge whoever has it: they wait for it, or manage. */
  rings: boolean
  /** Whose hands it is in, by their staff ids: whoever does the stage in hand, or whose yes it waits for — the PIC's is on their link. */
  has: string[]
}

export const NOBODY = 'Choose later'
/** Whose yes is asked, or will be. */
export const toApprove = (who: string) => (who === NOBODY ? 'Nobody to approve yet' : `${who} to approve`)

/** What a stage asks for by name: its fields but the words between them. */
export const askedOf = (form: readonly FormField[]) => form.filter(f => f.type !== 'Note')

/** What a stage that asks for nothing by name takes: each may be given to somebody else, as a field may (mig 20261231050000). */
export const STAGE_NOTE: FormField = { label: 'Note', type: 'Text' }
export const STAGE_FILE: FormField = { label: 'File', type: 'File' }
/** What of a stage may be given to somebody else by itself. */
export const partsToGive = (form: readonly FormField[]): readonly FormField[] => (askedOf(form).length ? askedOf(form) : [STAGE_NOTE, STAGE_FILE])

export type AskSign = 'text' | 'hash' | 'list' | 'date' | 'user' | 'file' | 'photo' | 'video' | 'link' | 'place' | 'tick' | 'table'
const SIGNS: Readonly<Record<FormField['type'], AskSign>> = {
  Text: 'text', Number: 'hash', Select: 'list', 'Multi-select': 'list', Date: 'date', Person: 'user', File: 'file', Checkbox: 'tick', Table: 'table', Note: 'text',
}
/** The sign of what is asked for: its kind — a file by what it holds; what its workflow says it takes, else what its name says
 * it will be; a text that is a link. */
export function askSign(f: Pick<FormField, 'type' | 'label' | 'ask'>, files: readonly { mime: string }[] = []): AskSign {
  if (f.type === 'File' && files.length) return files.every(x => x.mime.startsWith('image/')) ? 'photo' : files.every(x => x.mime.startsWith('video/')) ? 'video' : 'file'
  if (f.ask) return f.ask
  if (f.type === 'File') return /video|footage|reel/i.test(f.label) ? 'video' : /photo|image|artwork|poster|banner/i.test(f.label) ? 'photo' : 'file'
  return f.type === 'Text' && /\b(link|url)\b/i.test(f.label) ? 'link' : SIGNS[f.type]
}

type Names = (id: string | null | undefined) => string
/** Everybody on it by name — and beside what is still theirs to do: whoever has left says so. */
function namesOf(page: Pick<MktTaskPage, 'team' | 'gone'>): { did: Names; has: Names } {
  const all = new Map(everybody(page).map(p => [p.id, p]))
  return { did: id => calledBy(all.get(id ?? '')), has: id => heldBy(all.get(id ?? '')) }
}

const daysLate = (n: number) => `${n} day${n === 1 ? '' : 's'} late`

/** Everybody a level names, in its order: who each stands for now, and how it is written on the level. */
function seatsOf(level: ApprLevel): { from: string; staff: string | null; pic: boolean }[] {
  const seen = new Set<string>()
  return level.ids.flatMap(from => {
    const staff = from === NEXT_ID ? level.nextWho ?? null : from === PIC_ID || from === ASSIGN_ID ? null : from
    const key = staff ?? from
    if (seen.has(key)) return []
    seen.add(key)
    return [{ from, staff, pic: from === PIC_ID }]
  })
}

/** Who still has to say yes to a stage, in their order: the level now is waiting, those after it come later. */
function yesesToCome(page: MktTaskPage, s: TaskStage, sent: boolean, names: Names): DocLine[] {
  const from = sent ? s.apprIdx : 0
  return s.levels.flatMap((level, k): DocLine[] => {
    if (k < from) return []
    const now = sent && k === from
    const out = now ? levelWaits(level, s.apprOk) : levelIds(level)
    const both = s.appr.some(a => a.kind === 'pic' && a.all)
    const seats = seatsOf(level).filter(x => !now || out.includes(x.pic ? PIC_ID : x.staff ?? x.from))
    return seats.map((x, n) => {
      const who = x.pic ? picApprover(page.project, page.sub, both, now ? s.picOk : null) : x.staff ? names(x.staff) || 'Somebody' : x.from === NEXT_ID ? 'Next stage' : NOBODY
      return {
        key: `yes${k}${x.from}`, icon: 'stamp', ...(n && level.rule === 'any' ? { who: `or ${who}`, says: `or ${who}` } : { who, says: toApprove(who) }), when: '',
        ...(now ? { look: 'now' as const } : {}), ...(x.pic ? { pic: true } : { seat: { level: k, from: x.from, staff: x.staff } }),
      }
    })
  })
}

/** `sent`: a version, to whoever has to say yes; `moved`: from what to what. */
const LINES: Readonly<Record<string, { icon: DocLine['icon']; did: string; look?: DocLine['look']; moved?: true; sent?: true }>> = {
  accepted: { icon: 'inbox', did: 'accepted' },
  'filled in': { icon: 'text', did: 'filled it in' },
  submitted: { icon: 'mup', did: 'sent', sent: true },
  changes: { icon: 'back', did: 'asked for changes', look: 'back' },
  'pic changes': { icon: 'back', did: 'asked for changes', look: 'back' },
  approved: { icon: 'stamp', did: 'approved', look: 'yes' },
  'pic approved': { icon: 'stamp', did: 'approved', look: 'yes' },
  reassigned: { icon: 'swap', did: 'passed it on,', moved: true },
  replaced: { icon: 'swap', did: 'passed it on,', moved: true },
  moved: { icon: 'date', did: 'moved it,', moved: true },
  'moved back': { icon: 'date', did: 'moved it,', moved: true },
  nudged: { icon: 'bell', did: 'nudged' },
  'subtask accepted': { icon: 'inbox', did: 'accepted' },
  delivered: { icon: 'mup', did: 'sent', sent: true },
  'delivery returned': { icon: 'back', did: 'asked for changes', look: 'back' },
  'delivery approved': { icon: 'stamp', did: 'approved', look: 'yes' },
  'subtask reassigned': { icon: 'swap', did: 'passed it on,', moved: true },
  'subtask moved': { icon: 'date', did: 'moved it,', moved: true },
}

/** A day moved, and moved back by the same hand next: nothing changed, and nothing is said of it (Loo, 28 Dec 2026: a day moved and undone left
 * three lines). The audit trail keeps every one. */
function settled(events: readonly TaskEvent[]): TaskEvent[] {
  const out: TaskEvent[] = []
  for (const e of events) {
    const was = LINES[e.action]?.icon === 'date' ? out.findLast(x => LINES[x.action]?.icon === 'date') : undefined
    const [from, to] = (e.fromTo ?? '').split(' → ')
    if (was && was.actor === e.actor && was.fromTo === `${to} → ${from}`) out.splice(out.indexOf(was), 1)
    else out.push(e)
  }
  return out
}

/** What was done on a stage, oldest first; what was sent, only while the stage is in hand. */
function records(events: readonly TaskEvent[], now: boolean): DocLine[] {
  return settled(events).flatMap((e): DocLine[] => {
    const l = LINES[e.action]
    if (!l || (l.sent && !now)) return []
    const to = e.fromTo ?? ''
    return [{
      key: `e${e.id}`, icon: l.icon, when: stampWords(e.at),
      says: [e.actor, l.did, l.sent ? e.version ?? 'v1' : l.look === 'yes' ? e.version : '', l.sent && to ? `to ${to}` : l.moved || e.action === 'nudged' ? to : ''].filter(Boolean).join(' '),
      ...(e.reason && (l.look === 'back' || l.moved) ? { why: e.reason } : {}),
      ...(l.look ? { look: l.look } : {}),
    }]
  })
}

/** A part of a stage as its line says it. */
function subLine(t: TaskSubtask, now: Date, { did, has }: { did: Names; has: Names }): DocSub {
  const stand = subtaskStand(t, now)
  const day = heldTo(t)
  return {
    id: t.id, code: t.code, href: taskHref(t.code), name: t.title, field: t.field, who: (stand.lane === 'done' ? did : has)(t.assignee) || '–', stand,
    when: stand.lane === 'done' ? 'Done' : stand.late ? stand.says : day ? shortDay(day) : '–',
  }
}

const firstOf = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0]

type Handed = Pick<MktStage, 'levels' | 'owner' | 'mode' | 'cands'>
/** What handing a stage on is called, on its page and on its card: to the first of its approvals with somebody on it
 * (`asks`), to the next stage's person — `pick`: this one's to choose, from these, as far as they are on the team still (`team`);
 * none of them is: a manager chooses — or the end. */
export function handOn(cur: Handed, next: Handed | undefined, names: Names, pic: string | null | undefined, team: readonly { id: string }[]): { says: string; asks: boolean; pick: string[] | null } {
  const ask = cur.levels.map(seatsOf).find(l => l.some(x => x.staff || x.from !== NEXT_ID))
  const asks = ask?.map(x => (x.pic ? firstOf(pic) || 'the PIC' : x.staff ? names(x.staff) : 'the next stage')).join(' or ')
  const picks = !!next && next.mode === 'prev' && !next.owner
  const here = picks ? (next.cands ?? []).filter(id => team.some(p => p.id === id)) : []
  const pick = here.length ? here : null
  return {
    says: asks ? `Send to ${asks}` : !next ? 'Finish' : pick ? 'Pass to…' : picks ? 'Pass to a manager' : next.owner && next.owner !== cur.owner ? `Pass to ${names(next.owner)}` : 'Next',
    asks: !!asks, pick,
  }
}

/** Somebody waits for a task when it is theirs, when they are in charge of it, when what they handed in waits for a yes, or when a stage or a yes of theirs is
 * still to come — as `mkt_waits_on` has it. */
export const waitsOn = (p: Pick<MktProject, 'owner' | 'cur' | 'inCharge'>, stages: readonly Pick<MktStage, 'idx' | 'owner' | 'status' | 'levels' | 'apprIdx'>[], me: string): boolean =>
  p.owner === me || !!p.inCharge?.includes(me) || stages.some(s => s.idx >= p.cur && ((s.owner === me && (s.idx > p.cur || s.status === 'review'))
    || s.levels.some((l, k) => levelIds(l).includes(me) && (s.idx > p.cur || s.status !== 'review' || k > s.apprIdx))))

/** Who a stage or a yes waits for, as whyNot() asks. */
const waitedFor = (page: MktTaskPage, names: Names, ids: readonly string[], pic = ''): WhyFacts['who'] =>
  ids.map(id => (id === PIC_ID ? { name: pic, login: true } : { name: names(id) || 'Somebody', login: !!page.team.find(x => x.id === id)?.user }))
/** The PIC whose yes is still to come, or the two of them, by their first names. */
function picsLeft(page: MktTaskPage, s: TaskStage): string {
  const all = s.appr.some(a => a.kind === 'pic' && a.all)
  const [one, two] = [firstOf(page.project.pic || page.sub?.pic), firstOf(page.project.pic2)]
  const left = all ? [s.picOk?.['1'] ? '' : one, s.picOk?.['2'] ? '' : two] : [one, two]
  return `${left.filter(Boolean).join(all ? ' and ' : ' or ') || 'the PIC'} (PIC)`
}
/** Before its first stage may begin: what it waits for. */
function beforeIt(page: MktTaskPage): string {
  const p = page.project
  if (isSeries(p) || p.status === 'cancelled') return ''
  if (p.picMinutes && picWaits(p.picMinutes)) return p.picMinutes.status === 'waiting_pic' ? `With ${firstOf(p.picMinutes.pic) || 'the PIC'} (PIC) to approve` : startsAfter('the minutes')
  return p.status === 'planning' ? UNPLANNED : ''
}

/** A stage's work is open to be done: its task running, its day come. */
const running = (page: MktTaskPage) => {
  const p = page.project
  return p.status === 'active' && !isSeries(p) && !(p.startsOn && page.today && p.startsOn > page.today)
}
/** The day it opens, while that has not come; '' for one open already, or a pattern. */
const opensOn = (page: MktTaskPage) => (page.project.status === 'active' && !isSeries(page.project) && !running(page) ? page.project.startsOn ?? '' : '')

export function taskDoc(page: MktTaskPage, v: DocViewer, now: Date): TaskDoc {
  const { project: p, stages } = page
  const names = namesOf(page)
  const opens = opensOn(page)
  const stand = opens ? standOf({ lane: 'off', says: 'Scheduled' }, now) : taskStand(p, stages, now)
  const done = p.status === 'done'
  // Before its stages run — its minutes with the PIC, its plan still to come — and a pattern: none is on.
  const before = isSeries(p) || picWaits(p.picMinutes) || p.status === 'planning'
  const at = done ? stages.length : before ? -1 : Math.min(p.cur, stages.length - 1)
  const cur = stages[at]
  const open = running(page) && !!cur && !before
  const sent = !!cur && !before && cur.status === 'review'
  const mine = open && !!v.me && cur.owner === v.me && v.edit
  const act: TaskAct = !open ? ''
    : sent ? (v.approve && !!v.me && waitsNow(cur).includes(v.me) ? 'ok' : 'wait')
    : !mine ? ''
    : cur.status === 'todo' ? 'accept' : cur.status === 'accepted' && !cur.startedAt ? 'start' : 'do'
  const owns = v.manage || (v.edit && !!v.me && p.owner === v.me)
  const waits = sent ? waitsNow(cur) : cur?.owner ? [cur.owner] : []
  const looks = v.as ? v.as.staff : v.me
  const why = act && act !== 'wait' ? '' : whyNot({
    // A run before its day has nothing to wait for: the page says itself when it opens.
    still: p.status === 'paused' ? PAUSED : '',
    as: looks && waits.includes(looks) ? v.as?.name : null, mine: !!looks && waits.includes(looks), every: cur?.levels[cur.apprIdx]?.rule === 'all',
    next: !open ? null : sent ? 'yes' : cur.status === 'todo' ? 'accept' : cur.status === 'accepted' && !cur.startedAt ? 'start' : 'work',
    who: waitedFor(page, names.has, waits, sent ? picsLeft(page, cur) : ''),
  })

  const drawn = stages.map((s, i): DocStage => {
    const is = i < at || s.status === 'done' ? 'done' : i === at ? 'now' : 'next'
    const on = is === 'now'
    const free = is !== 'done' && !(on && sent)
    const late = on ? stand.late : 0
    const day = heldTo(s)
    const log = page.events.filter(e => e.stage === s.idx && !e.data?.subtask)
    const once = s.ver > 0 || log.some(e => e.action === 'submitted')
    return {
      idx: s.idx, name: s.name, at: is, sid: s.sid, who: names[is === 'done' ? 'did' : 'has'](s.owner) || (s.owner ? '–' : NOBODY), staff: s.owner,
      when: is === 'done' ? (s.doneAt ? stampWords(s.doneAt) : s.dueOn ? shortDay(s.dueOn) : '–') : late ? daysLate(late) : day ? shortDay(day) : `${s.sla} day${s.sla === 1 ? '' : 's'}`,
      late: late > 0, day, plan: on ? stand : null,
      may: {
        // Whoever has it passes it on, as a manager does anybody's (mkt_stage_reassign, mig 20261231060000).
        pass: free && (v.manage || (v.edit && !!v.me && s.owner === v.me)) && p.status === 'active' && !isSeries(p),
        move: free && owns && !!s.dueOn && !isSeries(p) && (p.status === 'active' || p.status === 'paused'),
      },
      shows: is === 'done' ? 'gave' : !on ? 'asks' : act === 'do' ? 'fill' : sent || (!act && once) ? 'gave' : 'asks',
      form: s.form, work: s.work,
      log: [...(is === 'next' ? [] : records(log, on)), ...(is === 'done' ? [] : yesesToCome(page, s, on && sent, names.has))],
      subs: is === 'next' ? [] : page.subtasks.filter(t => t.stage === s.idx).map(t => subLine(t, now, names)),
      why: on ? why : is !== 'next' ? '' : at < 0 ? (i ? '' : beforeIt(page)) : looks && s.owner === looks ? startsAfter(stages[i - 1].name) : '',
    }
  })

  const on = cur ? handOn(cur, stages[at + 1], names.has, p.pic || page.sub?.pic, page.team) : null
  const says = act === 'accept' || act === 'start' ? 'Start' : act === 'ok' ? 'Approve' : on?.says ?? 'Finish'
  const back = cur ? backTarget(cur.idx, cur.back) : 0
  const reply = p.picMinutes?.status === 'changes' ? p.picMinutes.reply : null
  const pic = `${reply?.name || p.picMinutes?.pic || 'The PIC'} (PIC)`
  return {
    key: `${p.id}:${at}:${cur?.status ?? p.status}:${cur?.ver ?? 0}`, project: p.id, part: null, code: p.trackId, name: p.title, brief: p.brief ?? '',
    due: isSeries(p) ? '' : lastDay(stages) ?? p.dueOn ?? '', opens, stand, over: null, at, act, sent, stages: drawn,
    asked: reply ? { key: 'pic', icon: 'back', look: 'back', says: `${pic} asked for changes`, when: reply.at ? stampWords(reply.at) : '', why: reply.reason } : null,
    go: { says, stamp: act === 'ok' || (act === 'do' && !!on?.asks), pick: act === 'do' ? on?.pick ?? null : null },
    back: cur && back !== cur.idx ? stages[back]?.name ?? null : null,
    splits: act === 'do' && (p.kind !== 'deliverable' || cur.split),
    rings: v.manage || (v.edit && !!v.me && waitsOn(p, stages, v.me)),
    has: open ? waits.filter(id => id !== PIC_ID) : [],
  }
}

/** When all of it is due: its last stage's day. */
const lastDay = (stages: readonly TaskStage[]) => stages.at(-1)?.dueOn ?? null

export function partDoc(page: MktTaskPage, t: TaskSubtask, v: DocViewer, now: Date): TaskDoc {
  const p = page.project
  const s = page.stages.find(x => x.idx === t.stage)
  const names = namesOf(page)
  const stand = subtaskStand(t, now)
  const at = t.status === 'approved' ? 2 : t.status === 'ready' ? 1 : 0
  const open = running(page) && !!s && p.cur === t.stage && (s.status === 'todo' || s.status === 'accepted' || s.status === 'changes')
  const mine = open && v.edit && !!v.me && t.assignee === v.me
  const giver = s?.owner ?? null
  const act: TaskAct = at === 1 ? (open && v.edit && !!v.me && giver === v.me ? 'ok' : 'wait')
    : at || !mine ? '' : t.status === 'todo' ? 'accept' : t.status === 'working' && !t.startedAt ? 'start' : 'do'
  const events = page.events.filter(e => e.data?.subtask === t.id)
  const free = open && !at && (v.manage || (v.edit && !!v.me && giver === v.me))
  const day = heldTo(t)
  const when = stand.late ? daysLate(stand.late) : day ? shortDay(day) : '–'
  const yes = events.filter(e => e.action === 'delivery approved').at(-1)
  const waits = [at === 1 ? giver : at ? null : t.assignee].filter((x): x is string => !!x)
  const looks = v.as ? v.as.staff : v.me
  const why = act && act !== 'wait' ? '' : whyNot({
    still: p.status === 'paused' ? PAUSED : '', as: looks && waits.includes(looks) ? v.as?.name : null, mine: !!looks && waits.includes(looks),
    next: !open || at === 2 ? null : at ? 'yes' : t.status === 'todo' ? 'accept' : t.status === 'working' && !t.startedAt ? 'start' : 'work',
    who: waitedFor(page, names.has, waits),
  })
  // It is filled in as its stage is: the columns of a table that stage fills in are this one's too.
  const base = { sid: s?.sid ?? null, late: false, day, plan: null, subs: [] }
  return {
    key: `${t.id}:${t.status}:${t.v}`, project: p.id, part: t.id, code: t.code, name: t.title, brief: '', due: t.dueOn ?? '', opens: '', stand,
    over: { name: p.title, href: taskHref(p.trackId) }, at, act, sent: at === 1, asked: null,
    stages: [
      {
        ...base, idx: 0, name: 'Delivery', at: at ? 'done' : 'now', who: names[at ? 'did' : 'has'](t.assignee) || '–', staff: t.assignee, when: at ? (t.sentAt ? stampWords(t.sentAt) : when) : when,
        late: !at && stand.late > 0, ...(at ? {} : { plan: stand }), may: { pass: free, move: free && !!t.dueOn }, shows: at ? 'gave' : act === 'do' ? 'fill' : !act && t.v > 0 ? 'gave' : 'asks',
        form: t.ask ? [t.ask] : [], work: t.work, log: records(events.filter(e => e.action !== 'delivery approved'), !at), why: at ? '' : why,
      },
      {
        ...base, idx: 1, name: 'Review', at: at === 2 ? 'done' : at ? 'now' : 'next', who: names[at === 2 ? 'did' : 'has'](giver) || '–', staff: giver,
        when: at === 2 ? (yes ? stampWords(yes.at) : '–') : when, late: at === 1 && stand.late > 0, ...(at === 1 ? { plan: stand } : {}), may: { pass: false, move: false }, shows: 'asks', form: [], work: t.work, log: yes ? records([yes], false) : [],
        why: at === 1 ? why : !at && looks && giver === looks ? startsAfter('Delivery') : '',
      },
    ],
    go: { says: act === 'ok' ? 'Approve' : act === 'do' ? `Pass to ${names.has(giver)}` : 'Start', stamp: act === 'ok', pick: null },
    back: null, splits: false, rings: open && (v.manage || (v.edit && !!v.me && (at ? t.assignee : giver) === v.me)), has: open && at < 2 ? waits : [],
  }
}
