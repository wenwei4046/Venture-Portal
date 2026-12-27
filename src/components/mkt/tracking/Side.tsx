'use client'

import type { MouseEvent, ReactNode, RefObject } from 'react'
import Link from 'next/link'
import { sayDays, type Days } from '@/lib/marketing/range'
import {
  agoWords, answerTime, answerTimes, askedWords, chartOf, d1, daysByCo, dayWords, doneIn, dueOf, figOf, hasLeft, heroOf, hoursWords, isFree, jobsOf, jobWords, kindsOf, leftWords, many, nextFree, percent,
  TEAM, waitsFor, waitsLong, type Figure as FigureKey, type Mood, type SidePage, type Somebody, type Track, type TrackDone, type TrackJob, type TrackPerson,
} from '@/lib/marketing/tracking'
import { taskHref } from '@/lib/marketing/work-list'
import { useDrop, type DropItem } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import { Bars, Bell, Figure, Letter, type Bells } from './parts'
import s from './tracking.module.css'
import type { TrackAt } from './useTrackAt'

// Beside the list: the team or one person — the figure, its weeks, and lines that each lead one step deeper: their jobs,
// what waits for a yes, where days were lost, what was sent back, the companies. On a narrow window it stands over the list.

export interface SideGo {
  /** One level deeper. */
  page: (page: SidePage) => void
  /** Somebody else at this level. */
  person: (id: string) => void
  co: (code: string) => void
  /** The next four weeks. */
  next: () => void
  up: () => void
  shut: () => void
}
interface Props {
  t: Track
  at: TrackAt
  k: FigureKey
  bells: Bells
  go: SideGo
  box: RefObject<HTMLElement | null>
  body: RefObject<HTMLDivElement | null>
  waiting: boolean
}

export default function Side({ t, at, k, bells, go, box, body, waiting }: Props) {
  const one = at.who ? t.data.people.find(p => p.id === at.who) ?? null : null
  const who = one?.id ?? TEAM
  return (
    <aside
      className={`${s.tone} ${s.side}`}
      ref={box}
      data-figure={k}
      data-one={one ? '' : undefined}
      data-open={at.side || undefined}
      data-wait={waiting || undefined}
      aria-label={one?.name ?? 'Team'}
      tabIndex={-1}
    >
      <header className={s.head}>
        {at.page ? <button type="button" className={`${f.round} ${s.up}`} title="Back" aria-label="Back" onClick={go.up}><Icon name="left" /></button> : null}
        {one ? <Letter of={one} /> : null}
        <div>
          <h2>{one?.name ?? 'Team'}</h2>
          {one?.left !== undefined ? <small title={one.role || undefined}>{leftWords(one)}</small> : one?.role ? <small title={one.role}>{one.role}</small> : null}
        </div>
        <button type="button" className={`${f.round} ${s.shut}`} title="Close" aria-label="Close" onClick={go.shut}><Icon name="x" /></button>
      </header>
      <div className={s.body} ref={body}>
        {at.page === 'yes' ? <Waiting t={t} who={who} bells={bells} />
          : at.page === 'co' ? <Companies t={t} who={who} go={go} />
          : <Overall t={t} who={who} k={k} page={at.page} bells={bells} go={go} />}
      </div>
    </aside>
  )
}

// ── A line ──────────────────────────────────────────────────────────────────

interface LineProps {
  name: string
  sub?: string
  v?: string
  tone?: 'late' | 'amber'
  tip?: string
  dot?: Mood
  face?: Pick<Somebody, 'name' | 'hue'>
  faces?: readonly TrackPerson[]
  /** 0–1: a thin bar under the words. */
  bar?: number
  on?: boolean
  two?: boolean
  href?: string
  /** What brings the focus back to it from the page it leads to. */
  from?: SidePage
  onPress?: (e: MouseEvent<HTMLElement>) => void
  /** Opens a list rather than a page. */
  opens?: boolean
  /** Leads one step deeper. */
  more?: boolean
  bell?: ReactNode
}
function Line({ name, sub, v, tone, tip, dot, face, faces, bar, on, two, href, from, onPress, opens, more = !!onPress && !opens, bell }: LineProps) {
  return (
    <div className={`${s.line}${href || onPress ? ` ${s.press}` : ''}${two ? ` ${s.two}` : ''}`} title={tip} data-on={on || undefined}>
      {dot ? <i className={s.dot} data-mood={dot} /> : null}
      {face ? <Letter of={face} /> : null}
      <div className={s.what}>
        {href ? <Link href={href} prefetch={false}>{name}</Link>
          : onPress ? <button type="button" onClick={onPress} aria-pressed={on} aria-haspopup={opens ? 'menu' : undefined} data-from={from}>{name}</button>
          : <b>{name}</b>}
        {sub ? <small>{sub}</small> : null}
        {bar !== undefined ? <span className={s.thin}><i style={{ width: `${(bar * 100).toFixed(1)}%` }} /></span> : null}
      </div>
      {faces?.length ? <span className={s.faces}>{faces.map(x => <Letter key={x.id} of={x} />)}</span> : null}
      {v ? <span className={`${s.val}${tone ? ` ${s[tone]}` : ''}`}>{v}</span> : null}
      {bell}
      {more ? <Icon name="right" /> : null}
    </div>
  )
}
const Group = ({ name, children }: { name?: string; children: ReactNode }) => (
  <section className={s.group}>
    {name ? <h3>{name}</h3> : null}
    <div>{children}</div>
  </section>
)

