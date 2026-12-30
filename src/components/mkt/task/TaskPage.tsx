'use client'

import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { changeMktSubtask, deleteMktProject, detachMktTaskFile, nudgeMkt, removeMktSubtask, setMktSeries } from '@/lib/marketing/actions'
import type { AdsPage } from '@/lib/marketing/ads'
import { isSeries, longDay, shortDay, type StageAt } from '@/lib/marketing/board'
import { calledName } from '@/lib/marketing/shell'
import { moveMktStage, undoMktMove } from '@/lib/marketing/calendar-actions'
import { campHref, kindOf, type CampRow } from '@/lib/marketing/campaigns'
import type { TaskBill } from '@/lib/marketing/bill-ties'
import type { TaskContent } from '@/lib/marketing/contents'
import { withHelp } from '@/lib/marketing/help'
import type { TaskFile } from '@/lib/marketing/library'
import type { MinutesPick } from '@/lib/marketing/minutes-list'
import type { OptionLists } from '@/lib/marketing/options'
import { linkPlace, postLinkOk, taskPosts } from '@/lib/marketing/posts'
import { ownTask } from '@/lib/marketing/projects'
import { markMktWork, reassignMktApprover, reassignMktStage, setMktInCharge, setMktTaskNotify } from '@/lib/marketing/task-actions'
import { extraColsOf, newFromHref, opensFrom, picWaits, seriesView, type MktTaskPage, type TaskViewer } from '@/lib/marketing/task'
import { partDoc, partsToGive, taskDoc, type DocLine, type DocStage } from '@/lib/marketing/task-doc'
import { behindDays, behindWords, heldTo } from '@/lib/marketing/stand'
import { PART_TOP } from '@/lib/marketing/talk'
import { picLinks } from '@/lib/marketing/task-links'
import { VIEW_ONLY } from '@/lib/marketing/why'
import { NOTE, fieldKey, missingWork, type FormField, type StageWork } from '@/lib/marketing/tasks'
import { goneMates, heldBy, mateNote, taskHref, type MktMate } from '@/lib/marketing/work-list'
import { fileRoute } from '@/lib/storage/browser'
import AdsReport from '../ads/AdsReport'
import ProjectSheet from '../audit/ProjectSheet'
import { useBillLink } from '../billing/useBillLink'
import { campList } from '../campaign/lists'
import { openNewCampaign } from '../campaign/open-new'
import { NO_CAMPS, useLinks } from '../campaign/useLinks'
import { openNewMinutes } from '../minutes/open-new'
import { minList, NO_MINUTES, useMinLinks } from '../minutes/useMinLinks'
import { useFrame } from '../frame/Bar'
import { CoNamed } from '../frame/CoMark'
import DayPick from '../frame/DayPick'
import { useDrop, useMenu, type DropItem, type DropList, type Pressed } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon, type IconName } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import MvPage from '../frame/Page'
import { original } from '../frame/saved'
import { useSay } from '../frame/Say'
import { typedLines } from '../frame/typed'
import { State } from '../frame/State'
import { useAgain } from '../frame/useAgain'
import HelpBand from '../help/HelpBand'
import { useHelp } from '../help/useHelp'
import Pick from '../library/Pick'
import { Marks, TalkAll, useTalk } from '../talk'
import Talk from '../talk/Talk'
import { GONE } from '../work/gone'
import Cheer from './Cheer'
import Fields from './Fields'
import { giveList, lineList } from './GiveSub'
import { handsOf } from './hands'
import { MarkingHost, type Marking } from './marks'
import Stage, { Mark, Record } from './Stage'
import TaskMinutes from './TaskMinutes'
import { teamList } from './team'
import { useMarks } from './useMarks'
import { UNSAVED, useWork } from './useWork'
import t from './page.module.css'

// One task on one page, one line from the first stage to the last (Marketing View v2, 2026-12-26 — note 06): what was handed
// in, who said yes and when, read without a click; the stage in hand, the only one that is filled in; accept, then start. A
// name and a day are buttons. A sub-task opens the same page: Delivery, then Review. What is seldom needed — its map, its
// log, who is told, Delete — stands behind the dots, and under a right click anywhere on the page.
// A manager may work for whoever has it (2026-12-27): the address says for whom (`?for=`), a band over the page does, and every button.

type Answered = { ok: true; page?: MktTaskPage | null } | { ok: false; reason: string }
/** After every day there is, as days are written. */
const JUST_NOW = '9'
/** Where the bar ends: a stage brought into view stands under it — and under the task's own line, where the page is open on another;
 * beside another page it scrolls by itself. */
const UNDER = 84
const UNDER_LINE = 124
const UNDER_NOTHING = 12
/** What an address leads to with `#now`: the stage in hand. A notice about where the task stands does. */
const NOW = 'now'
/** All of a task under one of its sub-tasks: to be read. What is done with it is done on its own page. */
const LOOKS: TaskViewer = { edit: false, approve: false, manage: false }
const begun = (w: StageWork) => !!w.notes.trim() || w.files.length > 0 || w.links.length > 0 || Object.keys(w.vals).length > 0
/** Where one writes an answer: a right click there has the page's list. */
const ANSWERS = '[data-part^="f:"]'
/** The runs of a series shown before the rest is asked for. */
const RUNS = 8

/** Open under its line on another page — a campaign's: that page scrolls, and is told what became of the task. `whole`: beside it,
 * on a paper of its own with its name and its day — the minutes'. */
export interface TaskInside {
  scroller: { readonly current: HTMLElement | null }
  whole?: boolean
  onPage: (next: MktTaskPage) => void
  /** Reads it again. */
  again: () => void
  /** Under one of its sub-tasks, by its ID: all of the task, with what it is linked to, and that one marked in it. */
  here?: string
}

