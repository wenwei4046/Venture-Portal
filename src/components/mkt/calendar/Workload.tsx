'use client'

import { useState, type CSSProperties } from 'react'
import { WEEK_DAYS, workloadOf, type Cell, type LoadRow, type Work, type WorkKind } from '@/lib/marketing/plan-weeks'
import Sea from './Sea'
import Seg from './Seg'
import s from './weeks.module.css'

// InHub's Workload: how much of the month is taken, the heaviest kind of work, the days each week takes against the days
// there are — then the same week by week, by person or by kind of work. InHub plans one person; here it is a team, so a
// week's days are five for everybody who has work in the month, and whoever is over five in a week is red.

const AXES = [{ key: 'person', label: 'By person' }, { key: 'kind', label: 'By stage' }] as const
const color = (k: WorkKind): CSSProperties => ({ background: `rgb(var(--mk-gl-k-${k === 'meet' ? 'other' : k}))` })
const tasks = (n: number) => `${n} stage${n === 1 ? '' : 's'}`

function Big({ c, cap, small }: { c: Cell; cap?: number; small?: string }) {
  if (!c.tasks) return <div className={`${s.cp} ${s.nil}`}><b>·</b></div>
  return <div className={s.cp}><b className={cap !== undefined && c.days > cap ? s.red : undefined}>{c.days}d</b><small>{small ?? tasks(c.tasks)}</small></div>
}

export default function Workload({ month, work, nameOf }: { month: string; work: Work[]; nameOf: (id: string) => string }) {
  const [axis, setAxis] = useState<(typeof AXES)[number]['key']>('person')
  const l = workloadOf(month, work, nameOf)
  const max = Math.max(l.cap, ...l.byWeek.map(c => c.days))
  const heavy = [...l.kinds].sort((a, b) => b.total.days - a.total.days)[0]
  const busy = l.persons.find(p => p.key)
  const rows: (LoadRow & { dot?: WorkKind })[] = axis === 'person' ? l.persons : l.kinds.map(k => ({ ...k, dot: k.kind.key }))
  return (
    <div>
      <div className={s.capgrid}>
        <Kpi label="Days this month" n={l.total} unit={` of ${l.room}`} hint={`${l.room ? Math.round((l.total / l.room) * 100) : 0}% of ${l.people === 1 ? 'one person’s' : `${l.people} people’s`} days`} />
        <Kpi label="Heaviest stage" n={heavy?.total.days ? heavy.name : '·'} hint={heavy?.total.days ? `${heavy.total.days} days, ${heavy.share}% of the month` : 'No work planned'} />
        <Kpi label="Busiest" n={busy ? busy.name : '·'} hint={busy ? `${busy.total.days} of ${l.weeks.length * WEEK_DAYS} days` : 'Nobody has work'} />
        <div className={`${s.kpi} ${s.wide}`}>
          <span className={s.l}>Days per week</span>
          <div className={s.sbars}>
            {l.weeks.map((w, i) => (
              <div key={w.monday} className={s.sbar}>
                <span>W{w.n}</span>
                <div className={s.tr}>
                  {l.kinds.map(k => (k.cells[i].days ? <i key={k.key} style={{ ...color(k.kind.key), width: `${(k.cells[i].days / max) * 100}%` }} title={`${k.name} ${k.cells[i].days}d`} /> : null))}
                  <span className={s.capMark} style={{ left: `calc(${(l.cap / max) * 100}% - 2px)` }} />
                </div>
                <span className={`${s.tot}${l.byWeek[i].days > l.cap ? ` ${s.red}` : ''}`}>{l.byWeek[i].days} of {l.cap}d</span>
              </div>
            ))}
          </div>
          <div className={s.slegend}>
            {l.kinds.map(k => <span key={k.key}><i className={s.dotc} style={color(k.kind.key)} />{k.name}</span>)}
            <span>Line = {WEEK_DAYS} days a week each</span>
          </div>
        </div>
      </div>
      <div className={s.axis}><Seg label="Rows" items={AXES} value={axis} onPick={setAxis} /></div>
      <div className={s.box}>
        <Sea />
        <div className={s.wrap}>
          <table className={s.capT}>
            <thead><tr><th scope="col">{axis === 'person' ? 'Person' : 'Stage'}</th>{l.weeks.map(w => <th key={w.monday} scope="col">W{w.n}</th>)}<th scope="col" className={s.totCol}>Month</th><th scope="col" className={s.totCol}>Share</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <th scope="row">{r.dot ? <i className={s.dotc} style={color(r.dot)} /> : null}{r.name}</th>
                  {r.cells.map((c, i) => <td key={l.weeks[i].monday}><Big c={c} cap={axis === 'person' && r.key ? WEEK_DAYS : undefined} /></td>)}
                  <td className={s.totCol}><Big c={r.total} /></td>
                  <td className={s.totCol}>{r.total.days ? `${r.share}%` : '·'}</td>
                </tr>
              ))}
              <tr className={s.foot}>
                <th scope="row">Week total</th>
                {l.byWeek.map((c, i) => <td key={l.weeks[i].monday}><Big c={c} cap={l.cap} small={`of ${l.cap}`} /></td>)}
                <td className={s.totCol}><div className={s.cp}><b>{l.total}d</b><small>of {l.room}</small></div></td>
                <td className={s.totCol} />
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function Kpi({ label, n, unit, hint }: { label: string; n: string | number; unit?: string; hint: string }) {
  return <div className={s.kpi}><span className={s.l}>{label}</span><span className={s.n}>{n}{unit ? <span>{unit}</span> : null}</span><span className={s.hint}>{hint}</span></div>
}
