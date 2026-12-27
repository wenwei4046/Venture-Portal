'use client'

import { useEffect, useRef } from 'react'
import { seriesPrice, shortSeries, tileOf, type Brand, type Series } from '@/lib/marketing/stories'
import type { SeriesFields } from '@/lib/marketing/story-edit'
import type { Tell } from '../campaign/useTell'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { SERIES_BOOK } from './books'
import PriceField from './PriceField'
import s from './shop.module.css'
import { useKept } from './useKept'

// A series opened, in its own colours (note 15): what it is, how it should feel and sound, what sets it apart — the words an AI
// says it in —, what its products cost — the POS's price until one is typed here —, and many products put in it at once. Kept as
// it is typed. One made here may be deleted; the POS's three stay.

const FIELDS: readonly { k: Exclude<keyof SeriesFields, 'price'>; name: string; hint: string; max: number }[] = [
  { k: 'text', name: 'Description', hint: 'What this series is', max: 5000 }, { k: 'tone', name: 'Tone', hint: 'How it should feel and sound', max: 2000 }, { k: 'feat', name: 'Features', hint: 'What sets it apart', max: 2000 },
]

export default function SeriesBand({ brand, series, can, begin, onSaved, onAdd, onDelete, onClose, say }: {
  brand: Brand
  series: Series
  can: boolean
  /** Just made: its name is written first; or the field to begin at. */
  begin: 'name' | 'text' | 'tone' | 'feat' | null
  onSaved: (s: Series) => void
  onAdd: () => void
  onDelete: () => void
  onClose: () => void
  say: Tell
}) {
  const { choose } = useDrop()
  const box = useRef<HTMLElement>(null)
  const { doc, now, dirty, put, flush } = useKept(SERIES_BOOK[brand.id], series, say, onSaved)
  const from = useRef(begin)
  useEffect(() => {
    const el = from.current && box.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-field="${from.current}"]`)
    if (!el) return
    el.focus({ preventScroll: from.current === 'name' })
    if (from.current === 'name') el.select()
  }, [])
  const save = () => { if (!now.name.trim()) return say('Give this series a name'); void flush() }
  const field = ({ k, name, hint, max }: (typeof FIELDS)[number]) => (
    <label key={k}>
      <span>{name}</span>
      <textarea data-field={k} maxLength={max} readOnly={!can} placeholder={can ? hint : '–'} value={now[k]} onChange={e => put(() => ({ [k]: e.target.value }), true)} />
    </label>
  )
  return (
    <section ref={box} className={s.band} data-pv={tileOf(doc)} aria-label={shortSeries(now.name)}>
      <div className={s.bandHead}>
        <input
          className={s.bandName} data-field="name" aria-label="Name" placeholder="Name" maxLength={80} readOnly={!can} value={now.name}
          onChange={e => put(() => ({ name: e.target.value }), true)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save() } }}
        />
        {!brand.priced ? null : (
          <span className={s.bandPrice}>
            {can ? <>{doc.from ? 'From ' : null}<PriceField price={now.price} hint="Price" onPrice={price => put(() => ({ price }), true)} /></> : seriesPrice(doc)}
          </span>
        )}
        {can ? (
          <>
            <button type="button" className={`${f.btn} ${s.bandBtn}`} onClick={onAdd}><Icon name="plus" />Products</button>
            <button type="button" className={`${f.btn} ${s.bandSave}`} disabled={!dirty} title={!dirty && doc.by ? `Last saved by ${doc.by}` : undefined} onClick={save}>{dirty ? 'Save' : <><Icon name="check" />Saved</>}</button>
            {doc.no === null ? (
              <button type="button" className={`${f.round} ${s.bandRound}`} title="More" aria-label="More" aria-haspopup="menu" onClick={e => choose(e, { label: 'More', end: true, items: [{ name: 'Delete series', icon: 'trash', do: onDelete }] })}>
                <Icon name="more" />
              </button>
            ) : null}
          </>
        ) : null}
        <button type="button" className={`${f.round} ${s.bandRound}`} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div className={s.bandText}>{field(FIELDS[0])}</div>
      <div className={s.bandSide}>{FIELDS.slice(1).map(field)}</div>
    </section>
  )
}