interface TaskPageProps {
  initial: MktTaskPage
  /** The sub-task it is opened on, by its ID. */
  part?: string | null
  can: TaskViewer
  /** When it was read, by the server's clock: the first drawing is the same in the browser. */
  at: string
  mates: readonly MktMate[]
  /** Its files from the Library. */
  files: readonly TaskFile[]
  lists: OptionLists
  ads?: AdsPage | null
  /** The contents made for it. */
  contents?: readonly TaskContent[]
  /** Its minutes open with it. */
  minutes?: boolean
  /** Marketing's campaigns: the ones it is for, and those it may be linked to. */
  camps?: readonly CampRow[]
  /** Every meeting's minutes: the ones it is linked to, and those it may be. */
  mins?: readonly MinutesPick[]
  /** The line of the billing it is for, and those it may be: a manager's. */
  bill?: TaskBill | null
  inside?: TaskInside
}

/** With its comments (note 07): a sub-task's page has its own. */
export default function TaskPage(props: TaskPageProps) {
  return <Talk page={props.part ?? props.initial.project.trackId}><Page {...props} /></Talk>
}

function Page({ initial, part = null, can, at, mates, files, lists: firstLists, ads = null, contents = [], minutes: opens = false, camps = NO_CAMPS, mins = NO_MINUTES, bill = null, inside }: TaskPageProps) {
  const router = useRouter()
  const { came } = useFrame()
  const { choose } = useDrop()
  const { say, said } = useSay()
  const [page, setPage] = useState(initial)
  const [readAt, setReadAt] = useState(at)
  const [seen, setSeen] = useState(initial)
  if (seen !== initial) {
    setSeen(initial)
    setPage(initial)
    setReadAt(at)
  }
  // The last stage finished here: what its workflow plays then.
  const [cheer, setCheer] = useState(false)
  /** The task as a change left it: newer than anything typed before, unless it says when it was read. */
  const show = (next: MktTaskPage, when = JUST_NOW) => {
    if (next.project.finish && next.project.status === 'done' && page.project.status !== 'done') setCheer(true)
    setPage(next)
    setReadAt(when)
    inside?.onPage(next)
  }
  const [lists, setLists] = useState(firstLists)
  const [papers, setPapers] = useState(files)
  const [now, setNow] = useState(() => new Date(at))
  useEffect(() => {
    const beat = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(beat)
  }, [])

  // ── For whom ── Open on another page, a task is only one's own to work on: for somebody else it opens on its own.
  const { asked, go: helpAs } = useHelp()
  const helps = can.manage && can.edit
  const helping = (!inside && helps && asked && asked !== page.me && mates.find(m => m.id === asked)) || null
  const forWhom = helping ? ` for ${helping.name}` : ''
  const hands = useMemo(() => handsOf(helping?.id ?? null), [helping?.id])

  const p = page.project
  const sub = part ? page.subtasks.find(x => x.code === part) : undefined
  const doc = useMemo(() => {
    const who = helping?.id
    const viewer = who ? { me: who, edit: can.edit, approve: page.approveFor, manage: can.manage } : { me: page.me, edit: can.edit, approve: can.approve, manage: can.manage, as: can.as }
    const d = sub ? partDoc(page, sub, viewer, now) : taskDoc(page, viewer, now)
    // Under a part of it, the stage in hand shows what stands in it by now: that is what the part is for. A part shows what came along with it, before it is accepted too.
    const shown = (s: DocStage) => (s.at === 'now' && s.shows === 'asks' && s.idx === (sub ? 0 : s.idx) && begun(s.work) ? 'gave' as const : s.shows)
    if (inside?.here) return { ...d, stages: d.stages.map(s => ({ ...s, why: s.why === VIEW_ONLY ? '' : s.why, shows: shown(s) })) }
    if (sub) d.stages = d.stages.map(s => ({ ...s, shows: shown(s) }))
    // From a task to a part of it and back one goes on working for them.
    return !who ? d : {
      ...d, over: d.over && { ...d.over, href: withHelp(d.over.href, who) }, stages: d.stages.map(s => ({ ...s, subs: s.subs.map(u => ({ ...u, href: withHelp(u.href, who) })) })),
    }
  }, [page, sub, helping?.id, inside?.here, can.edit, can.approve, can.manage, can.as, now])
  const work = useWork({ doc, hands, at: readAt, onPage: show, say })
  const cur = doc.stages[doc.at]
  const next = doc.stages[doc.at + 1]
  const series = isSeries(p)
  const waits = picWaits(p.picMinutes)
  const today = page.today

  // ── Whom and what its words name ──
  const [marks, setMarks] = useMarks(page)
  const at_ = sub ? sub.stage : cur?.idx
  const marking = useMemo<Marking>(() => ({
    marks,
    ...(can.edit && at_ !== undefined ? {
      tell: (field, list) => void markMktWork(p.id, doc.part, at_, field, list).then(r => (r.ok ? setMarks(r.marks) : say(r.reason)), () => say('Nobody could be told. Please try again.')),
    } : {}),
  }), [marks, setMarks, can.edit, at_, p.id, doc.part, say])

  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [why, setWhy] = useState('')
  const [win, setWin] = useState<'minutes' | 'ads' | null>(opens && page.minutes && !waits ? 'minutes' : null)
  const [sheet, setSheet] = useState<'map' | 'audit' | null>(null)
  const whyBox = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (asking) whyBox.current?.focus({ preventScroll: true }) }, [asking])

  // What is typed and not kept yet lies over whatever the page is read with (useWork.ts).
  const reread = useAgain(() => busy || Object.keys(work.sending).length > 0, inside?.again)
  /** The stage the page shows: a step on it is for that one, whatever is in hand by the time it gets there. */
  const seenAt = (): StageAt | null => {
    const s = page.stages.find(x => x.idx === p.cur)
    return s ? { stage: s.idx, ver: s.ver, level: s.apprIdx } : null
  }

  /** Sends a change; the task comes back as it now stands. */
  const run = async (send: () => Promise<Answered>, done?: string) => {
    setBusy(true)
    const r = await send().catch(() => ({ ok: false as const, reason: UNSAVED }))
    setBusy(false)
    if (!r.ok) {
      say(r.reason)
      reread()
      return false
    }
    if (r.page) show(r.page)
    if (done) say(done)
    return true
  }
  /** Sent once what is typed is kept — the buttons are off from the press on, so a second press sends nothing more. */
  const runKept = async (send: () => Promise<Answered>, done?: string) => {
    setBusy(true)
    if (await work.flush()) await run(send, done)
    else setBusy(false)
  }

  // ── Where one stands on the page ──
  const scroller = useRef<HTMLDivElement>(null)
  const secs = useRef(new Map<number, HTMLElement>())
  const see = (i: number) => {
    const box = (inside?.scroller ?? scroller).current
    const el = secs.current.get(i)
    if (!box || !el) return
    const under = !inside ? UNDER : !inside.whole ? UNDER_LINE : box.matches('[data-mv-scroll]') ? UNDER : UNDER_NOTHING
    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' as const : 'smooth' as const
    // The first stage sits right under the task's name: that one starts at the top of the page.
    if (!i && !inside) return box.scrollTo?.({ top: 0, behavior })
    const a = el.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const k = b.height / box.offsetHeight || 1
    const y = (a.top - b.top) / k
    if (y >= under && y + a.height / k <= box.clientHeight - 12) return
    box.scrollTo?.({ top: box.scrollTop + y - under, behavior })
  }
  // Another hand, or another thing to do: the page goes to the stage it is at, and so does the focus its button had.
  const view = `${doc.key}:${doc.act}`
  const was = useRef(view)
  useEffect(() => {
    if (was.current === view) return
    was.current = view
    setAsking(false)
    setWhy('')
    see(doc.at)
    if (document.activeElement === document.body) secs.current.get(doc.at)?.focus({ preventScroll: true })
  }, [view, doc.at])

  // ── The buttons ──
  const send = (pick: string | null, at = seenAt()) => runKept(() => hands.send(doc, at, pick))
  const go = (e: SyntheticEvent<HTMLElement>) => {
    if (doc.act === 'accept' || doc.act === 'start') return void run(() => hands.start(doc, seenAt()))
    if (asking) return void run(() => hands.answer(doc, seenAt(), sub?.v ?? 0, why.trim()))
    if (doc.act === 'ok') return void run(() => hands.answer(doc, seenAt(), sub?.v ?? 0))
    const pick = doc.go.pick
    if (!pick) return void send(null)
    choose(e, { label: next?.name ?? 'Next', end: true, pick: v => void send(v), items: people(m => pick.includes(m.id)) })
  }
  const accept = () => void run(() => hands.accept(doc, seenAt()))
  const nudge = async () => {
    const r = await (doc.part ? nudgeMkt(p.id, doc.part) : nudgeMkt(p.id)).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) {
      reread()
      return say(r.reason)
    }
    const who = calledName(r.who)
    say(r.already ? `${who} was nudged within the hour` : `Nudged ${who}`)
  }
  const left = cur && doc.act === 'do' ? missingWork(cur.form, work.now, cur.sid) : []
  const out = cur?.subs.filter(u => u.stand.lane !== 'done') ?? []
  const clash = Object.keys(work.clash).map(label => (label === NOTE ? 'Note' : label))
  /** Why handing it on is grey: said beside the button — on a phone nothing can be pointed at (Loo, 28 Dec 2026). */
  const held = clash.length ? `${clash.join(', ')}: changed meanwhile` : left.length ? `Fill in ${left.join(', ')}` : out.length ? `${out.map(u => u.name).join(', ')}: not back yet` : Object.values(work.sending)[0] ?? ''

  // ── Pressed for somebody ──
  const acts = doc.act === 'do' || doc.act === 'ok' || doc.act === 'accept' || doc.act === 'start'
  /** It has become one's own: that is pressed as always. */
  const mineNow = !!helping && !!page.me && doc.has.includes(page.me)
  /** Whoever has it, for a manager to work for: their stage, their sub-task — and their yes, where that may be given for them. */
  const ways = !helps || acts || mineNow || (!doc.part && doc.sent && !page.approveFor) ? [] : mates.filter(m => m.id !== page.me && doc.has.includes(m.id))
  const helpWith = (who: string) => (inside ? router.push(withHelp(taskHref(doc.code), who)) : helpAs(who))
  /** Out of it — once what was typed for them is kept, as theirs. */
  const stop = async () => {
    setBusy(true)
    if (await work.flush()) helpAs(null)
    else if (clash.length) say(held)
    setBusy(false)
  }

  // ── Who, and by when ──
  /** Whoever gave a sub-task: it is never passed to them. */
  const giver = sub ? page.stages.find(s => s.idx === sub.stage)?.owner : null
  const people = (fits: (m: MktMate) => boolean = () => true): DropItem[] =>
    mates.filter(fits).map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: mateNote(m), off: !!doc.part && m.id === giver }))
  const nameOf = (id: string) => mates.find(m => m.id === id)?.name ?? 'Somebody'
  const whoList = (g: DocStage): DropList => ({
    label: 'Assignee', now: g.staff ?? '', items: people(), pick: v => {
      if (v === g.staff) return
      void run(() => (doc.part ? changeMktSubtask(doc.project, doc.part, { staff: v }) : reassignMktStage(doc.project, g.idx, v)), `${doc.part ? doc.name : g.name} → ${nameOf(v)}`)
    },
  })
  const pickWho = (g: DocStage) => (e: SyntheticEvent<HTMLElement>) => choose(e, whoList(g))
  const move = async (g: DocStage, day: string) => {
    if (!g.day || day === g.day) return
    if (doc.part) {
      const id = doc.part
      const from = g.day
      const to = (d: string, w: string) => changeMktSubtask(doc.project, id, { day: d, was: w })
      if (await run(() => to(day, from))) say(`Due ${shortDay(day)}`, () => void run(() => to(from, day)))
      return
    }
    setBusy(true)
    const r = await moveMktStage(doc.project, g.idx, day, g.day).catch(() => ({ ok: false as const, reason: UNSAVED }))
    setBusy(false)
    if (!r.ok) return say(r.reason)
    // The page itself comes new from the server; a task open inside another page is read by the browser, and has to be asked again.
    inside?.again()
    say(`${g.name}: due ${shortDay(day)}${r.later ? `, ${r.later} more moved` : ''}`, () => void undoMktMove(doc.project, r.event).then(x => { if (x.ok) inside?.again(); else say(x.reason) }))
  }
  const pickDue = (g: DocStage) => (e: SyntheticEvent<HTMLElement>) => {
    // A part is due on or before its stage.
    const over = doc.part ? page.stages.find(s => s.idx === sub?.stage) : null
    const last = over ? heldTo(over) : null
    choose(e, {
      label: 'Due', end: true,
      body: ({ close }) => <DayPick day={g.day} today={today} until={last && last > today ? last : last ? today : null} pick={d => { close(true); void move(g, d) }} />,
    })
  }

  // ── A part for somebody else ──
  /** A manager gives a part of a colleague's stage away for them, as they would: from the list of a right click, without working for them first. */
  const lends = !doc.splits && helps && !doc.part && !!cur?.staff && cur.staff !== page.me && !doc.sent && doc.has.length > 0
    && page.stages.some(s => s.idx === cur.idx && (s.status === 'accepted' || s.status === 'changes') && (p.kind !== 'deliverable' || s.split))
  const gives = doc.splits ? hands : handsOf(cur?.staff ?? null)
  const subList = (field: FormField | null, end = false): DropList => {
    const due = cur?.day && cur.day > today ? cur.day : today
    return giveList({
      draft: { name: '', who: null, due }, field: field?.label ?? null, icon: field ? 'user' : 'plus', mates, owner: cur?.staff ?? null, today, until: cur?.day ? due : null, end, says: `Create${forWhom}`,
      create: ({ who, name: typed, due: by }) => {
        const name = field?.label ?? typed.trim()
        if (who && cur) void runKept(() => gives.give(doc, cur.idx, { title: name, staff: who, due: by, field: field?.label ?? null }), `${name} → ${nameOf(who)}`)
      },
    })
  }

  // ── The campaigns it is for ──
  const links = useLinks(camps, say)
  const deals = doc.part ? [] : links.camps.filter(c => c.tasks.includes(p.id))
  const mayLink = !doc.part && (!!can.create || (can.edit && links.camps.some(c => c.co.code === page.sub?.code || c.tasks.includes(p.id))))
  const linkList = (): DropList => campList({
    camps: links.camps, co: page.sub?.code ?? null, own: true, today, has: id => deals.some(c => c.id === id), link: (c, on) => links.link(c, 'task', p.id, on),
    make: can.create ? () => openNewCampaign({ sub: p.sub, task: p.id }) : null,
  })

  // ── The minutes it is linked to: its own, which it started from, open over it ──
  const { minutes: notes, link: linkMin } = useMinLinks(mins, say)
  const own = [p.id, p.series].filter(Boolean)
  const linked = doc.part ? [] : notes.filter(m => m.tasks.includes(p.id) && !own.includes(m.of))
  const mayMin = !doc.part && !inside && (!!can.create || (can.edit && notes.length > 0))
  const minutesList = (): DropList => minList({
    minutes: notes, task: p.id, link: (m, on) => linkMin(m, { id: p.id, name: p.title }, on), make: can.create ? () => openNewMinutes({ task: { id: p.id, name: p.title } }) : null,
  })

  // ── The line of the billing it is for ──
  const billed = useBillLink(doc.part || inside ? null : bill, { id: p.id, co: page.sub?.code ?? '' }, say)

  // ── What can be done with the task: behind the dots, and with a right click ──
  const pics = picLinks(page, typeof window === 'undefined' ? '' : window.location.origin)
  const picList: DropList = {
    label: 'PIC link',
    items: pics.flatMap((x, i): DropItem[] => [
      { name: pics.length > 1 ? `Copy ${x.who}’s link` : 'Copy link', icon: 'link', gap: i > 0, do: () => void navigator.clipboard.writeText(x.url).then(() => say('Copied'), () => say(x.url)) },
      ...(x.wa ? [{ name: pics.length > 1 ? `WhatsApp ${x.who}` : 'WhatsApp', icon: 'out' as const, do: () => void window.open(x.wa as string, '_blank', 'noopener') }] : []),
    ]),
  }
  const owns = can.manage || ((can.create || can.edit) && ownTask(p, page.me))
  const open = p.status !== 'done' && p.status !== 'cancelled'
  const gone = goneMates(page)
  const told = (now: readonly string[]): DropList => teamList({ label: 'Notify when done', now, mates, gone, end: true, keep: to => void run(() => setMktTaskNotify(p.id, to)) })
  // Who is in charge of all of it, with a stage of it or without (Loo, 31 Dec 2026); a run's are its series'.
  const leads = doc.part || inside ? [] : p.inCharge ?? []
  const leadNames = leads.map(id => mates.find(m => m.id === id)?.name ?? (heldBy(page.gone?.find(x => x.id === id)) || 'Somebody')).join(', ')
  const mayLead = !doc.part && !inside && owns && open && p.kind !== 'product'
  const leadList = (now: readonly string[]): DropList => teamList({ label: 'In charge', now, mates, gone, keep: to => void run(() => setMktInCharge(p.id, to), p.series ? 'In charge of every run' : undefined) })
  const sure = (does: string, name: string, act: () => void, icon: IconName): DropItem => ({
    name: does, icon, gap: true,
    do: to => to({ label: does, end: true, items: [{ name: 'Keep', icon: 'x' }, { name: `${does} ${name}`, icon, do: act }] }),
  })
  const remove = async () => {
    const r = await deleteMktProject(p.id).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) return say(r.reason)
    // The Work List says so, and gives it back for six seconds.
    try { sessionStorage.setItem(GONE, JSON.stringify({ batch: r.batch, name: p.title })) } catch { /* a private window: no way back from here */ }
    router.replace('/marketing/projects')
  }
  const takeBack = async () => {
    if (doc.part && await run(() => removeMktSubtask(doc.project, doc.part as string))) router.replace(taskHref(p.trackId))
  }
  const turn = (to: 'pause' | 'resume' | 'end') => void run(() => setMktSeries(page.series?.id ?? p.id, to, p.id))
  const rule = seriesView(page, now)
  const [everyRun, setEveryRun] = useState(false)
  const planned = p.kind === 'deliverable' && (p.status === 'planning' || p.status === 'active')
  const items: DropItem[] = inside ? [] : doc.part ? (cur?.may.pass ? [{ ...sure('Take back', doc.name, () => void takeBack(), 'back'), gap: false }] : []) : [
    ...(can.create && opensFrom(p) ? [{ name: 'New Task from this', icon: 'plus' as const, href: newFromHref(p.trackId) }] : []),
    ...(mayMin ? [{ name: 'Link minutes', icon: 'link' as const, do: (to: (l: DropList) => void) => to({ ...minutesList(), end: true }) }] : []),
    ...(mayLink ? [{ name: 'Link campaign', icon: 'ads' as const, do: (to: (l: DropList) => void) => to({ ...linkList(), end: true }) }] : []),
    ...(billed.any ? [{ name: 'Link to a bill', icon: 'bill' as const, do: (to: (l: DropList) => void) => to({ ...billed.list(), end: true }) }] : []),
    ...(can.manage && planned ? [{ name: 'Assignment plan', icon: 'user' as const, href: `${taskHref(p.trackId)}?plan=1` }] : []),
    ...(owns && open ? [{ name: 'Notify when done', icon: 'bell' as const, note: p.notifyDone.length ? String(p.notifyDone.length) : undefined, do: (to: (l: DropList) => void) => to(told(p.notifyDone)) }] : []),
    ...(pics.length ? [{ name: 'PIC link', icon: 'link' as const, do: (to: (l: DropList) => void) => to({ ...picList, end: true }) }] : []),
    ...(ads ? [{ name: 'Ads report', icon: 'perf' as const, do: () => setWin('ads') }] : []),
    ...(can.manage && page.series && series && open ? [
      p.status === 'paused' ? { name: 'Resume', icon: 'play' as const, gap: true, do: () => turn('resume') } : { name: 'Pause', icon: 'clock' as const, gap: true, do: () => turn('pause') },
      sure('End', p.title, () => turn('end'), 'x'),
    ] : []),
    { name: 'Map', icon: 'track', gap: true, do: () => setSheet('map') },
    { name: 'Audit trail', icon: 'list', do: () => setSheet('audit') },
    ...(owns ? [sure('Delete', p.title, () => void remove(), 'trash')] : []),
  ]
  const article = useRef<HTMLElement>(null)
  const talk = useTalk()
  /** What can be done there, after *Comment*. */
  const ownList = (el: HTMLElement, { field: typed }: Pressed): { el: HTMLElement; list: DropList } | null => {
    const paper = el.closest<HTMLElement>('[data-paper]')
    const file = paper && papers.find(x => x.id === paper.dataset.paper)
    const box = el.closest<HTMLElement>('[data-field]')
    const field = box && (doc.splits || lends) && cur ? partsToGive(cur.form).find(x => x.label === box.dataset.field && !cur.subs.some(u => u.field === x.label && u.stand.lane !== 'done')) : undefined
    const row = el.closest<HTMLElement>('[data-sub]')
    const given = row && page.subtasks.find(x => x.id === row.dataset.sub)
    if (row && given && given.stage === cur?.idx && doc.has.length && !doc.sent && (can.manage || (can.edit && cur.staff === page.me)) && given.status !== 'ready' && given.status !== 'approved') {
      const to = people(m => m.id !== cur.staff)
      return { el: row, list: { label: given.title, items: [{ name: 'Assign sub-task', icon: 'user', do: next => next({
        label: 'Assignee', now: given.assignee ?? '', items: to, pick: v => { if (v !== given.assignee) void run(() => changeMktSubtask(p.id, given.id, { staff: v }), `${given.title} → ${nameOf(v)}`) },
      }) }] } }
    }
    const sec = el.closest<HTMLElement>('[data-stage]')
    const g = sec && doc.stages.find(s => s.idx === Number(sec.dataset.stage))
    /** All of the stage, or of the sub-task: to one person. */
    const whole: DropItem[] = g?.may.pass ? [{ name: doc.part ? 'Assign sub-task' : 'Assign stage', icon: 'user', do: to => to(whoList(g)) }] : []
    if (typed || (box && field)) {
      const part: DropItem[] = box && field ? [{ name: `Assign ${field.label}`, icon: 'user', do: to => to(subList(field)) }] : []
      return { el: box ?? sec ?? el, list: { label: field?.label ?? 'Field', items: [...(typed ? typedLines(typed, say) : []), ...[...part, ...whole].map((o, i) => (typed && !i ? { ...o, gap: true } : o))] } }
    }
    if (paper && file && can.edit) {
      return { el: paper, list: { label: file.name, items: [{ name: 'Take off the task', icon: 'x', do: () => void detachMktTaskFile(p.id, file.id).then(r => (r.ok ? setPapers(r.files) : say(r.reason)), () => say(UNSAVED)) }] } }
    }
    // Words that are written, and what opens beside the page: nothing of the task's own.
    if (el.closest('input, textarea, a[target]')) return null
    const all = [...whole, ...items.map((o, i) => (whole.length && !i ? { ...o, gap: true } : o))]
    return article.current && all.length ? { el: article.current, list: { label: 'Task', items: all } } : null
  }
  const menu = useMenu((el, at) => talk.menu(el, at, ownList(el, at)), { words: true, fields: ANSWERS })

  /** An approver may be changed by a manager; the PIC's line opens their link. */
  const lineOf = (g: DocStage) => (l: DocLine) => {
    if (l.pic) return pics.length ? (e: SyntheticEvent<HTMLElement>) => choose(e, picList) : null
    const seat = l.seat
    if (!seat || !can.manage || p.status !== 'active' || series) return null
    return (e: SyntheticEvent<HTMLElement>) => choose(e, {
      label: 'Approver', now: seat.staff ?? '', items: people(),
      pick: v => { if (v !== seat.staff) void run(() => reassignMktApprover(p.id, g.idx, seat.level, seat.from, v), `${g.name}: ${nameOf(v)} approves`) },
    })
  }

  // ── A post's day: posted, once its task is done, with its link ──
  const posts = useMemo(() => new Map(taskPosts(page, can.manage).map(x => [x.key, x])), [page, can.manage])
  const after = (g: DocStage, field: FormField): ReactNode => {
    const post = doc.part ? undefined : posts.get(`${g.idx}:${field.label}`)
    if (!post) return null
    // Marked for whom one works where it is theirs, else by one's own right.
    const theirs = !!helping && (g.staff === helping.id || p.owner === helping.id)
    const mark = (link: string | null) => void run(() => handsOf(theirs ? helping.id : null).post(doc, post.stage, post.field, link))
    if (post.posted) {
      return (
        <>
          {' · '}<a href={post.posted.link} target="_blank" rel="noreferrer">{linkPlace(post.posted.link)}</a>
          {post.mine && can.edit ? <> <button type="button" className={`${f.round} ${t.pass}`} title="Take back" aria-label={`Not posted${theirs ? forWhom : ''}`} disabled={busy} onClick={() => mark(null)}><Icon name="x" /></button></> : null}
        </>
      )
    }
    if (!post.mine || !can.edit || p.status !== 'done') return null
    return (
      <> <button type="button" className={f.btn} disabled={busy} onClick={e => choose(e, lineList({ label: 'Post link', hint: 'https://…', go: 'Posted', ok: postLinkOk, add: mark }))}>Mark posted{theirs ? forWhom : ''}</button></>
    )
  }

  interface Cap { key: string; icon: IconName; name: string; title?: string; href?: string; press?: () => void; out?: boolean; paper?: string; camp?: boolean }
  const none = !!doc.part || (!!inside && !inside.here)
  const dealCaps: Cap[] = none ? [] : deals.map(c => ({ key: c.id, icon: 'ads', name: c.name, title: [kindOf(c.kind).name, c.code].join(', '), href: campHref(c.code), camp: true }))
  const minCaps: Cap[] = none ? [] : [
    ...(page.minutes && !waits ? [{ key: 'min', icon: 'note' as const, name: page.minutes.title || page.minutes.template.name, title: 'Minutes', press: () => setWin('minutes') }] : []),
    ...linked.map(m => ({ key: m.id, icon: 'note' as const, name: m.title, title: [m.code, m.day ? shortDay(m.day) : ''].filter(Boolean).join(', '), href: m.href })),
  ]
  const caps: Cap[] = none ? [] : [
    ...(p.parentProject ? [{ key: 'up', icon: 'pack' as const, name: p.parentProject.title, title: p.parentProject.trackId, href: taskHref(p.parentProject.trackId) }] : []),
    ...(page.series && rule && !series ? [{ key: 'series', icon: 'repeat' as const, name: rule.rule, title: page.series.trackId, href: taskHref(page.series.trackId) }] : []),
    ...(p.source ? [{ key: 'from', icon: 'link' as const, name: p.source.title, title: `Opened from ${p.source.trackId}`, href: taskHref(p.source.trackId) }] : []),
    ...papers.map(x => ({ key: x.id, icon: x.path ? 'file' as const : 'link' as const, name: x.name, title: x.folder, href: x.path ? fileRoute('marketing', x.path) : x.url ?? '', out: true, paper: x.id })),
    ...contents.map(x => ({ key: x.id, icon: 'cards' as const, name: x.title, title: [x.code, x.overall].join(', '), href: '/marketing/content' })),
  ]

  const capOf = (c: Cap) => {
    const inner = <><Icon name={c.icon} /><span>{c.name}</span></>
    if (!c.href) return <button key={c.key} type="button" className={t.link} title={c.title} onClick={c.press}>{inner}</button>
    return c.out ? <a key={c.key} className={t.link} title={c.title} href={c.href} target="_blank" rel="noreferrer" data-paper={c.paper} {...(c.icon === 'file' ? original(c.href, c.name) : {})}>{inner}</a>
      : <Link key={c.key} className={`${t.link}${c.camp ? ` ${t.linkCamp}` : ''}`} title={c.title} href={c.href} prefetch={false}>{inner}</Link>
  }

  /** Whom a nudge goes to: whoever has the stage, or has to say yes to it. Nobody before its day, nor the PIC, nor whoever looks. */
  const waitsOn = doc.sent && !doc.part ? cur?.log.find(l => l.look === 'now' && l.seat?.staff)?.seat?.staff : cur?.staff
  const grey = asking ? (why.trim() ? '' : 'Say what should change') : held
  const greyId = useId()
  const waiting = doc.at >= 0 && (doc.act === '' || doc.act === 'wait') && doc.rings && !series && p.status === 'active'
    && !(p.startsOn && p.startsOn > today) && !!waitsOn && waitsOn !== page.me && mates.find(m => m.id === waitsOn)?.login !== false
  const footOf = (g: DocStage) => {
    const says = g.why ? <span className={t.says}>{g.why}</span> : null
    if (g.at !== 'now') return says && <div className={t.foot}>{says}</div>
    if (!acts && !waiting && !says) return null
    return (
      <>
        {asking ? <textarea ref={whyBox} className={`${t.ans} ${t.why}`} placeholder="What should change?" aria-label="What should change?" maxLength={1000} value={why} onChange={e => setWhy(e.target.value)} /> : null}
        <div className={t.foot}>
          {doc.splits ? <button type="button" className={t.add} aria-haspopup="dialog" onClick={e => choose(e, subList(null))}><Icon name="plus" />Sub-task</button> : null}
          {says}
          <i />
          {waiting ? <button type="button" className={`${f.btn} ${t.plain}`} disabled={busy} onClick={() => void nudge()}><Icon name="bell" />Nudge</button> : null}
          {mineNow ? <button type="button" className={`${f.btn} ${f.dark}`} disabled={busy} onClick={() => helpAs(null)}>Work as myself</button> : ways.length ? (
            <button type="button" className={`${f.btn} ${t.plain}`} disabled={busy} {...(ways.length > 1 ? { 'aria-haspopup': 'listbox' as const } : {})}
              onClick={e => (ways.length === 1 ? helpWith(ways[0].id) : choose(e, { label: 'Work for', end: true, items: people(m => ways.includes(m)), pick: helpWith }))}>
              Work for {ways.length === 1 ? ways[0].name : '…'}
            </button>
          ) : null}
          {doc.act === 'accept' ? <button type="button" className={`${f.btn} ${t.plain}`} disabled={busy} onClick={accept}>Accept{forWhom}</button> : null}
          {doc.act === 'ok' ? <button type="button" className={`${f.btn} ${t.plain}`} disabled={busy} onClick={() => { setAsking(a => !a); setWhy('') }}>{asking ? 'Cancel' : `Ask for changes${forWhom}`}</button> : null}
          {acts && grey ? <span className={t.held} id={greyId}>{grey}</span> : null}
          {!acts ? null : (
            <button type="button" className={`${f.btn} ${f.dark} ${t.go}`} aria-describedby={grey ? greyId : undefined} disabled={busy || !!grey} onClick={go}>
              {doc.go.stamp && !asking ? <Icon name="stamp" /> : null}{asking ? (doc.back ? `Send back to ${doc.back}` : 'Send back') : doc.go.says}{forWhom}
            </button>
          )}
        </div>
      </>
    )
  }

  const doneAll = doc.at >= doc.stages.length
  const over = (
        <>
          {said}
          {win === 'minutes' && page.minutes ? (
            <Window name={page.minutes.title || page.minutes.template.name} close={() => setWin(null)}><TaskMinutes page={page} doc={page.minutes} can={can} onPage={x => x && show(x)} say={say} /></Window>
          ) : win === 'ads' && ads ? (
            <Window name="Ads report" close={() => setWin(null)}><AdsReport project={p.id} title={p.title} initial={ads} edit={can.edit} say={say} /></Window>
          ) : null}
          {cheer ? <Cheer page={page} onClose={() => setCheer(false)} /> : null}
          {sheet ? <ProjectSheet project={p.id} track={p.trackId} title={p.title} page={page} tab={sheet} manage={can.manage} onClose={() => setSheet(null)} /> : null}
        </>
  )
  const paper = (
      <article className={`${t.task}${inside ? ` ${inside.whole ? t.beside : t.inside}` : ''}`} ref={article} data-part={PART_TOP} {...menu}>
        <header className={t.head}>
          {page.sub ? <CoNamed co={page.sub} look={t.logo} /> : null}
          {doc.over ? <Link href={doc.over.href} prefetch={false} className={t.over} title={doc.over.name}><Icon name="left" /><span>{doc.over.name}</span></Link> : null}
          <small>{doc.code}</small>
          <State stand={doc.stand} />
          {inside ? <Link href={taskHref(p.trackId)} className={`${t.over} ${t.toFull}`} prefetch={false}><span>Full page</span><Icon name="right" /></Link> : null}
          <TalkAll />
          {items.length ? (
            <button type="button" className={`${f.round} ${t.more}`} title="More" aria-label="More" aria-haspopup="menu" onClick={e => choose(e, { label: 'Task', end: true, items })}><Icon name="more" /></button>
          ) : null}
        </header>
        {inside && !inside.whole ? null : (
          <div className={t.top} data-part={PART_TOP}>
            <h2>{doc.name}<Marks part={PART_TOP} className={t.inName} /></h2>
            {doc.due && !doc.opens ? (
              <span className={t.due}>
                {doc.stand.behind ? <small title={behindWords(doc.stand.behind)}>{behindDays(doc.stand.behind)}</small> : null}
                <span title="Due"><Icon name="date" />{shortDay(doc.due)}</span>
              </span>
            ) : null}
          </div>
        )}
        {doc.opens ? <p className={t.brief}>Opens {longDay(doc.opens)}{doc.due ? ` · Due ${longDay(doc.due)}` : ''}</p> : null}
        {series && rule?.period ? <p className={t.brief}>{rule.rule} · {rule.period}</p> : null}
        {doc.brief ? <p className={t.brief} data-part="brief" data-name="Brief">{doc.brief}<Marks part="brief" className={t.inWords} /></p> : null}
        {caps.length || dealCaps.length || minCaps.length || leads.length || mayLead || (mayLink && !inside) || mayMin || billed.any ? (
          <div className={t.links} role="group" aria-label="Linked">
            {mayLead ? (
              <button type="button" className={`${t.link}${leads.length ? '' : ` ${t.linkAdd}`}`} aria-haspopup="menu" onClick={e => choose(e, leadList(leads))}>
                <Icon name={leads.length ? 'key' : 'plus'} /><small>In charge</small>{leads.length ? <span>{leadNames}</span> : null}
              </button>
            ) : leads.length ? <span className={t.link}><Icon name="key" /><small>In charge</small><span>{leadNames}</span></span> : null}
            {dealCaps.map(capOf)}
            {mayLink && !inside && !deals.length ? (
              <button type="button" className={`${t.link} ${t.linkAdd}`} title="Link campaign" aria-label="Link campaign" aria-haspopup="menu" onClick={e => choose(e, linkList())}><Icon name="plus" />Campaign</button>
            ) : null}
            {minCaps.map(capOf)}
            {mayMin ? (
              <button type="button" className={`${t.link} ${t.linkAdd}${minCaps.length ? ` ${t.linkMore}` : ''}`} title="Link minutes" aria-label="Link minutes" aria-haspopup="menu" onClick={e => choose(e, minutesList())}><Icon name="plus" />{minCaps.length ? null : 'Minutes'}</button>
            ) : null}
            {billed.line ? capOf({ key: 'bill', icon: 'bill', name: billed.line.name, title: `Billing, ${billed.line.when}`, href: billed.line.href }) : billed.any ? (
              <button type="button" className={`${t.link} ${t.linkAdd}`} title="Link to a bill" aria-label="Link to a bill" aria-haspopup="menu" onClick={e => choose(e, billed.list())}><Icon name="plus" />Bill</button>
            ) : null}
            {caps.map(capOf)}
          </div>
        ) : null}
        {waits && page.minutes ? <div className={t.block}>{doc.asked ? <Record line={doc.asked} /> : null}<TaskMinutes page={page} doc={page.minutes} can={can} onPage={x => x && show(x)} say={say} /></div> : null}

        {doc.stages.length ? (
          <ol className={t.parts} aria-label="Progress">
            {doc.stages.map((g, i) => (
              <li key={g.idx} className={g.at === 'done' ? t.partDone : g.at === 'now' ? `${t.partNow}${doc.sent ? ` ${t.partAsk}` : ''}` : undefined} aria-current={g.at === 'now' ? 'step' : undefined}>
                <button type="button" title={g.name} onClick={() => see(i)}><Mark n={g.idx + 1} done={g.at === 'done'} /><span>{g.name}</span></button>
              </li>
            ))}
          </ol>
        ) : null}

        {series && rule ? (
          <div className={t.runs}>
            <ul aria-label="Runs">
              {(everyRun ? rule.runs : rule.runs.slice(0, RUNS)).map(r => (
                <li key={r.id}><Link href={taskHref(r.code)} prefetch={false} className={t.run}><b>{r.label}</b><span>{r.opens}</span><span>{r.due}</span><State stand={r.stand} /></Link></li>
              ))}
            </ul>
            {!everyRun && rule.runs.length > RUNS ? <button type="button" className={t.add} onClick={() => setEveryRun(true)}>All {rule.runs.length}</button> : null}
          </div>
        ) : null}

        <div className={t.track}>
          {doc.stages.map((g, i) => (
            <Stage
              key={g.idx} stage={g} doc={doc} id={g.at === 'now' && !inside ? NOW : undefined}
              box={el => { if (el) secs.current.set(i, el); else secs.current.delete(i) }}
              fields={
                <Fields stage={g} work={work} help={{
                  co: page.sub?.id ?? null, Library: Pick,
                  mates, today, lists, say, onList: (name, opts) => setLists(l => ({ ...l, [name]: opts })), extraOf: x => extraColsOf(p, x),
                  handOver: doc.splits ? (e, x) => choose(e, subList(x, true)) : undefined,
                  addOption: doc.part ? undefined : async (x, option) => {
                    const r = await hands.option(doc, g.idx, fieldKey(x), option).catch(() => ({ ok: false as const, reason: UNSAVED }))
                    if (!r.ok) { say(r.reason); return null }
                    if (r.page) show(r.page)
                    return r.option
                  },
                }} />
              }
              after={x => after(g, x)} extraOf={x => extraColsOf(p, x)} onWho={pickWho(g)} onDue={pickDue(g)} onLine={lineOf(g)} foot={footOf(g)} assigns here={inside?.here}
            />
          ))}
          {series ? null : (
            <div className={`${t.sec} ${t.end}${doneAll ? ` ${t.done}` : ''}`} ref={el => { if (el) secs.current.set(doc.stages.length, el) }} tabIndex={-1}>
              <b className={t.mark}>{doneAll ? <Icon name="check" /> : null}</b><h3>Done</h3>
              <div className={t.by}>
                {can.manage && p.status === 'planning' ? <Link href={`${taskHref(p.trackId)}?plan=1`} prefetch={false} className={`${f.btn} ${f.dark}`}>Plan</Link> : null}
              </div>
            </div>
          )}
        </div>
      </article>
  )
  if (inside) return <MarkingHost value={marking}>{paper}{over}</MarkingHost>
  return (
    <MarkingHost value={marking}>
    <MvPage title={came.label} back={came} scroller={scroller} over={over} band={helping ? <HelpBand name={helping.name} hue={helping.hue} off={busy} onStop={() => void stop()} /> : null}>
      {paper}
      {/* Whoever does a part of it sees the whole of it (31 Dec 2026: "need to able to view the full task detail … he or she may not understand the whole flow working"). */}
      {doc.part ? (
        <TaskPage
          initial={page} at={readAt} can={LOOKS} mates={mates} files={papers} lists={lists} contents={contents} camps={camps} mins={mins}
          inside={{ scroller, whole: true, here: doc.code, onPage: next => { setPage(next); setReadAt(JUST_NOW) }, again: reread }}
        />
      ) : null}
    </MvPage>
    </MarkingHost>
  )
}

function Window({ name, close, children }: { name: string; close: () => void; children: ReactNode }) {
  return (
    <MvWindow label={name} onClose={close} wide>
      <header className={t.winHead}><h2>{name}</h2><button type="button" className={f.round} title="Close" aria-label="Close" onClick={close}><Icon name="x" /></button></header>
      <div className={t.winBody}>{children}</div>
    </MvWindow>
  )
}
