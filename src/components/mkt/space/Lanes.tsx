'use client'

import Link from 'next/link'
import { memo, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import {
  badOf, cardOf, hasIt, laneName, lineOf, rungLately, type Faces, type Lanes as OfLane, type SpaceAct, type SpaceFace, type SpaceLane, type SpaceTask,
} from '@/lib/marketing/space-lanes'
import CoMark from '../frame/CoMark'
import { Icon, type IconName } from '../frame/icons'
import { PlanDay } from '../frame/State'
import f from '../frame/frame.module.css'
import { TalkCount } from '../talk'
import type { Held } from './useCarry'
import s from './space.module.css'

// By status (note 02): seven lanes in four columns — Assigned over Pending, On the way over Approval, Waiting, Following over
// Done — each drawn while something is in it, and while a card held may go to it. Assigned, this month, is never gone: empty,
// the person's own buddy sits there. A card has one button, the next step itself; past this person and finished tasks are one
// quiet list.

const COLUMNS: readonly (readonly (readonly SpaceLane[])[])[] = [[['new', 'todo']], [['way', 'ok']], [['wait'], ['follow', 'done']]]
/** What a phone folds: what waits for somebody else, and what is over. */
const FOLDS: readonly SpaceLane[] = ['wait', 'done']
const LISTS: readonly SpaceLane[] = ['follow', 'done']
const SIGNS: Partial<Record<SpaceLane, IconName>> = { new: 'inbox', ok: 'stamp', wait: 'glass', follow: 'eye' }

/** A lane's sign, as its tasks wear it. */
export function LaneSign({ lane }: { lane: SpaceLane }) {
  if (lane === 'todo') return <i className={f.empty} aria-hidden="true" />
  if (lane === 'way') return <i className={f.ring} style={{ '--p': '50%' } as CSSProperties} aria-hidden="true" />
  if (lane === 'done') return <i className={f.disc} aria-hidden="true"><Icon name="check" /></i>
  return <Icon name={SIGNS[lane] ?? 'inbox'} />
}

/** Somebody's first letter on their tint; the PIC's on none. */
export function Letter({ of, title }: { of: SpaceFace; title?: string }) {
  const tint: CSSProperties = of.hue === null ? { background: 'rgb(var(--mv-black) / .09)', color: 'rgb(var(--mv-ink))' } : { '--hue': of.hue } as CSSProperties
  return <b className={f.face} style={tint} title={title} aria-hidden="true">{of.name.charAt(0)}</b>
}

/** What a press on a card asks for; nothing is pressed where nothing may be done. */
export interface SlotHands {
  act: (e: MouseEvent<HTMLElement>, key: string, what: SpaceAct) => void
  ring: (e: MouseEvent<HTMLElement>, key: string) => void
}

interface SlotProps {
  t: SpaceTask
  lane: SpaceLane
  me: string
  faces: Faces
  now: Date
  on: boolean
  fresh: boolean
  held: boolean
  /** The next step may be pressed here: the space is one's own, or a manager works in it for its person. */
  works: boolean
  /** For whom, where that is somebody else. */
  whom: string
  /** Why it has no button (why.ts). */
  why: string
  /** May this one be rung for. */
  rings: boolean
  hands: SlotHands
}

const Slot = memo(function Slot({ t, lane, me, faces, now, on, fresh, held, works, whom, why, rings, hands }: SlotProps) {
  const c = cardOf(t, lane, me, faces, now)
  const key = t.row.key
  const rung = rungLately(t, now)
  const act = works ? c.act : null
  // Only on what is late or not accepted.
  const bell = rings && lane === 'wait' && (c.late || c.since?.tone === 'late')
  const has = hasIt(t, faces).name
  return (
    <article className={s.slot} data-row={key} data-spot={key} data-on={on || undefined} data-fresh={fresh || undefined} data-held={held || undefined}>
      <div className={s.top}>
        <CoMark co={t.row.co ?? { code: '', name: 'Marketing' }} className={s.mark} />
        <TalkCount id={key} code={t.row.code} className={s.talks} />
        {c.since ? <time title={c.since.says} data-tone={c.since.tone ?? undefined}>{c.since.icon ? <Icon name={c.since.icon} /> : null}{c.since.text}</time> : null}
        {c.from ? <span className={s.from} role="img" aria-label={`From ${c.from.name}`} title={`From ${c.from.name}`}><Letter of={c.from} /></span> : null}
        {bell ? (
          <button type="button" className={s.ping} title={`${rung ? 'Nudged' : 'Nudge'} ${has}`} aria-label={`${rung ? 'Nudged' : 'Nudge'} ${has}`} disabled={rung} onClick={e => hands.ring(e, key)}>
            <Icon name={rung ? 'check' : 'bell'} />
          </button>
        ) : null}
      </div>
      <Link href={t.row.href} prefetch={false} draggable={false} className={s.name} title={t.row.name}>{t.row.name}</Link>
      <div className={s.line}>
        <span>{c.stage}</span>
        <PlanDay of={c.plan} />
        <time title="Due" data-tone={c.late ? 'late' : undefined}>{c.late ? <Icon name="late" /> : null}{c.day}</time>
      </div>
      <span className={s.way} role="img" aria-label={c.waySays} title={c.waySays}>
        {c.way.map((p, i) => ('bar' in p ? <i key={i} data-bar={p.bar} /> : <Letter key={i} of={p.face} />))}
      </span>
      {act ? (
        <button type="button" className={`${f.btn} ${act.kind === 'accept' ? f.dark : ''} ${s.act}`} title={act.more} onClick={e => hands.act(e, key, act.kind)}>
          {act.kind === 'review' ? <Icon name="stamp" /> : null}<span>{act.says}</span>{whom ? <em> for {whom}</em> : null}
        </button>
      ) : why ? <small className={s.why}>{why}</small> : null}
    </article>
  )
})

const Line = memo(function Line({ t, faces, now, on, fresh }: { t: SpaceTask; faces: Faces; now: Date; on: boolean; fresh: boolean }) {
  const l = lineOf(t, faces, now)
  return (
    <Link href={t.row.href} prefetch={false} className={s.row} data-row={t.row.key} data-spot={t.row.key} data-on={on || undefined} data-fresh={fresh || undefined}>
      {t.done ? <LaneSign lane="done" /> : <i className={f.ring} style={{ '--p': `${t.row.stand.part}%` } as CSSProperties} aria-hidden="true" />}
      <span>{t.row.name}<TalkCount id={t.row.key} code={t.row.code} className={s.talks} /></span>
      <small>{l.sub}</small>
      <time title={l.says || undefined} data-tone={l.bad ? 'late' : undefined}>{t.done ? null : <Icon name={l.bad ? 'late' : 'flag'} />}{l.when}</time>
    </Link>
  )
})

export interface LanesProps {
  of: OfLane
  me: string
  faces: Faces
  now: Date
  /** This month: Assigned stays, whatever is in it. */
  here: boolean
  /** The person's own, and what they call it. */
  buddy: { kind: BuddyKind; name: string } | null
  /** The one pointed at, or whose list is open; the one just gone to. */
  on: string | null
  fresh: string
  held: Held | null
  works: (t: SpaceTask, lane: SpaceLane) => boolean
  whom: string
  why: (t: SpaceTask, lane: SpaceLane) => string
  rings: (t: SpaceTask) => boolean
  hands: SlotHands
  opened: (lane: SpaceLane) => boolean
  onFold: (lane: SpaceLane) => void
}

/** Is a lane drawn: something is in it, a card held may go to it — or it is where new work comes in. */
export const draws = ({ of, here, held }: Pick<LanesProps, 'of' | 'here' | 'held'>, lane: SpaceLane) =>
  of[lane].length > 0 || (lane === 'new' && here) || !!held?.to.includes(lane)

export function Lanes(p: LanesProps) {
  const { of, me, faces, now, held } = p
  const section = (lane: SpaceLane): ReactNode => {
    const list = of[lane]
    const folds = FOLDS.includes(lane) && list.length > 0
    const open = p.opened(lane)
    const bad = folds && lane !== 'done' ? badOf(list, now) : 0
    const name = laneName(lane)
    return (
      <section key={lane} className={s.lane} aria-label={name} data-lane={lane} data-shut={(folds && !open) || undefined}
        data-from={held?.from === lane || undefined} data-drop={held?.to.includes(lane) ? (held.over === lane ? 'on' : 'may') : undefined}>
        <h2 className={s.head}>
          <LaneSign lane={lane} /><span>{name}</span>{list.length ? <small>{list.length}</small> : null}
          {folds ? (
            <>
              {bad ? <b className={s.bad} title={`${bad} late or not accepted`}><Icon name="late" />{bad}</b> : null}
              <button type="button" className={s.fold} aria-label={name} aria-expanded={open} onClick={() => p.onFold(lane)}><Icon name="right" /></button>
            </>
          ) : null}
        </h2>
        {!list.length ? (
          <div className={s.empty}>{lane === 'new' && p.buddy ? <img src={`/buddies/${p.buddy.kind}.webp`} alt="" width={72} height={72} title={p.buddy.name || undefined} /> : null}</div>
        ) : LISTS.includes(lane) ? (
          <div className={s.ended}>{list.map(t => <Line key={t.row.key} t={t} faces={faces} now={now} on={t.row.key === p.on} fresh={t.row.key === p.fresh} />)}</div>
        ) : list.map(t => (
          <Slot key={t.row.key} t={t} lane={lane} me={me} faces={faces} now={now} on={t.row.key === p.on} fresh={t.row.key === p.fresh} held={t.row.key === held?.key}
            works={p.works(t, lane)} whom={p.whom} why={p.why(t, lane)} rings={p.rings(t)} hands={p.hands} />
        ))}
      </section>
    )
  }
  // On a wide screen the first two columns part into their lanes: as many places as there are lanes to stand in.
  const drawn = COLUMNS.map(col => col.map(part => part.filter(l => draws(p, l))).filter(part => part.length)).filter(col => col.length)
  const parts = drawn.flat()
  const places = (apart: readonly SpaceLane[]) => parts.reduce((n, part) => n + (part.some(l => apart.includes(l)) ? part.length : 1), 0)
  const wide = { '--m': Math.max(4, places(['way', 'ok'])), '--x': Math.max(4, places(['way', 'ok', 'new', 'todo'])) } as CSSProperties
  if (!drawn.length) return null
  return (
    <div className={s.lanes} style={wide} data-moving={held ? '' : undefined}>
      {drawn.map(col => (
        <div key={COLUMNS.findIndex(c => c.flat().includes(col[0][0]))} className={s.col}>
          {col.map(part => <div key={COLUMNS.flat().findIndex(x => x.includes(part[0]))} className={s.part}>{part.map(section)}</div>)}
        </div>
      ))}
    </div>
  )
}
