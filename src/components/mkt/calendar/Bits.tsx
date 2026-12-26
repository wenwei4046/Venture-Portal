import Link from 'next/link'
import type { CSSProperties, FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { longDay } from '@/lib/marketing/board'
import type { CalCamp } from '@/lib/marketing/cal-days'
import { lateWords, type CalEntry, type CalSign } from '@/lib/marketing/cal-views'
import type { StandSign, StandTone } from '@/lib/marketing/stand'
import type { MktMate, WorkRow } from '@/lib/marketing/work-list'
import CoMark from '../frame/CoMark'
import { Icon, type IconName } from '../frame/icons'
import { rove } from '../frame/Layer'
import { Sign } from '../frame/State'
import f from '../frame/frame.module.css'
import s from './cal.module.css'

// What the Calendar's three views draw alike: a line's own row, its sign, the company's small mark, and what a +3 opens.

/** What a view is drawn from, beside its own days. */
export interface CalSeen {
  today: string
  /** Every row there is, by its key. */
  rows: ReadonlyMap<string, WorkRow>
  mates: ReadonlyMap<string, MktMate>
  /** A company's own colour, by its code. */
  colour: (code: string | undefined) => CSSProperties
  /** How a row stands out: pointed at, a kin of what is, just made. */
  look: (key: string) => Record<string, true | undefined>
}
/** What a view hears, on all of it at once. */
export interface CalHands {
  onClick: (e: MouseEvent<HTMLElement>) => void
  onClickCapture: (e: MouseEvent<HTMLElement>) => void
  onContextMenu: (e: MouseEvent<HTMLElement>) => void
  onPointerDown: (e: PointerEvent<HTMLElement>) => void
  onPointerMove: (e: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerOver: (e: PointerEvent<HTMLElement>) => void
  onPointerLeave: () => void
  onFocus: (e: FocusEvent<HTMLElement>) => void
  onBlur: () => void
}

/** Whether a campaign runs now: soon, live or over. */
export const timeOf = (c: Pick<CalCamp, 'from' | 'until'>, today: string) => (today < c.from ? 'soon' : today > c.until ? 'over' : 'live')

const LOOK: Partial<Record<CalSign, { says: string; tone: StandTone }>> = {
  late: { says: 'Late', tone: 'late' }, inbox: { says: 'Assigned', tone: 'ink' }, ring: { says: 'On the way', tone: 'run' }, back: { says: 'Changes', tone: 'redo' },
  stamp: { says: 'Approval', tone: 'wait' }, tick: { says: 'Done', tone: 'done' }, date: { says: 'Date', tone: 'grey' }, live: { says: 'Running', tone: 'camp' },
}
const OTHER: Partial<Record<CalSign, { says: string; icon: IconName }>> = {
  glass: { says: 'Still to come', icon: 'glass' }, note: { says: 'Minutes', icon: 'note' }, repeat: { says: 'Next run', icon: 'repeat' },
}

/** What stands before a line: where its stage is, or what kind of date it is. */
export function EntrySign({ sign, at, part }: { sign: CalSign; at?: CalEntry['at']; part: number }) {
  const other = OTHER[sign]
  if (other) return <span className={`${f.sign} ${s.sign}`} data-tone="grey" role="img" aria-label={other.says} title={other.says}><Icon name={other.icon} /></span>
  const look = LOOK[sign] ?? { says: at === 'turn' ? 'Pending' : 'Not started', tone: 'grey' as const }
  return <Sign className={s.sign} look={{ ...look, sign: sign as StandSign }} part={part} />
}

/** A piece of work or a campaign, wherever it stands: pressed, it opens; pointed at, it is told beside the pointer. */
export function RowLink({ row, className, label, children, ...rest }: {
  row: WorkRow
  className: string
  label: string
  children: ReactNode
  style?: CSSProperties
  'data-card'?: string
  /** The stage a line stands for; '' for a date that is none. */
  'data-step'?: number | ''
  'data-at'?: string
  'data-time'?: string
  'data-starts'?: true
  'data-ends'?: true
  'data-before'?: true
  'data-after'?: true
}) {
  return <Link href={row.href} prefetch={false} draggable={false} data-row={row.key} className={className} aria-label={label} {...rest}>{children}</Link>
}

export const entryLabel = (row: WorkRow, e: CalEntry, who: string | undefined) =>
  [row.name, row.co?.name ?? 'Marketing', e.says, who, e.late ? lateWords(e.late) : ''].filter(Boolean).join(', ')

/** The company's mark in one small box, minutes their sign. */
export function Tiny({ co }: { co: { code: string; name: string } | null }) {
  return co ? <CoMark co={co} className={s.tiny} small /> : <Icon name="note" className={s.tiny} />
}

/** Every line of a day, in the one list a +3 opens. */
export function DayList({ entries, seen, close }: { entries: readonly CalEntry[]; seen: CalSeen; close: () => void }) {
  return (
    <div className={f.opts} onKeyDown={rove}>
      {entries.map(e => {
        const row = seen.rows.get(e.key)
        return row ? (
          <Link key={e.key} href={row.href} prefetch={false} data-opt="" className={f.opt} data-fresh={seen.look(e.key)['data-fresh']} onClick={() => close()}>
            <EntrySign sign={e.late ? 'late' : e.sign} at={e.at} part={row.stand.part} />
            <span>{row.name}</span>
            <small>{row.co?.name ?? 'Marketing'}</small>
          </Link>
        ) : null
      })}
    </div>
  )
}

/** The arrow keys go from day to day: a week up and down; the first and the last of a week. One day of them all takes the Tab. */
export function dayKeys(e: KeyboardEvent<HTMLElement>) {
  const day = (e.target as HTMLElement).closest<HTMLElement>('button[data-day]')
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
  if (!day || (by === undefined && e.key !== 'Home' && e.key !== 'End')) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button[data-day]')]
  const i = all.indexOf(day)
  all[by === undefined ? i - (i % 7) + (e.key === 'End' ? 6 : 0) : i + by]?.focus()
}
/** "Thu 24 Dec, Christmas, 6". */
export const dayLabel = (d: string, named: readonly { name: string }[] | undefined, n: number) => [longDay(d), ...(named ?? []).map(x => x.name), ...(n ? [`${n}`] : [])].join(', ')
