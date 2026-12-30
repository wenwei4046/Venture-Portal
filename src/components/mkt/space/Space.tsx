'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type FocusEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import {
  acceptMktStage, changeMktSubtask, deleteMktProject, deliverMktSubtask, nudgeMkt, pressMktFor, removeMktSubtask, restoreMktProject, startMktStage, submitMktStage, takeMktSubtask,
} from '@/lib/marketing/actions'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import type { CampRow } from '@/lib/marketing/campaigns'
import { withHelp } from '@/lib/marketing/help'
import type { MinutesPick } from '@/lib/marketing/minutes-list'
import {
  aheadOf, facesOf, hasIt, inChargeOf, inMonth, isTheirs, laneName, laneOf, lanesOf, mayNudge, monthAt, monthOfTask, monthsTo, movesOf, nudgeOf, passOn, rungLately, seenAt, spanWords, stateOf, stepOn, weekBoard, whyOf,
  type SpaceAct, type SpaceLane, type SpaceMate, type SpaceMonth, type SpaceStep, type SpaceTask, type SpaceViewer,
} from '@/lib/marketing/space-lanes'
import type { MktTaskPage } from '@/lib/marketing/task'
import { reassignMktStage, setMktInCharge } from '@/lib/marketing/task-actions'
import { goesWith, mateNote, type MktMate, type WorkRow } from '@/lib/marketing/work-list'
import { calledName } from '@/lib/marketing/shell'
import { officeDay } from '@/lib/office-time'
import { useBuddies } from '../buddy/store'
import { campList } from '../campaign/lists'
import { openNewCampaign } from '../campaign/open-new'
import { NO_CAMPS, useLinks } from '../campaign/useLinks'
import { useDrop, useMenu, type DropItem, type DropList, type Pressed } from '../frame/Drop'
import { useAgain } from '../frame/useAgain'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import { UNSAVED, useSay } from '../frame/Say'
import f from '../frame/frame.module.css'
import HelpBand from '../help/HelpBand'
import { useHelp } from '../help/useHelp'
import { openNewMinutes } from '../minutes/open-new'
import { minList, NO_MINUTES, useMinLinks } from '../minutes/useMinLinks'
import { useTalk, useTalkOn } from '../talk'
import Talk from '../talk/Talk'
import Cheer from '../task/Cheer'
import { leadList } from '../task/team'
import AuditLook from '../work/AuditLook'
import { usePeek } from '../work/usePeek'
import { draws, LaneSign, Lanes, Letter, type SlotHands } from './Lanes'
import SpaceTools, { BarTools, keepBy, seenBy, type SpaceBy } from './SpaceTools'
import { useCarry } from './useCarry'
import { useClock } from './useClock'
import { calm, useGlide } from './useGlide'
import Weeks from './Weeks'
import s from './space.module.css'

// My Space (Marketing View v2, 2026-12-27 — note 02): only what one person has a part in, by whose turn it is — and what they are in
// charge of (Loo, 31 Dec 2026) — or week by week, a month at a time. A card's button is its next step itself, and so is dragging it to its next lane; what
// still has to be filled in opens its page. A step is drawn at once and the card glides on; refused, it goes back and says
// why. A manager may look at anybody's: there he may nudge, pass on and delete, as on a task's page — and, once he says so, work for
// them (2026-12-27): the same buttons, each with whom it is for, under a band that says it too. The address keeps it (`?for=`).

