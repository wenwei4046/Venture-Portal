'use client'

import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react'
import { copyText } from '@/lib/leads/clipboard'
import { aiCard, isFilm, knownOf, type Brand, type Goal, type Known, type ProductDoc, type Series } from '@/lib/marketing/stories'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { tileSrc } from './photo'
import s from './story.module.css'

// What an AI reads (note 15): one card for every product of every brand, the same parts in the same order. What is
// filled in counts — an AI reads it of a published product alone; what is missing is marked, and pressed leads to where it is written. *Copy* gives the card as an agent has it.

export default function AiCard({ d, series, brand, can, onGoal, say }: { d: ProductDoc; series: Series | null; brand: Brand; can: boolean; onGoal: (g: Goal, e: MouseEvent<HTMLElement>) => void; say: (words: string) => void }) {
  const { parts, on, all } = useMemo(() => knownOf(d, series, brand), [d, series, brand])
  /** What is missing is shown when asked for. */
  const [gaps, setGaps] = useState(false)
  const copy = async () => say((await copyText(JSON.stringify(aiCard(d, series, brand), null, 2))) ? 'Copied, paste it to any AI' : 'This browser blocks copying')
  const part = (k: Known, i: number) => {
    const tip = k.gap ? `Add ${k.name.toLowerCase()}` : k.v ? `${k.name}: ${k.v}` : k.name
    // Whoever may not write reads them all.
    const { goal } = k
    const go = goal && (can || (!k.gap && goal.to !== 'series')) ? (e: MouseEvent<HTMLElement>) => onGoal(goal, e) : undefined
    const look = k.gap ? s.gap : `${s.know}${k.shot ? ` ${s.knowPic}` : ''}`
    const pic = k.shot ? tileSrc(k.shot) : null
    return (
      <button key={i} type="button" className={look} data-off={k.off || undefined} title={tip} aria-label={tip} disabled={!go} onClick={go}>
        {k.gap ? <Icon name="plus" /> : k.off ? <Icon name="eyeoff" /> : null}
        {k.shot
          // eslint-disable-next-line @next/next/no-img-element -- the product's own photo
          ? pic ? <img src={pic} alt="" loading="lazy" /> : <Icon name={isFilm(k.shot) ? 'play' : 'photo'} />
          : <span>{k.name}</span>}
        {k.v ? <b>{k.v}</b> : null}
      </button>
    )
  }
  return (
    <section className={s.ai} aria-label="What AI reads">
      <header className={s.aiHead}>
        <span className={s.aiRing} style={{ '--p': `${Math.round((on / Math.max(1, all)) * 100)}%` } as CSSProperties} aria-hidden="true"><Icon name="ai" /></span>
        <h2>{on} <small>of {all} filled in</small><span data-live={d.live || undefined}>{d.live ? 'AI can read this' : 'AI reads the story and spec once published'}</span></h2>
        <button type="button" className={f.btn} title="Copy this card for an AI" onClick={() => void copy()}><Icon name="copy" />Copy</button>
      </header>
      <dl className={s.aiList}>
        {parts.map(p => ({ ...p, list: gaps ? p.list : p.list.filter(k => !k.gap) })).filter(p => p.list.length).map(p => <div key={p.name}><dt>{p.name}</dt><dd>{p.list.map(part)}</dd></div>)}
      </dl>
      {all > on ? <button type="button" className={s.aiMore} aria-expanded={gaps} onClick={() => setGaps(x => !x)}><Icon name={gaps ? 'up' : 'down'} />{gaps ? 'Hide what is missing' : `See ${all - on} missing`}</button> : null}
    </section>
  )
}
