'use client'

import { useState } from 'react'
import { GridEmpty, GridHead, GridRow, GridTable, SectHead } from '@/components/hrv/kit'
import { connectionHistory } from '@/lib/system-health/connection-words'
import { faultHistory } from '@/lib/system-health/fault-words'
import { jobHistory } from '@/lib/system-health/job-words'
import { loadHistory } from '@/lib/system-health/load-words'
import { pageHistory } from '@/lib/system-health/page-words'
import type { Reading } from '@/lib/system-health/reading'
import { day, downNow, knownTo, names, placesOf, span, stamp, versionsByDay, versionsSince, WATCH_BEGAN } from '@/lib/system-health/words'
import StopDrawer from './StopDrawer'
import s from './system-health.module.css'

const STOPS = '190px minmax(140px, 1fr) 160px minmax(220px, 2fr)'
const VERSIONS = '190px 120px minmax(240px, 1fr)'
/** A connection is looked at once an hour: how long it was off is known to the hour alone. */
const LONG = { exact: '', least: 'At least ', most: 'At most ' } as const

/** What stopped before, how long and why; what else went wrong, of the database, the connections, the pages and the portal's own jobs; and when new versions went live. */
export default function HistoryTab({ reading, today }: { reading: Reading; today: number }) {
  const [open, setOpen] = useState<number | null>(null)
  const { at } = reading
  const said = reading.state === 'said' ? reading.said : null
  // All of it back and only being made sure of, it is over as far as anybody can tell.
  const stops = said?.problems.filter(p => p.over || !downNow(p)) ?? []
  const to = said ? knownTo(said, at) : at
  const days = versionsByDay(said?.releases ?? [])
  const wrong = [
    { title: 'Database too busy', list: said ? loadHistory(said).map(t => ({ ...t, long: 'exact' as const })) : [] },
    { title: 'Connections that failed', list: connectionHistory(said?.troubles ?? []) },
    { title: 'Broke on the server', list: faultHistory(said?.faults ?? []) },
    { title: 'Pages slow, or broke in the browser', list: pageHistory(said?.troubles ?? []) },
    { title: 'Jobs that failed', list: jobHistory(said?.troubles ?? []).map(t => ({ ...t, long: 'exact' as const })) },
  ]
  const shown = stops.find(p => p.id === open)
  return (
    <>
      <SectHead title="Stopped" count={said ? `SINCE ${day(WATCH_BEGAN).toUpperCase()}` : undefined} />
      <GridTable label="Stopped" style={{ minWidth: 720 }}>
        <GridHead cols={STOPS} cells={['When', 'What', 'How long', 'Why']} />
        {stops.length === 0 ? <GridEmpty>{!said ? 'No reading' : said.problems.length ? 'Nothing else has stopped' : 'Nothing has stopped'}</GridEmpty> : stops.map((p, i) => (
          <GridRow key={p.id} cols={STOPS} zebra={i % 2 === 1} onClick={() => setOpen(p.id)}>
            <span role="cell" className={`${s.cell} ${s.figure}`}>{stamp(p.from, today)}</span>
            <span role="cell" className={`${s.cell} ${s.part}`}>{names(placesOf(p))}</span>
            <span role="cell" className={s.cell}>{span((p.to ?? to) - p.from)}</span>
            <span role="cell" className={s.cell}>{p.causes.map(c => c.words).join('. ')}</span>
          </GridRow>
        ))}
      </GridTable>
      {said?.more ? <p className={s.note}>The latest 50. Older ones are kept by the watch.</p> : null}

      {wrong.map(({ title, list }) => (
        <div key={title} className={s.next}>
          <SectHead title={title} />
          <GridTable label={title} style={{ minWidth: 720 }}>
            <GridHead cols={STOPS} cells={['When', 'What', 'How long', 'Why']} />
            {list.length === 0 ? <GridEmpty>{said ? 'None' : 'No reading'}</GridEmpty> : list.map((t, i) => (
              <GridRow key={t.id} cols={STOPS} zebra={i % 2 === 1}>
                <span role="cell" className={`${s.cell} ${s.figure}`}>{stamp(t.from, today)}</span>
                <span role="cell" className={`${s.cell} ${s.part}`}>{t.what}</span>
                <span role="cell" className={s.cell}>{t.long === 'unknown' ? 'Not known' : `${LONG[t.long]}${span(t.to - t.from)}`}</span>
                <span role="cell" className={s.cell}>{t.why}</span>
              </GridRow>
            ))}
          </GridTable>
        </div>
      ))}
      {(said?.troubles.filter(t => t.to !== null).length ?? 0) >= 50 ? <p className={s.note}>The latest 50 of all three. Older ones are kept by the watch.</p> : null}

      <div className={s.next}>
        <SectHead title="New versions" count={said ? `SINCE ${day(versionsSince(at)).toUpperCase()}` : undefined} />
        <GridTable label="New versions" style={{ minWidth: 560 }}>
          <GridHead cols={VERSIONS} cells={['Day', 'How many', 'Went live at']} />
          {days.length === 0 ? <GridEmpty>{said ? 'None' : 'No reading'}</GridEmpty> : days.map((d, i) => (
            <GridRow key={d.day} cols={VERSIONS} zebra={i % 2 === 1}>
              <span role="cell" className={`${s.cell} ${s.part}`}>{d.day}</span>
              <span role="cell" className={`${s.cell} ${s.figure}`}>{d.times.length}</span>
              <span role="cell" className={`${s.cell} ${s.figure} ${s.times}`}>{d.times.join('  ')}</span>
            </GridRow>
          ))}
        </GridTable>
      </div>
      {shown ? <StopDrawer problem={shown} to={shown.to ?? to} today={today} onClose={() => setOpen(null)} /> : null}
    </>
  )
}
