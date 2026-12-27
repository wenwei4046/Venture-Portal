'use client'

import type { CSSProperties, KeyboardEvent, MouseEvent, RefObject } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  askedWords, cellsOf, dueWords, jobsIn, jobWords, markName, peopleRows, weekHeads, type Cell, type Figure as FigureKey, type Track, type TrackJob,
} from '@/lib/marketing/tracking'
import { taskHref } from '@/lib/marketing/work-list'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import { Bell, hasBell, Letter, type Bells } from './parts'
import s from './tracking.module.css'
import type { TrackAt } from './useTrackAt'

// The list of the Tracking Dashboard: everybody with the figure that is shown, what they work on and until when — or the
// next four weeks, a cell a day — or, a tile pressed, the jobs that stand so.

interface Props {
  t: Track
  at: TrackAt
  k: FigureKey
  box: RefObject<HTMLDivElement | null>
  bells: Bells
  /** Shows somebody beside the list; `step`: walking the names with the arrows. */
  onPerson: (id: string, step?: boolean) => void
  onSort: (by: TrackAt['by']) => void
  onAll: () => void
}

const NAME = '[data-name]'
/** The arrows go from name to name; with somebody shown, they show whoever they come to. */
function walk(e: KeyboardEvent<HTMLElement>, show: ((id: string) => void) | null) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>(NAME)]
  const i = all.indexOf(document.activeElement as HTMLElement)
  if (i < 0) return
  e.preventDefault()
  const to = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
  to.focus()
  if (show && to !== all[i]) show(to.dataset.name ?? '')
}

export default function People(p: Props) {
  return p.at.only ? <Jobs {...p} mood={p.at.only} /> : <Team {...p} />
}

function Team({ t, at, k, box, onPerson, onSort }: Props) {
  const next = at.see === 'next'
  const rows = peopleRows(t, k, at.by, at.down).filter(r => !next || r.person.left === undefined)
  const cap = (by: TrackAt['by'], name: string, first: boolean) => {
    const on = at.by === by
    const sign = <Icon name={on && !at.down ? 'mup' : 'mdown'} />
    return (
      <button type="button" className={s.cap} aria-pressed={on} onClick={() => onSort(by)}>
        {first ? null : sign}{name}{first ? sign : null}
      </button>
    )
  }
  return (
    <div
      className={s.list}
      ref={box}
      style={{ '--rows': rows.length } as CSSProperties}
      role="group"
      aria-label="Team"
      onKeyDown={e => walk(e, at.who ? id => onPerson(id, true) : null)}
      data-own=""
    >
      <div className={s.caps}>
        {cap('mark', markName(t, k), true)}
        {next ? (
          <span className={s.weeks}>{weekHeads(t).map(w => <span key={w.word} style={{ '--n': w.n } as CSSProperties}>{w.word}</span>)}</span>
        ) : (
          <>
            <span className={s.capJob}>Working on</span>
            {cap('due', 'Due', false)}
          </>
        )}
      </div>
      {rows.map(r => {
        const on = at.who === r.person.id
        const { ring } = r
        return (
          <div key={r.person.id} className={s.row} data-row="" data-on={on || undefined} onClick={() => onPerson(r.person.id)}>
            <span className={s.ring} style={{ '--v': (ring ?? 0).toFixed(3) } as CSSProperties} data-lap={(ring ?? 0) > 1.004 || undefined} data-empty={!ring || undefined} aria-hidden="true">
              <Letter of={r.person} />
            </span>
            <div className={s.who} title={r.tip}>
              {/* Its press is the row's. */}
              <button type="button" className={s.name} data-name={r.person.id} aria-pressed={on}>{r.name}</button>
              <b>{r.hero.v}</b>
            </div>
            {next ? <Cells cells={cellsOf(t, r.person.id)} /> : (
              <>
                <div className={s.job}>
                  <b className={r.idle ? s.idle : undefined}>{r.job}</b>
                  <small>{r.sub}</small>
                </div>
                <div className={s.due}>
                  <span className={r.dueTone === 'late' ? s.late : r.dueTone === 'free' ? s.free : undefined}>{r.due}</span>
                  {r.moods.length ? <span className={s.dots} title={r.moodTip} role="img" aria-label={r.says}>{r.moods.map((m, i) => <i key={i} data-mood={m} />)}</span> : null}
                </div>
              </>
            )}
          </div>
        )
      })}
      {rows.length ? null : <p className={s.none}>Nothing here</p>}
      {next ? (
        <p className={s.key} aria-hidden="true">
          <span><i />Free</span><span><i data-key="full" />Full day</span><span><i data-key="over" />Too much</span><span><i data-key="away" />Away</span>
        </p>
      ) : null}
    </div>
  )
}

