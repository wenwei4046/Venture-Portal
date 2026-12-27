'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import { writeCookie } from '@/lib/hr-view'
import { daysBetween, longDay } from '@/lib/marketing/board'
import { withMoved, type CalCamp, type CalWork } from '@/lib/marketing/cal-days'
import {
  agenda, campsOf, coRows, daysIn, daySpan, homePlace, landsOn, linesThatFit, namedOn, offToday, onDay, seen as seenAs, showing, spanWords, turned, type CalCard, type CalCo, type CalEntry, type CalPlace, type CalView,
} from '@/lib/marketing/cal-views'
import type { CampRow } from '@/lib/marketing/campaigns'
import type { MinutesPick } from '@/lib/marketing/minutes-list'
import { reduced } from '@/lib/marketing/motion'
import { MKT_CAL_COOKIE, viewKept } from '@/lib/marketing-view'
import { mateNote, type MktMate, type WorkRow } from '@/lib/marketing/work-list'
import { openNewCampaign, type NewCampPreset } from '../campaign/open-new'
import { FrameProvider, useFrame } from '../frame/Bar'
import { useDrop, useMenu, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { openNewMinutes } from '../minutes/open-new'
import { useNewTask } from '../newtask/open'
import Talk from '../talk/Talk'
import AuditLook from '../work/AuditLook'
import CampLook, { hasLook } from '../work/CampLook'
import { markFresh, useFresh } from '../work/fresh'
import { usePeek } from '../work/usePeek'
import { useWorkMenu } from '../work/useWorkMenu'
import { DayList, type CalHands, type CalSeen } from './Bits'
import ByCompany from './ByCompany'
import { CalNav, CalPicks } from './CalTools'
import DayByDay from './DayByDay'
import FullMonth from './FullMonth'
import { useLift } from './useLift'
import { useMoves } from './useMoves'
import { usePull } from './usePull'
import { useRoom } from './useRoom'
import s from './cal.module.css'

// The Calendar (Marketing View v2, 2026-12-27 — note 11): when who has to do what, and which campaign runs — on the same tasks,
// minutes and campaigns as everywhere, seen day by day, as a full month or by company. One person's days, the face says whose; one
// company's or all. Pull over days for a campaign of exactly those, + or a right click for something new on one; a stage's card
// is taken to another day (24 December's drag, with its Undo). Coming back from a task it stands as it was left.

export interface CalendarProps {
  /** Everything a day may hold, as rows to open, point at and right click. */
  rows: WorkRow[]
  work: CalWork
  /** The campaigns a task may be linked to. */
  camps: CampRow[]
  /** Every minutes, for a task to be linked to. */
  minutes?: readonly MinutesPick[]
  mates: MktMate[]
  /** Whoever has left, for the faces beside what was theirs. */
  former?: readonly MktMate[]
  companies: (CalCo & { dot: string })[]
  /** HR's: no day to have a campaign's task ready by. */
  holidays: string[]
  today: string
  /** The viewer's People id; none for a login of nobody's. */
  me: string | null
  /** The days that were read. */
  read: { from: string; to: string }
  /** What it opens on: seen how, a day, whose — as the address asks. */
  opens: { place: CalPlace; who: string | null }
  can: { create: boolean; link: boolean; /** Everybody's days at once. */ all: boolean }
}

const EVERYONE = ''
/** The page a phone's width makes of it, and what By company has room for. */
const PHONE = 640
const weeksIn = (w: number) => (w <= PHONE || w > 1040 ? 4 : w > 860 ? 3 : 2)
/** What stands above and below the weeks of a full month: the bar with its edges, the days' names, the page's own foot. The
 * Working Buddies stand over its corner; the page scrolls on under them. */
const BESIDE_WALL = 126
const LOW = 820
/** How far under the page's top a day chosen comes to stand: right under the bar. */
const UNDER_BAR = 76
const EDGE = 12
const LANDED = 1600

/** How it was left, kept while something opened from it is on screen: whoever is signed in in this tab, theirs alone. */
const LEFT = 'mkt-calendar'
interface Left { me: string | null; query: string; place: CalPlace; who: string | null; co: string; top: number }
const leftAt = (): Left | null => {
  try {
    const kept = sessionStorage.getItem(LEFT)
    sessionStorage.removeItem(LEFT)
    return kept ? (JSON.parse(kept) as Left) : null
  } catch {
    return null
  }
}

/** A comment on a line is about the whole of what it is — the task, not its stage of that day (note 07). */
export default function Calendar(props: CalendarProps) {
  return <Talk><Days {...props} /></Talk>
}

function Days({ rows: sent, work, camps, minutes, mates, former, companies, holidays, today, me, read, opens, can }: CalendarProps) {
  const router = useRouter()
  const query = useSearchParams()?.toString() ?? ''
  const [waiting, start] = useTransition()
  const { by, isOpen, shut, choose, menu: menuAt } = useDrop()
  const { say, said } = useSay()
  const frame = useFrame()
  const scroller = useRef<HTMLDivElement>(null)
  const room = useRoom(scroller)
  const narrow = !!room && room.w <= PHONE
  const weeks = room ? weeksIn(room.w) : 4

  /** As the address asks, else as it was last seen. */
  const home = () => (/(^|&)view=/.test(query) ? opens.place : seenAs(opens.place, viewKept(MKT_CAL_COOKIE, ['days', 'full', 'co'], opens.place.view), today))
  const [place, setPlace] = useState(home)
  /** Whose, once picked: somebody's id, or everyone's. */
  const [chosen, setChosen] = useState<string | null>(opens.who)
  const [co, setCo] = useState('')
  /** The addresses this page asked for itself, other days to read, until they are here. */
  const [asked, setAsked] = useState<readonly string[]>([])
  const [came, setCame] = useState(query)
  if (came !== query) {
    const own = asked.indexOf(query)
    setCame(query)
    setAsked(own < 0 ? [] : asked.slice(own + 1))
    // Any other — the menu's Calendar pressed far from today — shows what it asks for: the days it had are not read any more.
    if (own < 0) {
      setPlace(home())
      setChosen(opens.who)
      setCo('')
    }
  }
  const who = chosen !== null ? chosen || null : place.view === 'co' && can.all ? null : me

  /** Made here, it is shown here. A recurring task is its first run, and before that one opens the task itself. */
  const [news, setNews] = useState<{ open: string; id: string } | null>(null)
  const onMade = useCallback((it: { open: string; id: string } | undefined) => {
    if (!it) return
    setNews(it)
    markFresh(it.open)
  }, [])
  const onTask = useCallback((l: readonly { open: string; id: string }[]) => onMade(l[0]), [onMade])
  const held = useRef<() => boolean>(() => false)
  const { rows, camps: linked, listOf, talking, again } = useWorkMenu({ rows: sent, mates, camps, minutes, today, holidays, can, say, busy: () => isOpen() || held.current(), onTask })
  const { moved, move, moving } = useMoves(work, say, again)
  const at = useMemo(() => new Map(rows.map(r => [r.key, r])), [rows])
  const people = useMemo(() => new Map([...(former ?? []), ...mates].map(m => [m.id, m])), [former, mates])
  const data = useMemo(() => withMoved(work, moved), [work, moved])
  const plan = useMemo(() => agenda(data, at, { who, co }, today, companies.map(c => c.code)), [data, at, who, co, today, companies])
  const deals = useMemo(() => campsOf(data, co).filter(c => at.has(c.key)), [data, co, at])
  const named = useMemo(() => namedOn(data, co), [data, co])
  const board = useMemo(
    () => (place.view === 'co' ? coRows({ place, weeks, work: data, rows: at, camps: deals, who, co, companies, today }) : []),
    [place, weeks, data, at, deals, who, co, companies, today],
  )
  /** The cards one may take to another day, by the one drawn. */
  const cards = useMemo(() => {
    const all = place.view === 'co' ? board.flatMap(r => r.cells.flatMap(c => c.items)) : [...plan.values()].flat()
    return new Map(all.flatMap(x => (x.card && !moved.has(x.card.id) ? [[x.card.id, x.card] as [string, CalCard]] : [])))
  }, [place.view, board, plan, moved])

  // ── As it was left, before the first paint; a day chosen, what was just made come into view ──
  const [top, setTop] = useState<number | null>(null)
  const toDay = useRef('')
  const toMade = useRef(false)
  const fresh = useFresh()
  const made = [fresh, news?.open === fresh ? news?.id : null].find(k => k && at.has(k)) ?? null
  const bring = () => {
    const el = scroller.current
    const card = toMade.current && el?.querySelector<HTMLElement>('[data-fresh]')
    if (!el || !card) return
    toMade.current = false
    const box = el.getBoundingClientRect()
    const own = card.getBoundingClientRect()
    const k = box.width / el.offsetWidth || 1
    if (own.top < box.top + UNDER_BAR * k || own.bottom > box.bottom - EDGE * k) card.scrollIntoView?.({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' })
  }
  useLayoutEffect(() => {
    const left = leftAt()
    // Asked for something else since: that is what it opens on.
    if (!left || left.query !== query || left.me !== me) return
    setPlace(left.place)
    setChosen(left.who)
    setCo(left.co)
    setTop(left.top)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, [])
  // The list it was left at is drawn with it: before that there was nothing to scroll to.
  useLayoutEffect(() => {
    if (top === null || !scroller.current) return
    scroller.current.scrollTop = top
    setTop(null)
  }, [top])
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    bring()
    const group = toDay.current && el.querySelector<HTMLElement>(`section[data-day="${toDay.current}"]`)
    if (!group) return
    toDay.current = ''
    const box = el.getBoundingClientRect()
    const k = box.width / el.offsetWidth || 1
    el.scrollTo?.({ top: Math.max(0, el.scrollTop + (group.getBoundingClientRect().top - box.top) / k - UNDER_BAR), behavior: reduced() ? 'auto' : 'smooth' })
  })
  const keep = useCallback(() => {
    const left: Left = { me, query, place, who: chosen, co, top: scroller.current?.scrollTop ?? 0 }
    try { sessionStorage.setItem(LEFT, JSON.stringify(left)) } catch { /* a private window: it opens afresh */ }
  }, [me, query, place, chosen, co])
  /** Where a card was just put. */
  const [landed, setLanded] = useState('')
  useEffect(() => {
    if (!landed) return
    const t = window.setTimeout(() => setLanded(''), LANDED)
    return () => window.clearTimeout(t)
  }, [landed])

  // ── What is pointed at: told beside the pointer, its kin and its days light up ──
  const peek = usePeek(useCallback(() => isOpen() || !!talking, [isOpen, talking]))
  const { hide } = peek
  const menuOn = by?.closest<HTMLElement>('[data-row]')?.dataset.row ?? null
  const menuDay = by && !menuOn ? by.closest<HTMLElement>('[data-day]')?.dataset.day ?? null : null
  useEscape(!!peek.on, hide)
  useEffect(() => { if (by || talking) hide() }, [by, talking, hide])
  const on = peek.on ?? menuOn ?? (talking ? rows.find(r => r.code === talking)?.key ?? null : null)
  const deal = on ? linked.find(c => c.id === on) : undefined
  const kin = useMemo(() => new Set(!on ? [] : deal ? [...deal.tasks, ...deal.minutes] : linked.flatMap(c => (c.tasks.includes(on) || c.minutes.includes(on) ? [c.id] : []))), [on, deal, linked])
  const near = peek.on ? at.get(peek.on) : undefined

  // ── Going about ──
  const go = (next: CalPlace) => {
    hide()
    setPlace(next)
    // Other days, or seen another way: from the top, but for a day chosen, which comes there itself.
    if (!toDay.current && scroller.current) scroller.current.scrollTop = 0
    const d = daysIn(next, weeks)
    if (d.from >= read.from && d.to <= read.to) return
    // Days that were not read: read around them.
    const about = offToday(next, today, weeks) ? `d=${next.view === 'full' ? next.month : next.from}` : ''
    setAsked(l => [...l, about])
    start(() => router.replace(`/marketing/calendar${about && `?${about}`}`, { scroll: false }))
  }
  const see = (view: CalView) => {
    writeCookie(MKT_CAL_COOKIE, view === 'days' ? null : view)
    go(seenAs(place, view, today))
  }
  const chooseDay = (day: string) => {
    toDay.current = day
    go({ ...place, day })
  }
  const openDay = (day: string) => {
    toDay.current = day
    writeCookie(MKT_CAL_COOKIE, null)
    go(onDay(place, day, today))
  }

  // ── Something new on a day ──
  // Once it is in, what hides it gives way: whose days, the company, the weeks in view.
  useEffect(() => {
    toMade.current = !!made
    if (!made) return
    if (news && (made === news.open || made === news.id)) {
      const lands = landsOn(data, at, made, place.view, who, today)
      if (co && at.get(made)?.co?.code !== co) setCo('')
      if (lands && lands.who !== who) setChosen(can.all ? EVERYONE : lands.who)
      const next = lands ? showing(place, lands.day, weeks) : place
      if (next !== place) go(next)
    }
    bring()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it comes in
  }, [made])
  const newTask = useNewTask()
  const newCampaign = (preset: NewCampPreset) => openNewCampaign({ ...preset, onMade: c => onMade({ open: c.id, id: c.id }) })
  /** What + makes, for the company in view and on a day of it: a task has it ready by then, a campaign begins then, minutes are of a
   * meeting then. */
  const makes = (day: string): DropItem[] => {
    const all: readonly DropItem[] = frame.make.length ? frame.make : can.create ? [{ name: 'New Task', icon: 'task', href: '/marketing/new' }, { name: 'New Minutes', icon: 'note' }, { name: 'New Campaign', icon: 'ads' }] : []
    return all.map(o => {
      if (o.name === 'New Campaign') return { ...o, href: undefined, do: () => newCampaign({ sub: co || undefined, from: day || undefined }) }
      if (o.name === 'New Minutes') return { ...o, href: undefined, do: () => openNewMinutes({ day: day || undefined }) }
      return o.name === 'New Task' ? { ...o, href: undefined, do: () => newTask({ sub: co || undefined, day: day >= today ? day : undefined }, { onMade: onTask }) } : o
    })
  }
  const newOn = (day: string): DropList => ({ label: longDay(day), items: makes(day) })
  const mayMake = can.create

  const { span, pull } = usePull({
    may: () => mayMake && !isOpen() && !lifted(), from: place.from, weeks, columns: !narrow, co, onStart: hide,
    onPulled: p => newCampaign({ sub: p.co || undefined, from: p.from, until: p.until }),
  })
  const { grab, lifted } = useLift({
    page: peek.page, scroller, card: id => cards.get(id), today, from: place.from, weeks, columns: !narrow, busy: isOpen, onLift: hide, onRefused: say,
    onDrop: (c, day) => {
      setLanded(c.job)
      move(c, at.get(c.job)?.name ?? 'It', day)
    },
  })

  held.current = () => !!span || lifted() || moving()

  /** The stage a line stands for; by company the one in hand, as its sign says. */
  const stageAt = (line: HTMLElement) => {
    const { row: key, step } = line.dataset
    return data.jobs.find(j => j.key === key)?.steps.find(s => (step === undefined ? s.at === 'now' : `${s.idx}` === step)) ?? null
  }
  const menu = useMenu((el, point) => {
    if (lifted()) return null
    const line = el.closest<HTMLElement>('[data-row]')
    if (line) {
      const r = at.get(line.dataset.row ?? '')
      return r ? listOf(line, point, r, stageAt(line)) : null
    }
    const day = el.closest<HTMLElement>('[data-day]')
    return day && mayMake ? { el: day, list: newOn(day.dataset.day ?? '') } : null
  })
  const hands: CalHands = {
    ...menu,
    // The press that closed a list opens nothing: stopped here, before what lies under it hears it.
    onClickCapture: e => {
      menu.onClickCapture(e)
      if (!shut() || (e.target as Element).closest('[aria-haspopup]')) return
      e.preventDefault()
      e.stopPropagation()
    },
    onClick: e => { if ((e.target as Element).closest('[data-row]')) keep() },
    onPointerDown: e => {
      menu.onPointerDown(e)
      pull(e)
      grab(e)
    },
    onPointerOver: e => { if (!span && !lifted()) peek.over(e) },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      menu.onPointerMove(e)
      if (!span && !lifted()) peek.over(e)
    },
    onPointerLeave: peek.out,
    onFocus: (e: FocusEvent<HTMLElement>) => { if (e.target.matches(':focus-visible')) peek.show(e.target.closest<HTMLElement>('[data-row]')) },
    onBlur: peek.out,
  }

  // ── What the views are drawn from ──
  /** Whose something is on the page: a company nothing new is for is asked for only then. */
  const has = useMemo(() => new Set(rows.map(r => r.co?.code)), [rows])
  const dots = useMemo(() => new Map(companies.map(c => [c.code, { '--mv-camp': c.dot } as CSSProperties])), [companies])
  const seen: CalSeen = {
    today, rows: at, mates: people,
    colour: code => (code && dots.get(code)) || {},
    look: key => ({ 'data-on': key === on || undefined, 'data-kin': kin.has(key) || undefined, 'data-fresh': key === made || key === landed || undefined }),
  }
  const lit = span ?? (deal && place.view === 'days' ? { from: deal.from, until: deal.until, co: '', style: seen.colour(deal.co.code) } : null)
  const wall = room && !narrow ? room.h - BESIDE_WALL : null
  const days = daysIn(place, weeks)
  const fits = narrow ? 7 : linesThatFit(wall ?? 774, (daysBetween(days.from, days.to) + 1) / 7)
  const more = (e: MouseEvent<HTMLElement>, day: string, entries: readonly CalEntry[]) =>
    choose(e, { label: longDay(day), look: s.dayList, body: ({ close }) => <DayList entries={entries} seen={seen} close={() => { keep(); close() }} /> })
  const restOf = (e: MouseEvent<HTMLElement>, l: readonly CalCamp[]) =>
    choose(e, { label: 'Campaigns', items: l.map(c => ({ name: c.name, icon: 'ads' as const, note: daySpan(c.from, c.until), href: at.get(c.key)?.href })) })

  const nav = <CalNav says={spanWords(place, weeks)} off={offToday(place, today, weeks)} onTurn={by_ => go(turned(place, by_, weeks))} onToday={() => go(homePlace(place.view, today))} />
  const picks = (
    <CalPicks
      who={who ? people.get(who) ?? null : null} co={companies.find(c => c.code === co) ?? null} view={place.view} onView={see}
      onWho={e => choose(e, {
        label: 'Whose days', now: who ?? EVERYONE, pick: v => { hide(); setChosen(v) },
        items: [
          ...(can.all ? [{ v: EVERYONE, name: 'Everyone', icon: 'team' as const }] : []),
          ...mates.map(m => ({ v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: mateNote(m) })),
        ],
      })}
      onCo={e => choose(e, { label: 'Company', now: co, pick: v => { hide(); setCo(v) }, items: [{ v: '', name: 'All companies' }, ...companies.filter(c => !c.closed || c.code === co || has.has(c.code)).map(c => ({ v: c.code, name: c.name }))] })}
    />
  )
  const bar = useMemo(() => ({ ...frame, make: frame.make.length ? makes(place.view === 'days' ? place.day : '') : frame.make }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what + makes, for the day and the company in view
    [frame, place.view, place.day, co])
  const page = {
    className: `${s.view} ${{ days: s.plan, full: '', co: s.time }[place.view]}`, 'data-wait': waiting || undefined, 'aria-busy': waiting || undefined,
    style: { ...(room ? { '--h': `${room.h}px` } : {}), '--weeks': weeks } as CSSProperties, ...hands,
  }
  return (
    <FrameProvider value={bar}>
      <MvPage
        title="Calendar"
        short={spanWords(place, weeks)}
        page={peek.page}
        scroller={scroller}
        onScroll={peek.moved}
        beside={nav}
        tools={picks}
        over={
          <>
            {near && hasLook(near) ? <CampLook box={peek.look} row={near} named /> : near ? <AuditLook box={peek.look} row={near} named /> : null}
            {said}
          </>
        }
      >
        <div className={s.row}>{nav}{picks}</div>
        <div {...page} data-low={(room && room.h <= LOW) || undefined}>
          {place.view === 'days' ? (
            <DayByDay place={place} plan={plan} camps={deals} named={named} lit={lit} seen={seen} onDay={chooseDay} onNew={mayMake ? (e, day) => choose(e, newOn(day)) : null} menuDay={menuDay} />
          ) : place.view === 'full' ? (
            <FullMonth
              place={place} plan={plan} camps={deals} named={named} lit={span} fits={fits} room={wall} seen={seen} onAll={more} onCamps={restOf}
              onDay={(e, day) => {
                // Pressed, a day offers what is new on it; on a phone, and for whoever makes nothing, it opens.
                if (narrow || !mayMake) return openDay(day)
                const box = e.currentTarget.getBoundingClientRect()
                menuAt({ clientX: e.detail ? e.clientX : box.left + 12, clientY: e.detail ? e.clientY : box.top + 30, preventDefault: () => undefined }, e.currentTarget, newOn(day))
              }}
            />
          ) : (
            <ByCompany board={board} from={place.from} weeks={weeks} lit={span} seen={seen} />
          )}
        </div>
        {offToday(place, today, weeks) ? <button type="button" className={`${f.glass} ${s.back}`} onClick={() => go(homePlace(place.view, today))}>Today</button> : null}
      </MvPage>
    </FrameProvider>
  )
}
