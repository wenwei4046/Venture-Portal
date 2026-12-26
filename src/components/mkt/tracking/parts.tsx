'use client'

import type { CSSProperties, MouseEvent } from 'react'
import { nudgedNow, nudgeTo, type Chart, type Column, type Hero, type Mood, type Somebody, type Track, type TrackJob } from '@/lib/marketing/tracking'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './tracking.module.css'

// What the list and the side of the Tracking Dashboard are both made of: a person's letter, the bell that nudges, the big
// figure, its bars.

/** Somebody's letter on their own tint; none of their own for whoever is not of the team. */
export function Letter({ of }: { of: Pick<Somebody, 'name' | 'hue'> }) {
  return (
    <b
      className={`${f.face} ${s.face}`}
      style={of.hue === null ? { background: 'rgb(var(--mv-black) / .09)', color: 'rgb(var(--mv-ink))' } : ({ '--hue': of.hue } as CSSProperties)}
      aria-hidden="true"
    >
      {of.name.charAt(0).toUpperCase()}
    </b>
  )
}

/** The signs of the three ways a job stands: the design's own, heavier than the icons. */
const SIGNS: Record<Mood, [width: number, path: string]> = {
  late: [2.6, 'M12 6.2v6.6M12 17.4v.1'], risk: [2.4, 'M12 5.8V12.4l4 2.3'], ok: [2.4, 'M6.8 12.6l3.5 3.5 7-7.6'],
}
export function MoodSign({ mood }: { mood: Mood }) {
  const [width, path] = SIGNS[mood]
  return (
    <i className={s.disc} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
    </i>
  )
}

/** What the page lets one do about a job, and who has been nudged since it was read. */
export interface Bells {
  may: boolean
  /** By job: whom the database says it told, once it has answered. */
  rung: ReadonlyMap<string, string>
  ring: (job: TrackJob) => void
}
/** Whether a job has a bell for this viewer. */
export const hasBell = (job: TrackJob, t: Track, bells: Bells) => bells.may && !!nudgeTo(job, t)
/** The bell beside a job: it nudges whoever has it, or whose yes it waits for — once an hour. */
export function Bell({ job, t, bells }: { job: TrackJob; t: Track; bells: Bells }) {
  const to = nudgeTo(job, t)
  if (!bells.may || !to) return null
  const now = bells.rung.get(job.code)
  const done = now !== undefined || nudgedNow(job, t)
  const says = `${done ? 'Nudged' : 'Nudge'} ${now ?? to.name}`.trim()
  return (
    <button
      type="button"
      className={s.ping}
      title={says}
      aria-label={`${says}: ${job.name}`}
      aria-disabled={done || undefined}
      onClick={(e: MouseEvent) => {
        e.stopPropagation()
        if (!done) bells.ring(job)
      }}
    >
      <Icon name={done ? 'check' : 'bell'} />
    </button>
  )
}

/** The figure, large, and what it was before. */
export function Figure({ hero, line }: { hero: Hero; line?: boolean }) {
  return (
    <span className={s.hero} title={line ? hero.tip : undefined}>
      <span>{hero.name}</span>
      <b>
        {hero.v}
        {hero.was ? (
          <em data-tone={hero.was.tone}>
            <Icon name={hero.was.up ? 'mup' : 'mdown'} />{hero.was.n}
          </em>
        ) : null}
      </b>
      {line ? <small>{hero.line}</small> : null}
    </span>
  )
}

const tall = (c: Column) => ({ '--at': `${(c.at * 100).toFixed(2)}%` }) as CSSProperties
/** The bars alone, small. */
export function Mini({ chart }: { chart: Chart }) {
  return <span className={s.mini} aria-hidden="true">{chart.cols.map(c => <i key={c.key} style={tall(c)} data-before={c.before || undefined} />)}</span>
}

/** By week or by month, a line across at what it is held against. A bar of the days chosen opens the jobs behind it. */
export function Bars({ chart, onOpen }: { chart: Chart; onOpen: (e: MouseEvent<HTMLElement>, c: Column) => void }) {
  return (
    <div className={s.chart} style={{ '--n': chart.cols.length } as CSSProperties} data-room={chart.room || undefined} role="group" aria-label={chart.says}>
      {chart.line ? <u style={{ bottom: `${(chart.line.at * 100).toFixed(2)}%` }} aria-hidden="true"><small>{chart.line.word}</small></u> : null}
      {chart.cols.map(c => {
        const inner = <><i /><b>{c.v}</b><small>{c.word}</small></>
        const look = { className: s.col, style: tall(c), title: c.tip, 'data-before': c.before || undefined, 'data-cut': c.cut || undefined }
        return c.days
          ? <button key={c.key} type="button" {...look} aria-label={c.tip} aria-haspopup="menu" onClick={e => onOpen(e, c)}>{inner}</button>
          : <span key={c.key} {...look} aria-hidden="true">{inner}</span>
      })}
    </div>
  )
}
