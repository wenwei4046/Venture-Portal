import type { Line } from '@/lib/system-health/words'
import s from './system-health.module.css'

/** What a problem rests on, a line a place. */
export default function Evidence({ lines }: { lines: Line[] }) {
  return (
    <ul className={s.lines}>
      {lines.map(l => <li key={l.what}><span className={s.quiet}>{l.what}:</span> {l.words}</li>)}
    </ul>
  )
}
