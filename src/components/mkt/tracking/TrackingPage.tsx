'use client'

import { useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition, type MouseEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useEscape } from '@/components/hrv/overlay'
import { nudgeMkt } from '@/lib/marketing/actions'
import { daysWord, type Days } from '@/lib/marketing/range'
import { calledName } from '@/lib/marketing/shell'
import {
  chartOf, heroOf, nudgeTo, TEAM, tilesOf, trackDays, trackOf, type Figure as FigureKey, type Mood, type Tracking, type TrackJob, type TrackRuns, type TrackSort,
} from '@/lib/marketing/tracking'
import CoMark from '../frame/CoMark'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import RangePick from '../frame/RangePick'
import { useSay } from '../frame/Say'
import f from '../frame/frame.module.css'
import { Figure, Mini, MoodSign, type Bells } from './parts'
import People from './People'
import Side, { type SideGo } from './Side'
import s from './tracking.module.css'
import { useTrackAt, type TrackAt } from './useTrackAt'

// The Tracking Dashboard (Marketing View v2, 2026-12-27 — note 16): three tiles of how the jobs stand, everybody with what
// they finished against the plan, and beside them the team or one person. The managers' alone. What is on it follows its
// address (useTrackAt.ts); the days and the company are read again by the server, the rest is worked out here from what it
// sent (lib/marketing/tracking.ts).

const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce), (max-width: 640px)').matches
const EASE = 'cubic-bezier(.2, .8, .2, 1)'

