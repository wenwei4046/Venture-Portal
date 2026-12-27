import type { MinPart } from '@/lib/marketing/minutes-doc'
import s from './minutes.module.css'

/** A template's format, drawn small: a line a section, with the kind of answer it takes. */
export default function Mini({ parts }: { parts: readonly Pick<MinPart, 'k' | 't'>[] }) {
  return <span className={s.mini} aria-hidden="true">{parts.map(p => <i key={p.k} data-t={p.t} />)}</span>
}
