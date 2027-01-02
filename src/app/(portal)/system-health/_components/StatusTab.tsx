import { Chip, GridHead, GridRow, GridTable, SectHead, type ChipTone } from '@/components/hrv/kit'
import { connectionRows, type ConnectionState } from '@/lib/system-health/connection-words'
import { jobRows, pace, took, type JobState } from '@/lib/system-health/job-words'
import { PLACES, type Reading } from '@/lib/system-health/reading'
import { NAME, stamp } from '@/lib/system-health/words'
import s from './system-health.module.css'

const COLS = 'minmax(140px, 1.2fr) minmax(130px, 1fr) minmax(110px, 1fr) minmax(150px, 1fr)'
const NOW: Readonly<Record<'up' | 'missed' | 'down' | 'unknown', [string, ChipTone]>> = {
  up: ['Up', 'ledger'], missed: ['Missed one check', 'alert'], down: ['Down', 'danger'], unknown: ['Unknown', 'plain'],
}

const JOBS = 'minmax(160px, 1.4fr) minmax(130px, 1fr) minmax(150px, 1.2fr) minmax(80px, .6fr) minmax(110px, .8fr) minmax(110px, .8fr)'
const HOW: Readonly<Record<JobState, [string, ChipTone]>> = {
  well: ['Well', 'ledger'], missed: ['Failed last time', 'alert'], failing: ['Failing', 'alert'], late: ['No report', 'danger'], due: ['Overdue', 'alert'], none: ['No report yet', 'plain'], unknown: ['Unknown', 'plain'],
}

const LINKS = 'minmax(220px, 1.8fr) minmax(130px, 1fr) minmax(140px, 1fr) minmax(110px, .8fr)'
const IS: Readonly<Record<ConnectionState, [string, ChipTone]>> = {
  well: ['Connected', 'ledger'], cut: ['Cut off', 'danger'], failing: ['Failing', 'alert'], quiet: ['Nothing came', 'alert'], missed: ['Failed last time', 'alert'], unknown: ['Not known', 'plain'], none: ['Not checked yet', 'plain'],
}

/**
 * Every part of Venture the watch asks, and the watch itself: how each is now. An old reading, a watch that has stopped, or none says so of
 * none of them. Then what Venture is connected to, and the portal's own jobs, as each last said that it ran.
 */
export default function StatusTab({ reading, old, today }: { reading: Reading; old: boolean; today: number }) {
  const said = reading.state === 'said' ? reading.said : null
  const watch: [string, ChipTone] = old || reading.state === 'unset' || reading.state === 'refused' ? NOW.unknown
    : !said ? ['No answer', 'alert']
      : said.watch.quiet ? ['Stopped', 'danger'] : ['Checking', 'ledger']
  const rows: { part: string; now: [string, ChipTone]; ms: number | null; last: number | null }[] = [
    ...PLACES.map(place => {
      const p = said?.places.find(x => x.place === place)
      const now = old || said?.watch.quiet || !p ? 'unknown' : p.now
      return { part: NAME[place], now: NOW[now], ms: now === 'up' ? p!.ms : null, last: p?.lastUp ?? null }
    }),
    { part: 'The watch', now: watch, ms: null, last: said?.watch.looked ?? null },
  ]
  return (
    <>
      <GridTable label="Status" style={{ minWidth: 560 }}>
        <GridHead cols={COLS} cells={['Part', 'Now', 'Answers in', 'Last good check']} />
        {rows.map(({ part, now: [word, tone], ms, last }, i) => (
          <GridRow key={part} cols={COLS} zebra={i % 2 === 1}>
            <span role="cell" className={`${s.cell} ${s.part}`}>{part}</span>
            <span role="cell" className={s.cell}><Chip tone={tone}>{word}</Chip></span>
            <span role="cell" className={`${s.cell} ${s.figure}`}>{ms === null ? '—' : `${ms} ms`}</span>
            <span role="cell" className={`${s.cell} ${s.figure}`}>{last === null ? '—' : stamp(last, today)}</span>
          </GridRow>
        ))}
      </GridTable>

      <div className={s.next}>
        <SectHead title="Connections" />
        <GridTable label="Connections" style={{ minWidth: 660 }}>
          <GridHead cols={LINKS} cells={['What', 'With', 'Now', 'Last checked']} />
          {connectionRows(said, said !== null && !old, reading.at).map((c, i) => {
            const [word, tone] = IS[c.state]
            return (
              <GridRow key={c.key} cols={LINKS} zebra={i % 2 === 1}>
                <span role="cell" className={`${s.cell} ${s.part}`}>{c.name}</span>
                <span role="cell" className={s.cell}>{c.whose || '—'}</span>
                <span role="cell" className={s.cell}><Chip tone={tone}>{word}</Chip></span>
                <span role="cell" className={`${s.cell} ${s.figure}`}>{c.checked === null ? '—' : stamp(c.checked, today)}</span>
              </GridRow>
            )
          })}
        </GridTable>
      </div>

      <div className={s.next}>
        <SectHead title="Jobs" />
        <GridTable label="Jobs" style={{ minWidth: 820 }}>
          <GridHead cols={JOBS} cells={['Job', 'Runs', 'Now', 'Took', 'Last ran', 'Next']} />
          {jobRows(said, said !== null && !old, reading.at).map((j, i) => {
            const [word, tone] = HOW[j.state]
            // Of a job that is many things at once: how many of them.
            const some = j.of > 5 && (j.state === 'failing' || j.state === 'missed') ? ` · ${j.wrong} of ${j.of}` : ''
            return (
              <GridRow key={j.key} cols={JOBS} zebra={i % 2 === 1}>
                <span role="cell" className={`${s.cell} ${s.part}`}>{j.name}</span>
                <span role="cell" className={s.cell}>{pace(j.every)}</span>
                <span role="cell" className={s.cell}><Chip tone={tone}>{word}{some}</Chip></span>
                <span role="cell" className={`${s.cell} ${s.figure}`}>{j.ms === null ? '—' : took(j.ms)}</span>
                <span role="cell" className={`${s.cell} ${s.figure}`}>{j.ran === null ? '—' : stamp(j.ran, today)}</span>
                <span role="cell" className={`${s.cell} ${s.figure}`}>{j.next === null ? '—' : stamp(j.next, today)}</span>
              </GridRow>
            )
          })}
        </GridTable>
      </div>
    </>
  )
}