export interface SpaceProps {
  /** The server's now, which every "45m" counts from. */
  at: string
  /** Whose space; '' — a login that is nobody's on People. */
  who: string
  tasks: SpaceTask[]
  mates: MktMate[]
  /** Whoever has left, for their names. */
  former?: readonly MktMate[]
  viewer: { id: string; edit: boolean; manage: boolean }
  /** May look at anybody's: a manager — also while seen as one. */
  picks: boolean
  /** A manager may say yes for whoever's yes a task waits for. */
  approveFor?: boolean
  /** Seen as somebody, by name: read only. */
  as?: string | null
  /** The campaigns and the minutes a task may be linked to; may they link one, and make one. */
  camps?: readonly CampRow[]
  minutes?: readonly MinutesPick[]
  can?: { create: boolean; link: boolean }
  /** Themselves, where the team's list has them not. */
  self: SpaceMate | null
  /** The month opened on ('YYYY-MM'), none: this one; and the days that were read. */
  month: string | null
  read: { from: string; to: string }
  by: SpaceBy
  /** This person's buddy. */
  buddy: { kind: BuddyKind; name: string } | null
}

const NOTHING = { create: false, link: false }
const NOBODY: readonly MktMate[] = []

/** A step drawn before its answer. */
interface Step {
  n: number
  task: SpaceTask
  /** Answered: it goes with the first reading that has it. */
  sure: boolean
  /** What it changes, and how that stood when it was pressed — as read, as drawn, and before the step it follows. */
  of: (t: SpaceTask) => string
  was: readonly string[]
}
type Steps = Readonly<Record<string, Step>>
/** A reading that says nothing older than the step: it has it, or something newer. Two cards pressed one after the other: the
 * reading that comes with the first one's answer does not know of the second yet. */
const inIt = (x: Step, read: SpaceTask | undefined) => !read || !x.was.includes(x.of(read))
const without = (o: Steps, key: string): Steps => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key))

type Answer = { ok: true } | { ok: false; reason: string }

/** How the page was left, kept while a task opened from it is on screen. */
const LEFT = 'mkt-space'
interface Left { who: string; k: number; wide: Record<string, boolean>; top: number }
const leftAt = (): Left | null => {
  try {
    const kept = sessionStorage.getItem(LEFT)
    sessionStorage.removeItem(LEFT)
    return kept ? (JSON.parse(kept) as Left) : null
  } catch {
    return null
  }
}

/** A comment on a card is about the whole of its task (note 07). */
export default function Space(props: SpaceProps) {
  return <Talk><Mine {...props} /></Talk>
}