/** The stages somebody finished, as a list opens them: each leads to its task. */
const jobItems = (t: Track, l: readonly TrackDone[], note: (d: TrackDone) => string, whose: boolean): DropItem[] =>
  l.map(d => {
    const by = whose ? t.data.people.find(p => p.id === d.who) : undefined
    return {
      v: `${d.code} ${d.stage}`, name: d.name, note: note(d), href: taskHref(d.code), co: whose ? undefined : t.data.cos.find(c => c.id === d.sub),
      face: by ? { letter: by.name.charAt(0), hue: by.hue } : undefined,
    }
  })
const over = (d: TrackDone) => (d.idle ? 'Handed in before' : d.over ? `${d1(d.over)} d over` : d.timed ? 'On time' : '–')
const NOTE: Record<FigureKey, (d: TrackDone) => string> = { p: d => `${d1(d.plan)} d`, t: over, f: d => (d.ver > 1 ? `${d.ver - 1}×` : 'At once') }

// ── The figure, and what leads on from it ───────────────────────────────────

function Overall({ t, who, k, page, bells, go }: { t: Track; who: string; k: FigureKey; page: 't' | 'f' | null; bells: Bells; go: SideGo }) {
  const { choose } = useDrop()
  const hero = heroOf(t, k, who)
  const chart = chartOf(t, k, who)
  const team = who === TEAM
  /** What was finished in these days: for first-time OK, what needed a yes. */
  const show = (e: MouseEvent<HTMLElement>, days: Days) => {
    const l = doneIn(t, who, days, k).sort((a, b) => b.day.localeCompare(a.day) || a.code.localeCompare(b.code))
    const label = sayDays(days, t.data.today)
    choose(e, { label, items: l.length ? jobItems(t, l, NOTE[k], team) : [{ name: 'Nothing finished', off: true }] })
  }
  return (
    <>
      <Figure hero={hero} line />
      <Bars chart={chart} onOpen={(e, c) => { if (c.days) show(e, c.days) }} />
      {page ? <Behind t={t} who={who} page={page} go={go} /> : team ? <TeamLines t={t} go={go} /> : <PersonLines t={t} who={who} bells={bells} go={go} />}
    </>
  )
}

function TeamLines({ t, go }: { t: Track; go: SideGo }) {
  const now = figOf(t, TEAM, t.days)
  const free = t.data.people.filter(p => isFree(t, p.id))
  return (
    <Group>
      <Line name="On time" v={percent(now.t)} tip={heroOf(t, 't', TEAM).tip} from="t" onPress={() => go.page('t')} />
      <Line name="First-time OK" v={percent(now.f)} tip={heroOf(t, 'f', TEAM).tip} from="f" onPress={() => go.page('f')} />
      <Line name="Waiting for a yes" v={String(waitsFor(t, TEAM).length)} from="yes" onPress={() => go.page('yes')} />
      <Line name="Days by company" from="co" onPress={() => go.page('co')} />
      <Line
        name="Free now" v={free.length ? undefined : '–'} faces={free.slice(0, 5)} onPress={go.next}
        tip={free.length ? `${free.map(p => p.name).join(', ')}\nNothing in hand, nothing to approve` : 'Everybody has work in hand'}
      />
    </Group>
  )
}

function PersonLines({ t, who, bells, go }: { t: Track; who: string; bells: Bells; go: SideGo }) {
  const now = figOf(t, who, t.days)
  const jobs = jobsOf(t, who)
  const waits = waitsFor(t, who).length
  const answered = t.data.answers.some(a => a.who === who)
  return (
    <>
      {jobs.length ? (
        <Group>
          {jobs.map(j => (
            <Line
              key={j.code} two name={j.name} sub={jobWords(j, t)} v={dueOf(j, t)} tone={j.theirs ? 'late' : undefined} dot={j.mood} tip={j.why || undefined} href={taskHref(j.code)}
              bell={j.days || j.slow || j.yes ? <Bell job={j} t={t} bells={bells} /> : null}
            />
          ))}
        </Group>
      ) : null}
      <Group>
        {waits || answered ? <Line name="To approve" v={String(waits)} from="yes" onPress={() => go.page('yes')} /> : null}
        <Line name="On time" v={percent(now.t)} tip={heroOf(t, 't', who).tip} from="t" onPress={() => go.page('t')} />
        <Line name="First-time OK" v={percent(now.f)} tip={heroOf(t, 'f', who).tip} from="f" onPress={() => go.page('f')} />
        {hasLeft(t, who) ? null : <Line name="Next free" v={isFree(t, who) ? 'Now' : nextFree(t, who)} tip="The next four weeks" onPress={go.next} />}
      </Group>
    </>
  )
}

