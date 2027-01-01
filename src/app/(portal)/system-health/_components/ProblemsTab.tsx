import { Chip, Facts } from '@/components/hrv/kit'
import type { Fix } from '@/lib/system-health/to-fix'
import { stamp } from '@/lib/system-health/words'
import CopyPrompt from './CopyPrompt'
import Evidence from './Evidence'
import s from './system-health.module.css'

/** What is to be fixed, the most urgent first: where, since when, why, whom it touches, what to do, and the prompt. */
export default function ProblemsTab({ fixes, old, seen, today }: {
  fixes: Fix[]
  old: boolean
  /** When the watch last looked, in words. */
  seen: string
  today: number
}) {
  if (!fixes.length) return <div className={s.well} data-good={old ? undefined : 'true'}>{old ? `Nothing to fix at ${seen}` : 'Nothing to fix'}</div>
  const first = fixes.find(f => f.prompt)
  return fixes.map(f => (
    <article key={f.key} className={s.card} data-tone={f.tone} aria-label={f.title}>
      <header className={s.cardHead}>
        <h2 className={s.cardTitle}>{f.title}</h2>
        <Chip tone={f.tone}>{f.chip}</Chip>
        {f.prompt ? <span className={s.end}><CopyPrompt prompt={f.prompt} first={f === first} /></span> : null}
      </header>
      <Facts
        labelWidth={76}
        rows={[
          ...(f.since === null ? [] : [{ l: 'Since', v: stamp(f.since, today) }]),
          { l: 'Why', v: f.why.map(w => <div key={w}>{w}</div>) },
          { l: 'Affects', v: f.affects },
          ...(f.press.length
            ? [{
                l: 'To do',
                v: <ol className={s.steps}>{f.press.map(p => <li key={p.words}>{p.href ? <a href={p.href} target="_blank" rel="noopener noreferrer">{p.words}</a> : p.words}</li>)}</ol>,
              }]
            : []),
          ...(f.evidence.length ? [{ l: 'Evidence', v: <Evidence lines={f.evidence} /> }] : []),
        ]}
      />
    </article>
  ))
}