/** Somebody's four weeks, a cell a working day; pressed, one opens the jobs it holds. */
function Cells({ cells }: { cells: readonly Cell[] }) {
  const { choose } = useDrop()
  const open = (e: MouseEvent<HTMLElement>, c: Cell) => {
    e.stopPropagation()
    choose(e, { label: c.head, items: c.jobs.map(j => ({ v: `${j.code} ${j.stage}`, name: j.name, note: j.stage, co: j.co ?? undefined, href: taskHref(j.code) })) })
  }
  return (
    <div className={s.cells}>
      {cells.map(c => {
        const t = c.much > 1 ? Math.min(1, 0.35 + (c.much - 1) * 0.55) : c.much
        const look = {
          className: s.cell, title: c.tip, style: { '--t': `${Math.round(t * 100)}%` } as CSSProperties,
          'data-monday': c.monday || undefined, 'data-away': c.away || undefined, 'data-much': !c.jobs.length ? undefined : c.much > 1 ? 'over' : 'some',
        }
        return c.jobs.length
          ? <button key={c.day} type="button" {...look} aria-label={c.tip} aria-haspopup="menu" onClick={e => open(e, c)} />
          : <span key={c.day} {...look} role="img" aria-label={c.tip} />
      })}
    </div>
  )
}

/** The jobs that stand one way, whoever has them: the soonest due first. */
function Jobs({ t, box, bells, mood, onPerson, onAll }: Props & { mood: NonNullable<TrackAt['only']> }) {
  const router = useRouter()
  const jobs = jobsIn(t, mood)
  // Nobody is nudged about what is on track.
  const bell = (j: TrackJob) => mood !== 'ok' && hasBell(j, t, bells)
  const open = (e: MouseEvent<HTMLElement>, j: TrackJob) => {
    if (e.defaultPrevented || (e.target as Element).closest('a, button')) return
    if (e.metaKey || e.ctrlKey) window.open(taskHref(j.code), '_blank')
    else router.push(taskHref(j.code))
  }
  return (
    <div
      className={`${s.list} ${s.jobs}${jobs.some(bell) ? ` ${s.pings}` : ''}`}
      ref={box}
      style={{ '--rows': jobs.length } as CSSProperties}
      role="group"
      aria-label="Jobs"
      onKeyDown={e => walk(e, null)}
      data-own=""
    >
      <div className={s.caps}>
        <button type="button" className={s.all} title="Everybody" aria-label="Back to everybody" onClick={onAll}><Icon name="left" /><span>Everybody</span></button>
        <span className={s.capJob}>Working on</span>
        <span>Due</span>
      </div>
      {jobs.map(j => {
        // Late with a yes: it stands under whoever has to say it.
        const asked = j.days ? j.yes : null
        const by = asked ?? j.doer
        const known = by && t.data.people.find(x => x.id === by.id)
        return (
          <div key={j.code} className={s.row} data-row="" onClick={e => open(e, j)}>
            <span className={s.plain} aria-hidden="true"><Letter of={by ?? { name: '–', hue: null }} /></span>
            <div className={s.who} title={known?.role || undefined}>
              {known
                ? <button type="button" className={s.name} data-name={known.id} onClick={() => onPerson(known.id)}>{by?.name}</button>
                : <span className={s.name}>{by?.name ?? '–'}</span>}
            </div>
            <div className={s.job}>
              <Link href={taskHref(j.code)} prefetch={false}>{j.name}</Link>
              <small>{asked ? askedWords(j) : jobWords(j, t)}</small>
            </div>
            <div className={s.due}>
              <span className={j.days ? s.late : undefined}>{dueWords(j, t)}</span>
              {j.why && j.why !== 'Due today' ? <small className={j.mood === 'risk' ? s.amber : undefined}>{j.why}</small> : null}
            </div>
            {bell(j) ? <Bell job={j} t={t} bells={bells} /> : null}
          </div>
        )
      })}
      {jobs.length ? null : <p className={f.none}>Nothing here</p>}
    </div>
  )
}