export default function TrackingPage({ data, runs, co, now, may }: {
  data: Tracking
  runs: TrackRuns
  /** The company its address names. */
  co: string | null
  /** When it was read. */
  now: string
  /** Whether this viewer nudges: nobody does while viewing as somebody. */
  may: boolean
}) {
  const router = useRouter()
  const { choose } = useDrop()
  const { say, said } = useSay()
  // The days and the company asked for that are not here yet: they are said in the bar at once.
  const [waiting, start] = useTransition()
  const [wish, setWish] = useOptimistic<{ days: Days; co: string | null } | null>(null)
  const again = useRef(wish)
  const { at, go, turn, back } = useTrackAt(() => { again.current = wish })
  const t = useMemo(() => trackOf(data, runs, co, new Date(now)), [data, runs, co, now])
  const k: FigureKey = at.page === 't' || at.page === 'f' ? at.page : 'p'

  // ── The days and the company: asked of the server ──
  const days = wish?.days ?? runs.days
  const whose = wish ? wish.co : t.co?.code ?? null
  const ask = (next: { days?: Days; co?: string | null }) => {
    const to = { days, co: whose, ...next }
    const q = new URLSearchParams(window.location.search)
    if (daysWord(to.days) === daysWord(trackDays(data.today, data.first))) q.delete('days')
    else q.set('days', daysWord(to.days))
    if (to.co) q.set('co', to.co)
    else q.delete('co')
    start(() => {
      setWish(to)
      router.replace(`${window.location.pathname}${q.size ? `?${q}` : ''}`, { scroll: false })
    })
  }

  // A step taken meanwhile is there at once; Next drops what it was fetching for it, so it is asked for again.
  useLayoutEffect(() => {
    const was = again.current
    again.current = null
    if (was) ask(was)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a step is on the page
  }, [at])

  // ── A nudge: the bell is a tick at once, a bell again if it could not go; whom it told only the database says — the job may
  // have gone on to somebody else since the page was read ──
  const [rung, setRung] = useState<ReadonlyMap<string, string>>(new Map())
  const ring = (job: TrackJob) => {
    if (!nudgeTo(job, t) || rung.has(job.code)) return
    setRung(was => new Map(was).set(job.code, ''))
    const failed = (why: string) => {
      setRung(was => new Map([...was].filter(([code]) => code !== job.code)))
      say(why)
    }
    void (job.part ? nudgeMkt(job.project, job.part) : nudgeMkt(job.project)).then(
      r => {
        if (!r.ok) return failed(r.reason)
        const name = calledName(r.who)
        setRung(was => new Map(was).set(job.code, name))
        say(r.already ? `${name} was nudged within the hour` : `Nudged ${name}`)
      },
      () => failed('The nudge could not be sent. Please try again.'),
    )
  }
  const bells: Bells = { may, rung, ring }

  // ── The list and the side ──
  const list = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const sumRef = useRef<HTMLButtonElement>(null)
  /** Whether the side stands over the list: a narrow window. */
  const over = () => !!side.current && getComputedStyle(side.current).getPropertyValue('--over').trim() === '1'
  const team = { only: null, who: '', page: null, side: false }
  const up = () => (at.page ? back({ page: null }) : back(team))
  const shut = () => back(team)
  const show = (id: string, step?: boolean) => {
    if (at.who === id && !at.only && !step) return shut()
    // On time and first-time OK go along from one person to the next; the pages without a figure do not.
    const page = k === 'p' ? null : at.page
    if (at.who || step) turn({ who: id, page })
    else go({ who: id, page, only: null })
  }
  const pick = (mood: Mood) => {
    if (at.only === mood) return back({ only: null })
    const to = { only: mood, see: 'now' as const, who: '', page: null }
    if (at.only) turn(to)
    else go(to)
  }
  const sort = (by: TrackSort) => turn(at.by === by ? { down: !at.down } : { by, down: by === 'mark' })
  const see = (v: TrackAt['see']) => turn({ see: v, only: null })
  const sideGo: SideGo = {
    page: page => go({ page, side: true }),
    person: id => go({ who: id, page: at.page }),
    co: code => ask({ co: code || null }),
    next: () => turn({ see: 'next', only: null, side: false }),
    up, shut,
  }
  // Where one is stands in the address: a step of the history as it is.
  useEscape(!!at.only || !!at.who || !!at.page || at.side, () => (at.only ? back({ only: null }) : up()), true)
  // Over the list, a press beside it closes it.
  useEffect(() => {
    if (!at.side) return
    const away = (e: globalThis.MouseEvent) => {
      const el = e.target as Element
      if (el.isConnected && el.closest('[data-mv-scroll]') && !el.closest('header, [data-own]') && over()) shut()
    }
    document.addEventListener('click', away)
    return () => document.removeEventListener('click', away)
  })

  // Other rows come up softly.
  const rows = `${at.see}|${at.only}|${t.co?.code}`
  const rowsWas = useRef(rows)
  useLayoutEffect(() => {
    if (rowsWas.current === rows) return
    rowsWas.current = rows
    if (calm()) return
    list.current?.querySelectorAll<HTMLElement>('[data-row]').forEach((r, i) =>
      r.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: Math.min(i, 16) * 14, fill: 'backwards', easing: EASE }))
  }, [rows])
  // A step deeper comes in from the right, a step back from the left. The keys follow: into the side where it opens over the
  // list, back to the name it was opened from, or to the line a page was opened from.
  const place = `${at.who}|${at.page ?? ''}|${at.side}`
  const placeWas = useRef(place)
  useLayoutEffect(() => {
    const was = placeWas.current
    if (was === place) return
    placeWas.current = place
    const [who, page, open] = was.split('|')
    const deep = (w: string, p: string | null) => (p ? 2 : w ? 1 : 0)
    const d = deep(at.who, at.page) - deep(who, page)
    if (side.current) side.current.scrollTop = 0
    if (!calm()) {
      body.current?.animate?.([{ opacity: 0, transform: `translateX(${d > 0 ? 18 : d < 0 ? -18 : 0}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE })
    }
    const el = document.activeElement
    const lost = !el || el === document.body
    // What was pressed is gone, the side holds the focus itself, or it covered the list: they have to be put somewhere.
    const loose = lost || el === side.current || over()
    const to = at.side && open !== 'true' && over() ? side.current
      : loose && page && !at.page ? side.current?.querySelector<HTMLElement>(`[data-from="${page}"]`)
      : loose && who && !at.who ? list.current?.querySelector<HTMLElement>(`[data-name="${who}"]`)
      : loose && !at.side && open === 'true' ? sumRef.current
      : lost ? side.current : null
    to?.focus({ preventScroll: true })
  }, [place, at.who, at.page, at.side])

  // ── The bar ──
  const views = (look: string) => (
    <div className={`${f.seg} ${f.words} ${look}`} role="group" aria-label="Show">
      <button type="button" aria-pressed={at.see === 'now'} onClick={() => see('now')}>Now</button>
      <button type="button" aria-pressed={at.see === 'next'} onClick={() => see('next')}>Next 4 weeks</button>
    </div>
  )
  const mark = data.cos.find(c => c.code === whose) ?? null
  // One nothing new is for is asked for only while something of it is on the page.
  const has = (co: string) => [data.jobs, data.done, data.load].some(l => l.some(x => x.sub === co))
  const companies = (look: string, all: string) => (
    <button
      type="button"
      className={`${s.whose} ${look}`}
      title="Company"
      aria-haspopup="listbox"
      onClick={(e: MouseEvent<HTMLElement>) => choose(e, {
        label: 'Company', now: whose ?? '', pick: v => ask({ co: v || null }),
        items: [{ v: '', name: 'All companies', icon: 'all' }, ...data.cos.filter(c => (c.active && (!c.closed || has(c.id))) || c.code === whose).map(c => ({ v: c.code, name: c.name, co: c }))],
      })}
    >
      {mark ? <CoMark co={mark} className={s.mark} /> : <><Icon name="all" /><span>{all}</span></>}
      <Icon name="pick" />
    </button>
  )
  const sum = heroOf(t, 'p', TEAM)
  const tiles = tilesOf(t)
  return (
    <MvPage
      title="Tracking Dashboard"
      short="Tracking"
      beside={views(s.inBar)}
      tools={
        <>
          {companies(s.inBar, 'All companies')}
          <span className={s.days}><RangePick days={days} today={data.today} first={data.first} onPick={d => ask({ days: d })} /></span>
        </>
      }
      over={
        <>
          <Side t={t} at={at} k={k} bells={bells} go={sideGo} box={side} body={body} waiting={waiting} />
          {said}
        </>
      }
    >
      <div className={`${s.tone} ${s.main}`} data-figure={k} data-wait={waiting || undefined}>
        <div className={s.phone} data-own="">{views(s.see)}{companies('', 'All')}</div>
        <button type="button" className={s.sum} ref={sumRef} title={sum.tip} onClick={() => go({ ...team, side: true })} data-own="">
          <Figure hero={sum} />
          <Mini chart={chartOf(t, 'p', TEAM)} />
          <Icon name="right" />
        </button>
        <div className={s.tiles} role="group" aria-label={`${t.open.length} open ${t.open.length === 1 ? 'job' : 'jobs'}`} data-own="">
          {tiles.map(x => (
            <button key={x.v} type="button" className={s.tile} data-mood={x.v} data-zero={!x.n || undefined} title={x.tip} aria-pressed={at.only === x.v} onClick={() => pick(x.v)}>
              <MoodSign mood={x.v} />
              <b>{x.n}</b>
              <span>{x.name}</span>
            </button>
          ))}
        </div>
        <People t={t} at={at} k={k} box={list} bells={bells} onPerson={show} onSort={sort} onAll={() => back({ only: null })} />
      </div>
    </MvPage>
  )
}
