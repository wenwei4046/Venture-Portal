import type { CSSProperties } from 'react'
import { behindWords, planWords, type Stand, type StandLook, type StandSign } from '@/lib/marketing/stand'
import { Icon, type IconName } from './icons'
import s from './frame.module.css'

// Where work stands (lib/marketing/stand.ts), drawn: its sign — a ring that fills as the stages go, an empty one before it
// has begun, a tick once it is done — and its word, in the one colour that means it.

const ICON: Partial<Record<StandSign, IconName>> = { late: 'late', inbox: 'inbox', back: 'back', stamp: 'stamp', date: 'date' }

function Mark({ sign, part }: { sign: StandSign; part: number }) {
  if (sign === 'ring') return <i className={s.ring} style={{ '--p': `${part}%` } as CSSProperties} aria-hidden="true" />
  if (sign === 'empty') return <i className={s.empty} aria-hidden="true" />
  if (sign === 'live') return <i className={s.live} aria-hidden="true" />
  if (sign === 'tick') return <i className={s.disc} aria-hidden="true"><Icon name="check" /></i>
  return <Icon name={ICON[sign] ?? 'late'} />
}

export function State({ stand, className = '' }: { stand: Pick<Stand, 'says' | 'sign' | 'tone' | 'part'>; className?: string }) {
  return (
    <span className={`${s.state} ${className}`} data-tone={stand.tone}>
      <Mark sign={stand.sign} part={stand.part} />
      {stand.says}
    </span>
  )
}

/** Beside the day somebody is held to, the plan's, where theirs is a later one: "Plan 24 Dec" — amber once it is over, never red. */
export function PlanDay({ of }: { of: Pick<Stand, 'plan' | 'behind'> | null }) {
  return of?.plan ? <small className={s.plan} data-over={of.behind ? '' : undefined} title={behindWords(of.behind)}>{planWords(of)}</small> : null
}

/** The sign alone, its word for whoever cannot see it. */
export function Sign({ look, part = 12, className = '' }: { look: StandLook; part?: number; className?: string }) {
  return (
    <span className={`${s.sign} ${className}`} data-tone={look.tone} role="img" aria-label={look.says} title={look.says}>
      <Mark sign={look.sign} part={part} />
    </span>
  )
}
