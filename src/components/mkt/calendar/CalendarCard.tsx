'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import type { CalEvent } from '@/lib/marketing/calendar'
import { hueOf, projectOf, signOf, stageName, stageOf, type DayCard } from '@/lib/marketing/calendar-cards'
import { HUE, Sign, SubLogo } from './signs'
import s from './glass.module.css'

// One date as InHub's glass card; a day's shoots share a box. A card opens its task. What the page's hover listens to is
// in its data-*: the date's id, its task, and which stage (the light runs along the stages in that order).

export function Card({ card }: { card: DayCard }) {
  if (!card.shoots) return <Face e={card.event} className={`${s.tk} ${HUE[hueOf(card.event)]}`} glass>{line(card.event)}</Face>
  const all = card.shoots.every(e => e.tone === 'done')
  return (
    <div className={s.tray} data-glass="">
      <div className={`${s.trayHead}${all ? ` ${s.done}` : ''}`}>
        <Sign of="camera" />
        <b>Shoot</b>
        {card.shoots.length > 1 ? <span className={s.tg}>{card.shoots.length}</span> : null}
      </div>
      {card.shoots.map(e => (
        <Face key={e.id} e={e} className={`${s.item} ${s.hShoot}`}>
          <SubLogo sub={e.sub} />
          <b className={s.name}><span className={s.strike}>{e.title}</span></b>
        </Face>
      ))}
    </div>
  )
}

function line(e: CalEvent): ReactNode {
  const what = e.recur ? e.label : e.kind === 'due' ? stageName(e) : e.kind === 'post' ? e.label : e.kind === 'ads' ? e.kindLabel : e.time ?? ''
  const late = e.tone === 'red'
  const who = e.kind === 'due' && !e.recur && e.who !== '—' ? e.who : ''
  return (
    <>
      <span className={s.top}>
        {e.tone === 'done' ? <span className={`${s.ptick} ${s.ptickOn}`}><Sign of="check" /></span> : <span className={s.ct}><Sign of={signOf(e)} /></span>}
        <SubLogo sub={e.sub} />
        <span className={s.name}><span className={s.strike}>{e.title}</span></span>
      </span>
      {what || who || late ? (
        <span className={s.meta}>
          {late ? <span className={`${s.tg} ${s.late}`}>Overdue</span> : null}
          {what && !(late && what === 'Overdue') ? <span className={s.tg}>{what}</span> : null}
          {who ? <span className={s.who}>{who}</span> : null}
        </span>
      ) : null}
    </>
  )
}

function Face({ e, className, glass, children }: { e: CalEvent; className: string; glass?: boolean; children: ReactNode }) {
  const props = {
    className: `${className}${e.tone === 'done' ? ` ${s.done}` : ''}${e.tone === 'draft' ? ` ${s.dash}` : ''}`,
    'data-id': e.id,
    'data-task': projectOf(e),
    'data-at': stageOf(e) ?? 99,
    'data-glass': glass ? '' : undefined,
    'aria-label': [e.title, e.sub?.name, e.line2, e.label].filter(Boolean).join(', '),
  }
  return e.trackId
    ? <Link {...props} href={`/marketing/projects/${encodeURIComponent(e.trackId)}`} prefetch={false} draggable={false}>{children}</Link>
    : <div {...props}>{children}</div>
}