/** Where the days were lost, or what was sent back: the team's lines lead to whose it is, a person's open the jobs. */
function Behind({ t, who, page, go }: { t: Track; who: string; page: 't' | 'f'; go: SideGo }) {
  const { choose } = useDrop()
  const kinds = kindsOf(t, page, who)
  if (!kinds.length) {
    const now = figOf(t, who, t.days)
    const none = page === 't' ? (now.timed ? 'Everything on time' : now.n && 'Nothing that counts here') : now.asked ? 'Nothing was sent back' : now.n && 'Nothing that needs approval'
    return <p className={s.nothing}>{none || 'Nothing finished in these days'}</p>
  }
  return (
    <Group name={page === 't' ? 'Days late' : 'Sent back'}>
      {kinds.map(x => {
        const by = who === TEAM ? t.data.people.find(p => p.id === x.who) : undefined
        return (
          <Line
            key={x.key} two name={x.stage} sub={by?.name} face={by} v={page === 't' ? `${d1(x.n)} d` : `${x.n}×`} bar={x.n / kinds[0].n} more={false}
            tip={`${by ? `${by.name}, ` : ''}${x.stage}\n${x.tip}`} opens={!by}
            onPress={e => (by ? go.person(by.id) : choose(e, { label: x.stage, items: jobItems(t, x.jobs, NOTE[page], false) }))}
          />
        )
      })}
    </Group>
  )
}

// ── Who is waited for, and the companies ────────────────────────────────────

const Top = ({ name, v, line, tip }: { name: string; v: string; line: string; tip?: string }) => (
  <Figure hero={{ name, v, line, tip: tip ?? '', was: null }} line />
)

function Waiting({ t, who, bells }: { t: Track; who: string; bells: Bells }) {
  const team = who === TEAM
  const waits = waitsFor(t, who)
  const mean = answerTime(t, who)
  const times = team ? answerTimes(t) : []
  const sent = (j: TrackJob) => `${j.stage} by ${j.doer?.name ?? '–'}${j.yesSince ? `, with ${j.yes?.name ?? '–'} since ${dayWords(j.yesSince)}` : ''}`
  return (
    <>
      <Top name={team ? 'Waiting for a yes' : 'To approve'} v={String(waits.length)} line={mean === null ? '' : `Answered in ${hoursWords(mean)} on average`} />
      {waits.length ? (
        <Group>
          {waits.map(j => (
            <Line
              key={j.code} two name={j.name} face={team && j.yes ? j.yes : undefined} href={taskHref(j.code)} tip={sent(j)}
              sub={team ? `${j.yes?.name ?? '–'} · ${j.co?.name ?? 'Marketing'}` : askedWords(j)}
              v={agoWords(j.yesSince, t.now).replace(/(\d)([a-z])/, '$1 $2')} tone={j.theirs ? 'late' : waitsLong(j.yesSince, t) ? 'amber' : undefined} bell={<Bell job={j} t={t} bells={bells} />}
            />
          ))}
        </Group>
      ) : <p className={s.nothing}>Nothing is waiting</p>}
      {times.length ? (
        <Group name="Average answer">
          {times.map(a => {
            const p = t.data.people.find(x => x.id === a.who)
            return <Line key={a.who ?? a.name} name={a.name} face={{ name: a.name, hue: p?.hue ?? null }} v={hoursWords(a.hours / a.n)} tip={`${many(a.n, 'answer')}, office hours`} />
          })}
        </Group>
      ) : null}
    </>
  )
}

function Companies({ t, who, go }: { t: Track; who: string; go: SideGo }) {
  const l = daysByCo(t, who)
  const sum = l.reduce((a, x) => a + x.plan, 0)
  return (
    <>
      <Top name="Days by company" v={`${d1(sum)} d`} line={sayDays(t.days, t.data.today)} tip={`${many(sum, 'day')} of work finished`} />
      {l.length ? (
        <Group>
          {l.map(({ co, plan }) => {
            const on = t.co?.id === co.id
            return (
              <Line
                key={co.id} two name={co.name} v={`${d1(plan)} d`} bar={plan / l[0].plan} on={on} more={false} onPress={() => go.co(on ? '' : co.code)}
                tip={`${co.name}: ${many(plan, 'day')} of work, ${Math.round((plan / sum) * 100)}% of what was finished`}
              />
            )
          })}
        </Group>
      ) : <p className={s.nothing}>Nothing finished in these days</p>}
    </>
  )
}
