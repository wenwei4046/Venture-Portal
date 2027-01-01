import { Chip, GridHead, GridRow, GridTable, type ChipTone } from '@/components/hrv/kit'
import { PLACES, type Reading } from '@/lib/system-health/reading'
import { NAME, stamp } from '@/lib/system-health/words'
import s from './system-health.module.css'

const COLS = 'minmax(140px, 1.2fr) minmax(130px, 1fr) minmax(110px, 1fr) minmax(150px, 1fr)'
const NOW: Readonly<Record<'up' | 'missed' | 'down' | 'unknown', [string, ChipTone]>> = {
  up: ['Up', 'ledger'], missed: ['Missed one check', 'alert'], down: ['Down', 'danger'], unknown: ['Unknown', 'plain'],
}

/** Every part of Venture the watch asks, and the watch itself: how each is now. An old reading, a watch that has stopped, or none says so of none of them. */
export default function StatusTab({ reading, old, today }: { reading: Reading; old: boolean; today: number }) {
  const said = reading.state === 'said' ? reading.said : null
  const watch: [string, ChipTone] = old || reading.state === 'unset' || reading.state === 'refused' ? NOW.unknown
    : !said ? ['No answer', 'alert']
      : said.watch.quiet ? ['Stopped', 'danger'] : ['Checking', 'ledger']
  const rows: { part: string; now: [string, ChipTone]; took: number | null; last: number | null }[] = [
    ...PLACES.map(place => {
      const p = said?.places.find(x => x.place === place)
      const now = old || said?.watch.quiet || !p ? 'unknown' : p.now
      return { part: NAME[place], now: NOW[now], took: now === 'up' ? p!.ms : null, last: p?.lastUp ?? null }
    }),
    { part: 'The watch', now: watch, took: null, last: said?.watch.looked ?? null },
  ]
  return (
    <GridTable label="Status" style={{ minWidth: 560 }}>
      <GridHead cols={COLS} cells={['Part', 'Now', 'Answers in', 'Last good check']} />
      {rows.map(({ part, now: [word, tone], took, last }, i) => (
        <GridRow key={part} cols={COLS} zebra={i % 2 === 1}>
          <span role="cell" className={`${s.cell} ${s.part}`}>{part}</span>
          <span role="cell" className={s.cell}><Chip tone={tone}>{word}</Chip></span>
          <span role="cell" className={`${s.cell} ${s.figure}`}>{took === null ? '—' : `${took} ms`}</span>
          <span role="cell" className={`${s.cell} ${s.figure}`}>{last === null ? '—' : stamp(last, today)}</span>
        </GridRow>
      ))}
    </GridTable>
  )
}
