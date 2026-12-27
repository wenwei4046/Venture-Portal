'use client'

import { useState } from 'react'
import { monthShort, ready, rm, totalOf, type BookCo, type CoSum, type StandGroup } from '@/lib/marketing/bill-book'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { rove } from '../frame/Layer'
import { Mark, STANDS } from './parts'
import b from './billing.module.css'

/** Every company's month, by how its money stands; what may be submitted, submitted together. */
export default function Groups({ groups, month, pick, submit }: { groups: readonly StandGroup[]; month: string; pick: (co: string) => void; submit: ((cos: readonly CoSum[]) => void) | null }) {
  const { choose } = useDrop()
  if (!groups.length) return <section className={`${f.sheet} ${b.empty}`}><Icon name="bill" /><b>No bills</b></section>
  return (
    <>
      {groups.map(g => {
        const name = g.is === 'soon' ? `From 1 ${monthShort(month)}` : STANDS[g.is].name
        const can = g.is === 'open' ? g.cos.filter(c => ready(c.list).length) : []
        return (
          <section key={g.is} className={f.sheet} aria-label={name}>
            <header className={b.head}>
              <i className={b.disc} data-is={g.is} aria-hidden="true"><Icon name={STANDS[g.is].icon} /></i>
              <h2>{name}</h2>
              <small>{rm(g.total)}</small>
              {submit && can.length > 1 ? (
                <button
                  type="button" className={`${f.btn} ${f.dark} ${b.small}`} aria-haspopup="dialog"
                  onClick={e => choose(e, { label: 'Submit all', end: true, look: `${b.pickCo} ${b.give}`, body: ({ close }) => <SubmitAll cos={can} go={picked => { close(true); submit(picked) }} /> })}
                >
                  Submit all
                </button>
              ) : null}
            </header>
            {g.cos.map(c => (
              <button
                key={c.co.id} type="button" className={b.row} onClick={() => pick(c.co.code)}
                title={`${c.co.name}\n${c.list.map(x => `${x.line.name}${x.line.note ? `, ${x.line.note}` : ''}: ${x.cell.amount === null ? 'no price' : rm(x.cell.amount)}`).join('\n')}`}
              >
                <Mark co={c.co} />
                <span className={b.names}>{c.what}</span>
                <b className={b.rm}>{rm(c.total)}</b>
                <Icon name="right" />
              </button>
            ))}
          </section>
        )
      })}
    </>
  )
}

/** Whose bill it is to be: New bill's list. */
export function PickCo({ cos, pick }: { cos: readonly BookCo[]; pick: (co: string) => void }) {
  return (
    <div className={b.cos} onKeyDown={rove}>
      <div className={f.opts} role="listbox" aria-label="Company">
        {cos.map(c => (
          <button key={c.id} type="button" role="option" data-opt="" className={f.opt} aria-selected="false" onClick={() => pick(c.code)}><Mark co={c} /><span>{c.name}</span></button>
        ))}
      </div>
    </div>
  )
}

/** Whose bills go, all of them ticked to begin with; how much, at the foot. */
function SubmitAll({ cos, go }: { cos: readonly CoSum[]; go: (cos: readonly CoSum[]) => void }) {
  const [off, setOff] = useState<readonly string[]>([])
  const on = cos.filter(c => !off.includes(c.co.id))
  return (
    <div className={b.cos} onKeyDown={rove}>
      <div className={f.opts} role="listbox" aria-label="Whose bills" aria-multiselectable="true">
        {cos.map(c => {
          const picked = !off.includes(c.co.id)
          return (
            <button
              key={c.co.id} type="button" role="option" data-opt="" className={`${f.opt}${picked ? ` ${f.optOn}` : ''}`} aria-selected={picked}
              onClick={() => setOff(picked ? [...off, c.co.id] : off.filter(x => x !== c.co.id))}
            >
              <Mark co={c.co} />
              <small>{rm(totalOf(ready(c.list)))}</small>
              <Icon name="check" className={f.tick} />
            </button>
          )
        })}
      </div>
      <div className={b.giveFoot}>
        <button type="button" data-opt="" className={`${f.btn} ${f.dark}`} disabled={!on.length} onClick={() => go(on)}>Submit {rm(on.reduce((a, c) => a + Math.round(totalOf(ready(c.list)) * 100), 0) / 100)}</button>
      </div>
    </div>
  )
}
