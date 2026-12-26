'use client'

import Link from 'next/link'
import { writeCookie } from '@/lib/hr-view'
import { MKT_SPACE_COOKIE } from '@/lib/marketing-view'
import { Icon, type IconName } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './space.module.css'

// What My Space is seen by (Marketing View v2, note 02): its lanes, its weeks, or the buddies' home — one toggle at the right
// of the bar, on all three. The one chosen last comes back: a cookie for the server, and for this tab what was just pressed,
// since the page kept from a moment ago does not know of it.

export type SpaceBy = 'lane' | 'week'
export const SPACE_HOME = '/marketing?home=1'

let chosen: SpaceBy | null = null
/** What it opens on: chosen in this tab, else as the server read it. */
export const seenBy = (first: SpaceBy): SpaceBy => chosen ?? first
export function keepBy(by: SpaceBy) {
  chosen = by
  writeCookie(MKT_SPACE_COOKIE, by === 'week' ? by : null)
}

const VIEWS: readonly { v: SpaceBy; name: string; icon: IconName }[] = [{ v: 'lane', name: 'By status', icon: 'lanes' }, { v: 'week', name: 'By week', icon: 'cal' }]
const PLACE = { lane: 0, week: 40, home: 80 }

/** `onPick`: on the page itself. Without it — on Home — the first two lead there. */
export default function SpaceTools({ at, onPick, className = '' }: { at: SpaceBy | 'home'; onPick?: (by: SpaceBy) => void; className?: string }) {
  return (
    <div className={`${f.seg} ${className}`} role="group" aria-label="View">
      <i className={f.thumb} style={{ transform: `translateX(${PLACE[at]}px)` }} aria-hidden="true" />
      {VIEWS.map(({ v, name, icon }) => onPick
        ? <button key={v} type="button" title={name} aria-label={name} aria-pressed={at === v} onClick={() => onPick(v)}><Icon name={icon} /></button>
        : <Link key={v} href="/marketing" title={name} aria-label={name} onClick={() => keepBy(v)}><Icon name={icon} /></Link>)}
      <Link href={SPACE_HOME} title="Home" aria-label="Home" aria-current={at === 'home' ? 'page' : undefined}><Icon name="paw" /></Link>
    </div>
  )
}

/** The same, for a bar: a phone has it under the bar instead. */
export const BarTools = (p: { at: SpaceBy | 'home'; onPick?: (by: SpaceBy) => void }) => <SpaceTools {...p} className={s.tools} />