function Mine({ at, who, tasks: sent, mates, former = NOBODY, viewer, picks, approveFor = false, as = null, camps = NO_CAMPS, minutes = NO_MINUTES, can = NOTHING, self, month: asked, read, by: first, buddy }: SpaceProps) {
  const router = useRouter()
  const { by: opener, choose, menu: openMenu, isOpen, shut } = useDrop()
  const talk = useTalk()
  const talking = useTalkOn()
  const { say, said } = useSay()
  const links = useLinks(camps, say)
  const mins = useMinLinks(minutes, say)
  const now = useClock(at)
  const today = officeDay(now.toISOString()).format('YYYY-MM-DD')
  const own = who === viewer.id
  // For whom, where the space is somebody else's: asked for in the address, by a manager who may.
  const { asked: asks, go: helpAs } = useHelp()
  const mate = !own && viewer.manage && viewer.edit ? mates.find(m => m.id === who) : undefined
  const helping = mate && asks === who ? mate : undefined
  const whom = helping?.name ?? ''
  const works = (own && viewer.edit) || !!helping
  const team = useMemo<SpaceMate[]>(() => (self ? [self, ...mates] : mates), [self, mates])
  const faces = useMemo(() => facesOf([...former, ...team]), [former, team])
  const looks = useMemo<SpaceViewer>(() => ({ ...viewer, own }), [viewer, own])

  const [by, setBy] = useState<SpaceBy>(() => seenBy(first))
  const [k, setK] = useState(() => (asked ? monthsTo(asked, today) : 0))
  const [over, setOver] = useState<Steps>({})
  const [gone, setGone] = useState<readonly WorkRow[]>([])
  const [last, setLast] = useState('')
  const [wide, setWide] = useState<Readonly<Record<string, boolean>>>({})
  const [landed, setLanded] = useState('')
  const [fresh, setFresh] = useState('')
  const [cheer, setCheer] = useState<MktTaskPage | null>(null)
  const [going, startGoing] = useTransition()
  const [to, setTo] = useState('')

  // Another month was read, and what was answered since is in it.
  const [seen, setSeen] = useState({ sent, asked })
  if (seen.sent !== sent || seen.asked !== asked) {
    setSeen({ sent, asked })
    if (seen.asked !== asked) setK(asked ? monthsTo(asked, today) : 0)
    if (seen.sent !== sent) {
      const has = new Map(sent.map(t => [t.row.key, t]))
      const over_ = ([key, x]: [string, Step]) => x.sure && inIt(x, has.get(key))
      setOver(o => (Object.entries(o).some(over_) ? Object.fromEntries(Object.entries(o).filter(x => !over_(x))) : o))
    }
  }

  // ── What is drawn ──
  const helped = helping?.id ?? null
  const tasks = useMemo(() => sent.filter(t => !gone.some(g => goesWith(t.row, g))).map(t => {
    const now = over[t.row.key]?.task ?? t
    // Its page is opened to work on it for them, too.
    const href = withHelp(now.row.href, helped)
    return href === now.row.href ? now : { ...now, row: { ...now.row, href } }
  }), [sent, gone, over, helped])
  const lanes = useMemo(() => lanesOf(tasks, who, now, last), [tasks, who, now, last])
  const month = useMemo(() => monthAt(today, k), [today, k])
  const shown = useMemo(() => inMonth(lanes, month), [lanes, month])
  const weekly = useMemo(() => (by === 'week' ? weekBoard(tasks, who, month, today, now, faces) : null), [by, tasks, who, month, today, now, faces])
  const ahead = weekly ? weekly.ahead : aheadOf(lanes, month)
  const find = useMemo(() => new Map(tasks.map(t => [t.row.key, t])), [tasks])
  const laneNow = (t: SpaceTask) => laneOf(t, who)

  const scroller = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const seek = useRef('')
  const peek = usePeek(useCallback(() => isOpen() || !!talking, [isOpen, talking]))
  const { hide } = peek
  const landTimer = useRef(0)
  const note = useGlide(root, scroller, (key, inSight) => {
    window.clearTimeout(landTimer.current)
    // By week a task may simply have no line there.
    if (inSight || (by === 'week' && !root.current?.querySelector(`[data-row="${key}"]`))) return setLanded('')
    setLanded(key)
    landTimer.current = window.setTimeout(() => setLanded(''), 3200)
  })
  useEffect(() => () => window.clearTimeout(landTimer.current), [])

  // As it was left: read before the first paint, the place once its cards stand.
  const top = useRef<number | null>(null)
  useLayoutEffect(() => {
    const left = leftAt()
    if (!left || left.who !== who) return
    const m = monthAt(officeDay(at).format('YYYY-MM-DD'), left.k)
    if (!left.k || (m.from >= read.from && m.to <= read.to)) setK(left.k)
    setWide(left.wide)
    top.current = left.top
    // Once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useLayoutEffect(() => {
    if (top.current !== null && scroller.current) {
      scroller.current.scrollTop = top.current
      top.current = null
    }
    const key = seek.current
    const el = key && [...(root.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])].find(x => x.dataset.row === key && x.offsetWidth)
    if (!el) return
    seek.current = ''
    el.scrollIntoView?.({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
    setFresh(key)
  }, [k, wide, by, tasks])
  useEffect(() => {
    if (!fresh) return
    const id = window.setTimeout(() => setFresh(''), 1600)
    return () => window.clearTimeout(id)
  }, [fresh])

  const keep = () => {
    const left: Left = { who, k, wide, top: scroller.current?.scrollTop ?? 0 }
    try { sessionStorage.setItem(LEFT, JSON.stringify(left)) } catch { /* a private window: the page opens afresh */ }
  }
  const open = (t: SpaceTask) => {
    keep()
    router.push(t.row.href)
  }

  // ── A step ──
  const steps = useRef(0)
  const reading = useRef(sent)
  reading.current = sent
  const readOf = (key: string) => reading.current.find(x => x.row.key === key)
  /** Drawn at once as `next`, then as the database has it; refused, as it was. `stays`: it is no step, the card keeps its place. */
  const run = async (t: SpaceTask, next: SpaceTask, send: () => Promise<Answer>, stays = false): Promise<boolean> => {
    const key = t.row.key
    const n = ++steps.current
    const of = stays ? nudgeOf : stateOf
    const as = readOf(key)
    hide()
    if (!stays) {
      note(key)
      setLast(key)
    }
    setOver(o => ({ ...o, [key]: { n, task: next, sure: false, of, was: [...(o[key]?.of === of ? o[key].was : []), of(t), ...(as ? [of(as)] : [])] } }))
    const r = await send().catch((): Answer => ({ ok: false, reason: UNSAVED }))
    if (!r.ok) {
      if (!stays) note(key)
      setOver(o => (o[key]?.n === n ? without(o, key) : o))
      say(r.reason)
      reread()
      return false
    }
    setOver(o => (o[key]?.n !== n ? o : inIt(o[key], readOf(key)) ? without(o, key) : { ...o, [key]: { ...o[key], sure: true } }))
    window.dispatchEvent(new Event('mkt:shell-reload'))
    return true
  }
  const pressed = useRef(0)
  /** The second press of a double click meets another card's button. */
  const again = () => {
    const at_ = performance.now()
    if (at_ - pressed.current < 320) return true
    pressed.current = at_
    return false
  }
  const step = (t: SpaceTask, what: SpaceStep, pick: string | null = null) => {
    const { task, part } = t.row
    const at_ = seenAt(t)
    /** The last stage finished: what its workflow plays then, as on its page. */
    const hand = async () => {
      const r = await (helped ? pressMktFor(helped, { step: 'submit', project: task, at: at_, pick }) : submitMktStage(task, pick, at_))
      if (r.ok && r.page?.project.status === 'done' && r.page.project.finish) setCheer(r.page)
      return r
    }
    const press = () => {
      if (!part && what === 'send') return hand()
      if (helped) return pressMktFor(helped, part ? { step: ({ accept: 'sub_accept', start: 'sub_start', send: 'sub_send' } as const)[what], project: task, subtask: part } : { step: what === 'accept' ? 'accept' : 'start', project: task, at: at_ })
      if (part) return what === 'send' ? deliverMktSubtask(task, part) : takeMktSubtask(task, part, what === 'start')
      return what === 'accept' ? acceptMktStage(task, at_) : startMktStage(task, at_)
    }
    const next = stepOn(t, what, who, now.toISOString(), pick)
    void run(t, next, press).then(ok => {
      // Nothing of theirs is left on it: it is gone from here, and who has it now is said.
      if (ok && laneOf(next, who) === null && !inChargeOf(next, who)) say(`${t.row.name} → ${hasIt(next, faces).name}`)
    })
  }
  const people = (fits: (m: MktMate) => boolean = () => true, off: (m: MktMate) => boolean = () => false): DropItem[] =>
    mates.filter(fits).map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: mateNote(m), off: off(m) }))
  const ring = async (t: SpaceTask) => {
    const has = hasIt(t, faces).name
    const { task, part } = t.row
    let already = false
    /** Whom the database told: the job may have gone on since this was read. */
    let who = has
    const ok = await run(t, { ...t, nudge: { at: now.toISOString(), by: faces(viewer.id).name, to: has } }, async () => {
      const r = await (part ? nudgeMkt(task, part) : nudgeMkt(task))
      if (r.ok) {
        already = r.already
        who = calledName(r.who ?? '') || has
      }
      return r
    }, true)
    if (ok) say(already ? `${who} was nudged within the hour` : `Nudged ${who}`)
  }
  const pass = (t: SpaceTask, staff: string) => {
    if (staff === t.row.staff) return
    const { task, part, idx } = t.row
    void run(t, passOn(t, staff, { id: viewer.id, name: faces(viewer.id).name }, now.toISOString(), who), () => (part ? changeMktSubtask(task, part, { staff }) : reassignMktStage(task, idx, staff)))
      .then(ok => { if (ok) say(`${t.row.name} → ${faces(staff).name}`) })
  }
  /** Who is in charge of it, kept as each is ticked: the page that comes with the answer has it under In charge, or no more. */
  const lead = async ({ row: r }: SpaceTask, to: string[]) => {
    const x = await setMktInCharge(r.task, to).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (x.ok) return
    say(x.reason)
    reread()
  }
  /** Gone at once; back when it could not be. */
  const leave = (r: WorkRow) => {
    hide()
    setGone(g => [...g, r])
    return () => setGone(g => g.filter(x => x !== r))
  }
  const remove = ({ row: r }: SpaceTask) => {
    const back = leave(r)
    const sending = deleteMktProject(r.task).catch(() => ({ ok: false as const, reason: 'It could not be deleted. Please try again.' }))
    void sending.then(x => {
      if (x.ok) return void window.dispatchEvent(new Event('mkt:shell-reload'))
      back()
      say(x.reason)
      reread()
    })
    say(`Deleted “${r.name}”`, () => {
      back()
      void sending.then(x => (x.ok ? restoreMktProject(x.batch) : null)).then(x => { if (x && !x.ok) say(x.reason) }, () => say(UNSAVED))
    })
  }
  /** A sub-task taken back, for good — what was filled in goes back into its field. */
  const takeBack = async ({ row: r }: SpaceTask) => {
    if (!r.part) return
    const back = leave(r)
    const x = await removeMktSubtask(r.task, r.part).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!x.ok) {
      back()
      reread()
    }
    say(x.ok ? `Took back “${r.name}”` : x.reason)
  }

  // ── What can be done with one: its button, a drag, a right click ──
  const login = (id: string) => (mates.find(m => m.id === id) ?? former.find(m => m.id === id))?.login !== false
  const rings = (t: SpaceTask) => mayNudge(t, looks, login)
  const act = (e: MouseEvent<HTMLElement>, key: string, what: SpaceAct) => {
    e.stopPropagation()
    const t = find.get(key)
    if (!t || again()) return
    hide()
    if (what === 'open' || what === 'review') return open(t)
    const pick = what === 'send' ? t.go.pick : null
    if (!pick) return step(t, what)
    choose(e, { label: t.stages[t.at + 1]?.name ?? 'Next', items: people(m => pick.includes(m.id)), pick: v => step(t, 'send', v) })
  }
  const latest = useRef<SlotHands>({ act, ring: () => undefined })
  latest.current = {
    act,
    ring: (e, key) => {
      e.stopPropagation()
      const t = find.get(key)
      if (t && !again()) void ring(t)
    },
  }
  // The same for as long as the page stands, so that pointing at one card draws no other again.
  const hands = useMemo<SlotHands>(() => ({ act: (e, key, what) => latest.current.act(e, key, what), ring: (e, key) => latest.current.ring(e, key) }), [])
  /** What it is made for, linked as the Work List links it. */
  const campsFor = ({ row: r }: SpaceTask) => campList({
    camps: links.camps, co: r.co?.code ?? null, own: true, today, has: id => !!links.camps.find(c => c.id === id)?.tasks.includes(r.key), link: (c, on) => links.link(c, 'task', r.key, on),
    make: can.create ? () => openNewCampaign({ sub: r.co?.code, task: r.key, onMade: c => say(`Linked to ${c.name}`) }) : null,
  })
  const minsFor = ({ row: r }: SpaceTask) => minList({
    minutes: mins.minutes, task: r.key, link: (m, on) => mins.link(m, { id: r.key, name: r.name }, on), make: can.create ? () => openNewMinutes({ task: { id: r.key, name: r.name } }) : null,
  })
  const menuOf = (t: SpaceTask): DropItem[] => {
    const lane = laneNow(t)
    const { row: r } = t
    const items: DropItem[] = []
    const forWhom = whom ? ` for ${whom}` : ''
    if (works && lane === 'new') items.push({ name: `Accept${forWhom}`, icon: 'check', do: () => step(t, 'accept') })
    if (works && (lane === 'new' || lane === 'todo')) items.push({ name: `Start${forWhom}`, icon: 'play', do: () => step(t, 'start') })
    if (rings(t)) items.push({ name: 'Nudge', icon: 'bell', off: rungLately(t, now), do: () => void ring(t) })
    if (r.may.pass) {
      items.push({
        name: 'Pass to', icon: 'user',
        do: next => next({ label: 'Pass to', now: r.staff ?? '', pick: v => pass(t, v), items: people(undefined, m => !!r.part && m.id === r.giver) }),
      })
    }
    if (r.may.lead) items.push({ name: 'In charge', icon: 'key', do: next => next(leadList(r, mates, to => void lead(t, to))) })
    if (can.link && !r.part) items.push({ name: 'Link minutes', icon: 'note', do: next => next(minsFor(t)) }, { name: 'Link campaign', icon: 'ads', do: next => next(campsFor(t)) })
    if (r.may.remove) {
      const name = r.part ? 'Take back' : 'Delete'
      const icon = r.part ? 'back' as const : 'trash' as const
      const sure: DropItem = { name: `${name} ${r.name}`, icon, note: t.more ? `and ${t.more} more` : undefined, do: () => (r.part ? void takeBack(t) : remove(t)) }
      items.push({ name, icon, gap: items.length > 0, do: next => next({ label: name, items: [{ name: 'Keep', icon: 'x' }, sure] }) })
    }
    return items
  }
  const listOf = (el: Element, at: Pressed): { el: HTMLElement; list: DropList } | null => {
    const row = el.closest<HTMLElement>('[data-row]')
    const t = row && find.get(row.dataset.row ?? '')
    if (!row || !t) return null
    const first = talk.row(row, at, { code: t.row.code, name: t.row.name })
    const items = [...first, ...menuOf(t).map((o, i) => (i || !first.length ? o : { ...o, gap: true }))]
    return items.length ? { el: row, list: { label: t.row.name, items } } : null
  }
  const carry = useCarry({
    board: root, scroller, onLift: hide,
    moves: key => {
      const t = find.get(key)
      const lane = t && laneNow(t)
      return works && t && lane && !isOpen() ? movesOf(t, lane, who) : undefined
    },
    onDrop: (key, what) => { const t = find.get(key); if (t) step(t, what) },
    onHeld: (el, p) => { const found = listOf(el, { x: p.clientX, y: p.clientY, words: '' }); if (found) openMenu({ ...p, preventDefault: () => undefined }, found.el, found.list) },
  })
  const menu = useMenu((el, point) => (carry.lifted() ? null : listOf(el, point)))
  const reread = useAgain(() => isOpen() || !!talking || carry.lifted() || going || Object.values(over).some(x => !x.sure))

  const menuOn = opener?.closest<HTMLElement>('[data-row]')?.dataset.row ?? null
  useEffect(() => { if (menuOn || talking) hide() }, [menuOn, talking, hide])
  const near = peek.on ? find.get(peek.on)?.row : undefined
  useEscape(!!near, hide)

  const press = (e: MouseEvent<HTMLElement>) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-row]')
    const t = row && find.get(row.dataset.row ?? '')
    if (!t) return
    if ((e.target as Element).closest('a') || e.defaultPrevented) return keep()
    if (e.metaKey || e.ctrlKey) window.open(t.row.href, '_blank')
    else open(t)
  }
  const point = (e: PointerEvent<HTMLElement>) => {
    if (carry.lifted() || (e.target as Element).closest('article button')) peek.out()
    else peek.over(e)
  }
  const wrap = {
    ...menu,
    onContextMenuCapture: (e: MouseEvent<HTMLElement>) => { if (carry.lifted()) { e.preventDefault(); e.stopPropagation() } },
    // The press that closed a list, or let a card go, opens nothing: stopped here, before a card's own link hears it.
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (carry.swallowed(e)) return
      menu.onClickCapture(e)
      if (!shut()) return
      e.preventDefault()
      e.stopPropagation()
    },
    onClick: press,
    onDragStart: (e: SyntheticEvent) => e.preventDefault(),
    onPointerDown: (e: PointerEvent<HTMLElement>) => { menu.onPointerDown(e); carry.grab(e) },
    onPointerOver: point,
    onPointerMove: (e: PointerEvent<HTMLElement>) => { menu.onPointerMove(e); point(e) },
    onPointerLeave: peek.out,
    onFocus: (e: FocusEvent<HTMLElement>) => { if (e.target.matches('a:focus-visible')) peek.show(e.target.closest<HTMLElement>('[data-row]')) },
    onBlur: peek.out,
  }

  // ── The bar ──
  const goTo = (href: string, whose = '') => {
    hide()
    setTo(whose)
    startGoing(() => router.push(href))
  }
  /** Another month of the same person's goes on in the same hands; somebody else's is only looked at. */
  const hrefOf = (staff: string, m: string | null, whose = staff === who ? helped : null) => {
    const q = new URLSearchParams()
    if (staff !== viewer.id || self) q.set('who', staff)
    if (m) q.set('month', m)
    return withHelp(`/marketing${q.size ? `?${q}` : ''}`, whose)
  }
  const toMonth = (m: SpaceMonth) => {
    hide()
    setLanded('')
    setLast('')
    if (scroller.current) scroller.current.scrollTop = 0
    // Further than what was read: it is read there.
    if (m.k && (m.from < read.from || m.to > read.to)) return goTo(hrefOf(who, m.month))
    if (!m.k && asked && (m.from < read.from || m.to > read.to)) return goTo(hrefOf(who, null))
    setK(m.k)
  }
  const see = (v: SpaceBy) => {
    hide()
    setLanded('')
    keepBy(v)
    setBy(v)
    if (scroller.current) scroller.current.scrollTop = 0
  }
  const face = faces(going && to ? to : who)
  const whose = picks && team.length > 1 ? (
    <button type="button" className={`${f.choice} ${s.who}`} title="Whose space" aria-label={`Whose space: ${face.name}`} aria-haspopup="listbox"
      onClick={e => choose(e, {
        label: 'Whose space', now: who, pick: v => { if (v !== who) goTo(hrefOf(v, null), v) },
        items: team.map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: 'load' in m ? mateNote(m as MktMate) : undefined })),
      })}>
      <Letter of={face} /><span>{face.name}</span><Icon name="pick" />
    </button>
  ) : who ? <span className={`${f.choice} ${s.who}`}><Letter of={face} title={face.name} /><span>{face.name}</span></span> : null
  const help = (on: boolean) => { hide(); helpAs(on ? who : null, hrefOf(who, asked, null)) }
  const way = mate && !helping && !going ? <button type="button" className={`${f.btn} ${s.help}`} onClick={() => help(true)}>Work for {mate.name}</button> : null
  const [before, after] = [monthAt(today, k - 1), monthAt(today, k + 1)]
  const nav = (
    <div className={s.nav}>
      <button type="button" className={f.round} title={before.name} aria-label={before.name} onClick={() => toMonth(before)}><Icon name="left" /></button>
      <b title={spanWords(month.from, month.to)}>{month.name}</b>
      <button type="button" className={f.round} title={after.name} aria-label={`${after.name}${ahead ? `, ${ahead} to come` : ''}`} onClick={() => toMonth(after)}>
        <Icon name="right" />{ahead ? <small>{ahead}</small> : null}
      </button>
      {k ? <button type="button" className={`${f.btn} ${s.today}`} onClick={() => toMonth(monthAt(today, 0))}>Today</button> : null}
    </div>
  )

  // ── Where a task went, when that is out of view ──
  const live = useBuddies()?.set
  const pet = own && live ? (live.on && live.who[0] ? { kind: live.who[0], name: live.names[live.who[0]] ?? '' } : null) : buddy
  const went = landed ? find.get(landed) : undefined
  const wentLane = went ? laneNow(went) : null
  const wentMonth = went && wentLane && !shown[wentLane].includes(went) ? monthOfTask(went, wentLane, today, k) : null
  const foldKey = (lane: SpaceLane) => `${lane}${k}`
  const follow = () => {
    if (!went || !wentLane) return
    seek.current = landed
    setLanded('')
    if (wentMonth) return toMonth(wentMonth)
    setWide(w => ({ ...w, [foldKey(wentLane)]: true }))
  }

  const lit = peek.on ?? menuOn ?? (talking ? tasks.find(t => t.row.code === talking)?.row.key ?? null : null)
  const lanesProps = {
    of: shown, me: who, faces, now, here: !k, buddy: k ? null : pet, on: lit, fresh, held: carry.held, whom, rings, hands,
    // Somebody's own yes is pressed for them only where that is open.
    works: (t: SpaceTask, lane: SpaceLane) => works && (lane !== 'ok' || !helping || approveFor || !!t.row.part),
    why: (t: SpaceTask, lane: SpaceLane) => whyOf(t, faces, login, isTheirs(lane) ? null : as),
    opened: (lane: SpaceLane) => wide[foldKey(lane)] ?? k !== 0, onFold: (lane: SpaceLane) => setWide(w => ({ ...w, [foldKey(lane)]: !(w[foldKey(lane)] ?? k !== 0) })),
  }
  const nothing = by === 'lane' && !(Object.keys(shown) as SpaceLane[]).some(l => draws(lanesProps, l))
  return (
    <MvPage
      title="My Space"
      page={peek.page}
      scroller={scroller}
      onScroll={peek.moved}
      band={helping ? <HelpBand name={helping.name} hue={helping.hue} onStop={() => help(false)} /> : null}
      beside={<>{whose}{way}{nav}</>}
      tools={<BarTools at={by} onPick={see} />}
      over={
        <>
          {near?.steps.length ? <AuditLook box={peek.look} row={near} /> : null}
          {went && wentLane ? (
            <button type="button" className={s.land} title={went.row.name} onClick={follow}>
              {wentMonth ? <Icon name="cal" /> : <LaneSign lane={wentLane} />}{wentMonth?.name ?? laneName(wentLane)}
            </button>
          ) : null}
          {said}
          {cheer ? <Cheer page={cheer} onClose={() => setCheer(null)} /> : null}
        </>
      }
    >
      <div className={s.under}>{nav}<SpaceTools at={by} onPick={see} /></div>
      {way ? <div className={s.underWay}>{way}</div> : null}
      <div ref={root} className={s.board} data-wait={going || undefined} {...wrap}>
        {nothing ? <div className={f.none}>No tasks</div> : weekly ? (
          <Weeks weeks={weekly.weeks} on={lit} fresh={fresh} opened={w => wide[`w${w.from}`] ?? (k !== 0 || w.here)}
            onFold={w => setWide(x => ({ ...x, [`w${w.from}`]: !(x[`w${w.from}`] ?? (k !== 0 || w.here)) }))} />
        ) : <Lanes {...lanesProps} />}
      </div>
    </MvPage>
  )
}
