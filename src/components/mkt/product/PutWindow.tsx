'use client'

import { useMemo, useState } from 'react'
import { findsProduct, kindName, kindsOf, shortSeries, tileOf, type Brand, type ProductRow, type Series } from '@/lib/marketing/stories'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import { Dot, Pic, Search } from './parts'
import s from './shop.module.css'

// Many products into one series at once (note 15): a press ticks one, *Add n* puts them there. One that is in another series
// already wears that one's dot.

export default function PutWindow({ brand, rows, series, all, onAdd, onClose }: { brand: Brand; rows: readonly ProductRow[]; series: Series; all: readonly Series[]; onAdd: (keys: string[]) => void; onClose: () => void }) {
  const [on, setOn] = useState<readonly string[]>([])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const free = useMemo(() => rows.filter(r => r.series !== series.id), [rows, series])
  const kinds = kindsOf(brand, free)
  const shown = useMemo(() => {
    const word = q.trim().toLowerCase()
    return free.filter(r => (!kind || r.kind === kind) && (!word || findsProduct(r).includes(word)))
      .sort((a, b) => Number(!!b.face) - Number(!!a.face) || kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.name.localeCompare(b.name, 'en', { numeric: true }))
  }, [free, kind, kinds, q])
  const name = shortSeries(series.name)
  return (
    <MvWindow label={`Products for ${name}`} look={s.window} onClose={onClose}>
      <div className={s.winHead}>
        <h2><i className={s.seriesDot} data-pv={tileOf(series)} aria-hidden="true" /><span>{name}</span></h2>
        <Search q={q} onQ={setQ} />
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div className={s.winKinds}>
        <div className={`${f.seg} ${f.words}`} role="group" aria-label="Category">
          {['', ...kinds].map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{k ? kindName(k) : 'All'}</button>)}
        </div>
      </div>
      <div className={s.grid}>
        {shown.map(r => {
          const at = all.find(x => x.id === r.series)
          return (
            <button key={r.key} type="button" className={s.tick} aria-pressed={on.includes(r.key)} onClick={() => setOn(was => (was.includes(r.key) ? was.filter(k => k !== r.key) : [...was, r.key]))}>
              <Pic shot={r.face} />
              <span>{at ? <Dot series={at} /> : null}<b>{r.name}</b></span>
              <i className={s.ticked} aria-hidden="true"><Icon name="check" /></i>
            </button>
          )
        })}
        {shown.length ? null : <p className={f.none} style={{ gridColumn: '1 / -1' }}>No results</p>}
      </div>
      <div className={s.winFoot}>
        <button type="button" className={`${f.btn} ${f.dark}`} disabled={!on.length} onClick={() => onAdd([...on])}>{on.length ? `Add ${on.length}` : 'Add'}</button>
      </div>
    </MvWindow>
  )
}
