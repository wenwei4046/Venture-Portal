'use client'

import { useState } from 'react'
import { blocksOf, DIM_NAME, dimsOf, layoutsOf, measuresIn, withFigure, withoutLayout } from '@/lib/marketing/measures'
import { soldAs, type ProductDoc } from '@/lib/marketing/stories'
import { useDrop } from '../frame/Drop'
import { Icon } from '../frame/icons'
import s from './story.module.css'

// How large it is, in cm: the POS's own seat sizes or bed sizes down the side, three figures each.

export default function SizeGrid({ d, name, v, can, onPut, onCut }: { d: ProductDoc; name: string; v: string; can: boolean; onPut: (change: (v: string) => string) => void; onCut: (words: string, change: (v: string) => string) => void }) {
  const { choose } = useDrop()
  const [more, setMore] = useState<string[]>([])
  const dims = dimsOf(d.kind), at = new Map((measuresIn(v) ?? []).map(m => [m.of, m.at])), blocks = blocksOf(d, v, more)
  const on = blocks.map(b => b.layout), left = layoutsOf(d).filter(l => !on.includes(l)), sold = soldAs(d.options)
  const drop = (layout: string) => {
    setMore(l => l.filter(x => x !== layout))
    if (withoutLayout(v, layout) !== v) onCut(`${layout} is removed`, now => withoutLayout(now, layout))
  }
  return (
    <div className={s.sizes} role="group" aria-label={name}>
      {blocks.map(b => (
        <div key={b.layout} className={s.sizeBlock}>
          <div className={s.sizeHead}>
            <b>{b.layout || 'Bed size'}</b>
            {dims.map(k => <span key={k} title={DIM_NAME[k]}>{k}<small>cm</small></span>)}
            {can && b.layout && blocks.length > 1 ? <button type="button" title="Remove" aria-label={`Remove ${b.layout}`} onClick={() => drop(b.layout)}><Icon name="x" /></button> : <i />}
          </div>
          {b.lines.map(l => (
            <div key={l.of} className={s.sizeLine}>
              <span>{l.name}</span>
              {dims.map(k => (
                <input
                  key={k} data-dim="" className={s.in} inputMode="decimal" autoComplete="off" aria-label={`${l.of}, ${DIM_NAME[k].toLowerCase()} in cm`} placeholder={can ? undefined : '–'} readOnly={!can}
                  value={at.get(l.of)?.[k] ?? ''} onChange={e => { const typed = e.target.value; if (b.layout) setMore(x => (x.includes(b.layout) ? x : [...x, b.layout])); onPut(now => withFigure(d, now, l.of, k, typed)) }}
                />
              ))}
              <i />
            </div>
          ))}
        </div>
      ))}
      {can && left.length ? (
        <div className={s.lacks}>
          <button type="button" aria-haspopup="menu" onClick={e => choose(e, { label: 'Layout', items: left.map((l, i) => ({ name: l, gap: i > 0 && !sold.includes(l) && sold.includes(left[i - 1]), do: () => setMore([...new Set([...on, l])]) })) })}><Icon name="plus" />Layout</button>
        </div>
      ) : null}
    </div>
  )
}
