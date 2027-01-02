'use client'

import { FEATURES, fabricKey, saidOf, type FabricBook, type FabricSaid, type FeatureId } from '@/lib/marketing/fabrics'
import { useDrop, type DropList } from '../frame/Drop'
import { Icon } from '../frame/icons'
import s from './story.module.css'

// What each fabric can do: the POS's own series, one line each. Ticked in one drop-down that stays open (Loo, 2 Jan 2027: "可以做成下拉多选式"): ticked is
// yes, not ticked is not written. What it cannot do is said in the note; a "no" kept from before still shows, until it is ticked.

function listOf(name: string, now: FabricSaid, onPut: (to: FabricSaid) => void): DropList {
  const turn = (id: FeatureId): FabricSaid => ({ ...now, can: { ...now.can, [id]: now.can[id] === 'yes' ? undefined : 'yes' } })
  return {
    label: `Features of ${name}`, has: id => now.can[id as FeatureId] === 'yes', pick: id => onPut(turn(id as FeatureId)),
    items: FEATURES.map(x => ({ v: x.id, name: x.name, do: (next: (l: DropList) => void) => { const to = turn(x.id); onPut(to); next(listOf(name, to, onPut)) } })),
  }
}

export default function FabricFeatures({ series, book, can, onPut }: { series: readonly { name: string; colours: number }[]; book: FabricBook; can: boolean; onPut: (key: string, to: FabricSaid) => void }) {
  const { choose } = useDrop()
  return (
    <div className={s.fabrics}>
      {series.map(x => {
        const now = saidOf(book, x.name), key = fabricKey(x.name), on = FEATURES.filter(a => now.can[a.id])
        return (
          <section key={key} className={s.fabric} aria-label={x.name}>
            <header><b>{x.name}</b><small>{`${x.colours} colour${x.colours === 1 ? '' : 's'}`}</small></header>
            <button type="button" className={s.can} aria-haspopup="listbox" aria-label={`Features of ${x.name}`} disabled={!can} onClick={e => choose(e, listOf(x.name, now, to => onPut(key, to)))}>
              <span>{on.length ? on.map(a => <i key={a.id} data-is={now.can[a.id]}>{now.can[a.id] === 'no' ? <Icon name="x" /> : null}{a.name}</i>) : can ? 'Choose features' : '–'}</span>
              {can ? <Icon name="pick" /> : null}
            </button>
            <input className={s.in} aria-label={`Note on ${x.name}`} placeholder="Note" maxLength={300} readOnly={!can} value={now.note} onChange={e => onPut(key, { ...now, note: e.target.value })} />
          </section>
        )
      })}
    </div>
  )
}
