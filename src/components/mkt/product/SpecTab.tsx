'use client'

import { useState } from 'react'
import { choicesOf } from '@/lib/marketing/choices'
import { isMeasured, measuresIn } from '@/lib/marketing/measures'
import { written } from '@/lib/marketing/bulk'
import { asksOf, factsOf, hintOf, isAsked, isLater, notAsked, rowsSeen, withAsked, type ProductDoc } from '@/lib/marketing/stories'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { choiceList } from './choiceList'
import SizeGrid from './SizeGrid'
import { FEATURES, saidOf, type FabricBook } from '@/lib/marketing/fabrics'
import type { CutOff, Put } from './StoryTab'
import s from './story.module.css'
import { newId } from './view'

// Its facts (note 15): what SKU Master knows comes by itself, and each may be kept from customers; under it what Marketing
// fills in — the rows every product of its kind has, whose names stay as they are, and its own; one of the first that it lacks is a press away. A Warranty nobody wrote of this one says its kind's, as customers
// read it: *Default* leads to where that is written.

type Row = ProductDoc['rows'][number]

export default function SpecTab({ d, can, put, cut, book, show = '', onWarranty, onFabrics }: { d: ProductDoc; can: boolean; put: Put; cut: CutOff; book: FabricBook; /** The row one was led to, by its id. */ show?: string; onWarranty: () => void; onFabrics: () => void }) {
  const { choose } = useDrop()
  const facts = factsOf(d)
  const seen = rowsSeen(d)
  // Every product of a kind shows the same rows: one it has not got stands there empty. A Warranty taken off was so on purpose: it is put back by hand.
  const without = can ? notAsked(d) : [], lacks = without.filter(a => a.name === 'Warranty')
  const order = asksOf(d.kind).map(a => a.name), rank = (r: Row) => { const n = order.indexOf(r.name); return n < 0 ? 100 : isLater(d.kind, r.name) ? 200 + n : n }
  const lines = [...d.rows.map((r, i) => ({ r, i })), ...without.filter(a => a.name !== 'Warranty' && !d.rows.some(r => r.id === a.id)).map(r => ({ r, i: -1 }))].sort((x, y) => rank(x.r) - rank(y.r))
  // Folded: what is filled in last, while nothing is in it; one that had something as this was opened stays.
  const [had] = useState(() => new Set(d.rows.filter(r => r.v.trim()).map(r => r.id)))
  const folded = ({ r }: { r: Row }) => isLater(d.kind, r.name) && !r.v.trim() && !had.has(r.id)
  const [more, setMore] = useState(false)
  const open = more || lines.some(x => x.r.id === show && folded(x))
  /** What is written in a row; one it has not got yet is put in its place by it. */
  const change = (at: Row, to: (v: string) => string) => (now: { rows: ProductDoc['rows'] }) => {
    const has = now.rows.find(r => r.id === at.id && (r.name === at.name || !isAsked(d.kind, at)))
    return { rows: has ? now.rows.map(r => (r === has ? { ...r, v: to(r.v) } : r)) : written({ kind: d.kind, options: d.options, rows: now.rows }, at, to('')) }
  }
  const remove = (r: ProductDoc['rows'][number]) => can ? <button type="button" className={`${f.round} ${s.cut}`} title="Remove" aria-label={`Remove ${r.name.trim() || 'this row'}`} onClick={() => cut(`${r.name.trim() || 'The row'} is removed`, now => ({ rows: now.rows.filter(x => x.id !== r.id) }))}><Icon name="x" /></button> : null
  return (
    <>
      {facts.length ? (
        <>
          <h3 className={s.specHead}><Icon name="link" />SKU Master<small>{`${d.skus} SKU${d.skus === 1 ? '' : 's'}`}</small></h3>
          <table className={s.spec}>
            <tbody>
              {facts.map(x => {
                const off = d.off.includes(x.id)
                const hint = off ? 'Show to customers' : 'Hide from customers'
                return (
                  <tr key={x.id} data-hid={off || undefined}>
                    <th scope="row"><span>{x.name}</span></th>
                    <td><span>{x.v}</span>{x.id === 'fabrics' ? <Cloths d={d} book={book} can={can} onOpen={onFabrics} /> : null}</td>
                    <td>{can
                      ? <button type="button" className={`${f.round} ${s.eyeOn}`} title={hint} aria-label={`${hint}: ${x.name}`} onClick={() => put(now => ({ off: off ? now.off.filter(k => k !== x.id) : [...now.off, x.id] }))}><Icon name={off ? 'eyeoff' : 'eye'} /></button>
                      : off ? <span title="Hidden from customers"><Icon name="eyeoff" /></span> : null}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      ) : null}
      <h3 className={s.specHead}><Icon name="pencil" />Marketing</h3>
      <table className={s.spec}>
        <colgroup><col className={s.colName} /><col /><col className={s.colCut} /></colgroup>
        <tbody>
          {lines.filter(x => open || !folded(x)).map(({ r, i }) => {
            const asked = isAsked(d.kind, r), c = can ? choicesOf(d.kind, r.name) : null, given = i >= 0 ? seen[i].given : undefined
            const off = i >= 0 && (!asked || r.v.trim() || given) ? remove(r) : null
            return isMeasured(d.kind, r.name) && measuresIn(r.v) ? (
              <tr key={r.id} data-row={r.id} data-sizes="">
                <th scope="row" colSpan={3}>
                  <div><span>{r.name}</span>{off}</div>
                  <SizeGrid key={d.key} d={d} name={r.name} v={r.v} can={can} onPut={to => put(change(r, to), true)} onCut={(words, to) => cut(words, change(r, to))} />
                </th>
              </tr>
            ) : (
              <tr key={r.id} data-row={r.id} data-given={given} data-pick={c ? '' : undefined}>
                <th scope="row">{asked ? <span>{r.name}</span> : <input aria-label="Name" placeholder="Name" maxLength={100} readOnly={!can} value={r.name} onChange={e => { const name = e.target.value; put(now => ({ rows: now.rows.map(x => (x.id === r.id ? { ...x, name } : x)) }), true) }} />}</th>
                <td>
                  <textarea
                    className={s.in} aria-label={r.name.trim() || 'Value'} placeholder={!can ? '–' : given ? seen[i].v.trim() : hintOf(d.kind, r)} rows={1} maxLength={5000} readOnly={!can}
                    value={can || i < 0 ? r.v : seen[i].v} onChange={e => { const v = e.target.value; put(change(r, () => v), true) }}
                  />
                  {c ? <button type="button" className={s.pick} title="Choose" aria-label={`Choose ${r.name}`} aria-haspopup="listbox" onClick={e => choose(e, choiceList(r.name, c, r.v, v => put(change(r, () => v))))}><Icon name="pick" /></button> : null}
                  {given ? <button type="button" className={s.given} title="Default warranty" aria-haspopup="dialog" onClick={onWarranty}>Default</button> : null}
                </td>
                <td>{off}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {lacks.length ? (
        <div className={s.lacks}>
          {lacks.map(a => <button key={a.id} type="button" aria-label={`Add ${a.name}`} onClick={() => put(now => ({ rows: withAsked(d.kind, now.rows, a) }))}><Icon name="plus" />{a.name}</button>)}
        </div>
      ) : null}
      {!open && lines.some(folded) ? <button type="button" className={s.addLine} aria-expanded={false} onClick={() => setMore(true)}><Icon name="down" />More details<small>{lines.filter(folded).length}</small></button> : null}
      {can ? <button type="button" className={s.addLine} onClick={() => put(now => ({ rows: [...now.rows, { id: newId(), name: '', v: '' }] }))}><Icon name="plus" />Row</button> : null}
    </>
  )
}

/** The series it comes in, as the POS has them on, and what Marketing wrote each can do; a press leads to where that is written. */
function Cloths({ d, book, can, onOpen }: { d: ProductDoc; book: FabricBook; can: boolean; onOpen: () => void }) {
  const cloths = d.options.cloths ?? []
  if (!cloths.length) return null
  return (
    <div className={s.cloths}>
      <ul aria-label="Fabric series">
        {cloths.map(c => {
          const said = saidOf(book, c.name), on = FEATURES.filter(x => said.can[x.id])
          return <li key={c.name}><b>{c.name}</b>{on.map(x => <i key={x.id} data-is={said.can[x.id]}><Icon name={said.can[x.id] === 'yes' ? 'check' : 'x'} />{x.name}</i>)}</li>
        })}
      </ul>
      {can ? <button type="button" aria-haspopup="dialog" onClick={onOpen}><Icon name="tint" />Fabric features</button> : null}
    </div>
  )
}
