import type { MouseEvent } from 'react'
import type { CalView } from '@/lib/marketing/cal-views'
import type { MktMate } from '@/lib/marketing/work-list'
import CoMark from '../frame/CoMark'
import { Face } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './cal.module.css'

// The Calendar's bar (note 11): ‹ the days in view ›, whose days, which company, seen how. A phone has them under the bar.

const VIEWS: readonly { v: CalView; name: string; icon: IconName }[] = [{ v: 'days', name: 'Day by day', icon: 'plan' }, { v: 'full', name: 'Full month', icon: 'cal' }, { v: 'co', name: 'By company', icon: 'gantt' }]

export function CalNav({ says, off, onTurn, onToday }: { says: string; /** Today is out of sight. */ off: boolean; onTurn: (by: 1 | -1) => void; onToday: () => void }) {
  return (
    <div className={s.nav}>
      <button type="button" className={f.round} title="Earlier" aria-label="Earlier" onClick={() => onTurn(-1)}><Icon name="left" /></button>
      <b aria-live="polite">{says}</b>
      <button type="button" className={f.round} title="Later" aria-label="Later" onClick={() => onTurn(1)}><Icon name="right" /></button>
      {off ? <button type="button" className={`${f.btn} ${s.today}`} onClick={onToday}>Today</button> : null}
    </div>
  )
}

export function CalPicks({ who, co, view, onWho, onCo, onView }: {
  /** Whose days: somebody's, or — null — everybody's. */
  who: MktMate | null
  co: { code: string; name: string } | null
  view: CalView
  onWho: (e: MouseEvent<HTMLElement>) => void
  onCo: (e: MouseEvent<HTMLElement>) => void
  onView: (v: CalView) => void
}) {
  return (
    <div className={s.tools}>
      <button type="button" className={`${f.choice} ${s.pick}`} title="Whose days" aria-label={`Whose days: ${who?.name ?? 'Everyone'}`} aria-haspopup="listbox" onClick={onWho}>
        {who ? <Face letter={who.name.charAt(0)} hue={who.hue} /> : <Icon name="team" />}
        <span>{who?.name ?? 'Everyone'}</span><Icon name="pick" />
      </button>
      <button type="button" className={`${f.choice} ${s.pick} ${s.co_}`} title="Company" aria-label={`Company: ${co?.name ?? 'All companies'}`} aria-haspopup="listbox" onClick={onCo}>
        {co ? <CoMark co={co} className={s.mark} /> : <><Icon name="store" /><span>All companies</span></>}<Icon name="pick" />
      </button>
      <div className={`${f.seg} ${s.views}`} role="group" aria-label="View">
        <i className={f.thumb} style={{ transform: `translateX(${VIEWS.findIndex(x => x.v === view) * 40}px)` }} aria-hidden="true" />
        {VIEWS.map(x => <button key={x.v} type="button" title={x.name} aria-label={x.name} aria-pressed={x.v === view} onClick={() => onView(x.v)}><Icon name={x.icon} /></button>)}
      </div>
    </div>
  )
}
