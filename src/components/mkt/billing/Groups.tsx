'use client'

import { useState } from 'react'
import { alreadySays, monthShort, ready, rm, totalOf, type BookCo, type BookOwn, type CoSum, type StandGroup } from '@/lib/marketing/bill-book'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { rove } from '../frame/Layer'
import Own from './Own'
import { Mark, STANDS } from './parts'
import b from './billing.module.css'

/** Every company's month, by how its money stands; what may be submitted, submitted together. Under them what Finance billed by hand, by itself. */
export default function Groups({ groups, cos, own, month, pick, submit }: {
  groups: readonly StandGroup[]
  cos: readonly BookCo[]
  own: readonly BookOwn[]
  month: string
  pick: (co: string) => void
  /** `known`: Finance's own invoices that were said, by their ids. */
  submit: ((cos: readonly CoSum[], known: readonly string[]) => void) | null
}) {
  const { choose } = useDrop()
  if (!groups.length && !own.length) return <section className={`${f.sheet} ${b.empty}`}><Icon name="bill" /><b>No bills</b></section>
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
                  onClick={e => choose(e, { label: 'Submit all', end: true, look: `${b.pickCo} ${b.give}`, body: ({ close }) => <SubmitAll cos={can} own={own} month={month} go={picked => { close(true); submit(picked, own.map(o => o.id)) }} /> })}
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
      <Own list={own} cos={cos} pick={pick} />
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

/** Whose bills go, all of them ticked to begin with but those of a company Finance billed for the month by hand: that is said, and it is ticked by whoever read it. How much, at the foot. */
function SubmitAll({ cos, own, month, go }: { cos: readonly CoSum[]; own: readonly BookOwn[]; month: string; go: (cos: readonly CoSum[]) => void }) {
  const theirs = (c: CoSum) => own.filter(o => o.co === c.co.id)
  const [off, setOff] = useState<readonly string[]>(() => cos.filter(c => theirs(c).length).map(c => c.co.id))
  const on = cos.filter(c => !off.includes(c.co.id))
  return (
    <div className={b.cos} onKeyDown={rove}>
      <div className={f.opts} role="listbox" aria-label="Whose bills" aria-multiselectable="true">
        {cos.map(c => {
          const picked = !off.includes(c.co.id)
          const billed = theirs(c)
          return (
            <button
              key={c.co.id} type="button" role="option" data-opt="" className={`${f.opt}${picked ? ` ${f.optOn}` : ''}`} aria-selected={picked}
              onClick={() => setOff(picked ? [...off, c.co.id] : off.filter(x => x !== c.co.id))}
            >
              <Mark co={c.co} />
              <small>{rm(totalOf(ready(c.list)))}</small>
              <Icon name="check" className={f.tick} />
              {billed.length ? <em>{alreadySays(c.co, billed, month)}</em> : null}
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
