'use client'

import { factsOf, rowsSeen, type ProductDoc } from '@/lib/marketing/stories'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import type { CutOff, Put } from './StoryTab'
import s from './story.module.css'
import { newId } from './view'

// Its facts (note 15): what SKU Master knows comes by itself, and each may be kept from customers; under it what Marketing
// fills in — the rows its kind is usually asked for, and its own. A Warranty nobody wrote of this one says its kind's, as customers
// read it: *Default* leads to where that is written.

export default function SpecTab({ d, can, put, cut, onWarranty }: { d: ProductDoc; can: boolean; put: Put; cut: CutOff; onWarranty: () => void }) {
  const facts = factsOf(d)
  const seen = rowsSeen(d)
  const row = (id: string, to: { name?: string; v?: string }) => put(now => ({ rows: now.rows.map(r => (r.id === id ? { ...r, ...to } : r)) }), true)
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
                    <td><span>{x.v}</span></td>
                    <td>{can
                      ? <button type="button" className={f.round} title={hint} aria-label={`${hint}: ${x.name}`} onClick={() => put(now => ({ off: off ? now.off.filter(k => k !== x.id) : [...now.off, x.id] }))}><Icon name={off ? 'eyeoff' : 'eye'} /></button>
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
        <tbody>
          {d.rows.map((r, i) => (
            <tr key={r.id} data-row={r.id} data-given={seen[i].given}>
              <th scope="row"><input aria-label="Name" placeholder="Name" maxLength={100} readOnly={!can} value={r.name} onChange={e => row(r.id, { name: e.target.value })} /></th>
              <td>
                <textarea
                  className={s.in} aria-label={r.name.trim() || 'Value'} placeholder={!can ? '–' : seen[i].given ? seen[i].v.trim() : undefined} rows={1} maxLength={5000} readOnly={!can}
                  value={can ? r.v : seen[i].v} onChange={e => row(r.id, { v: e.target.value })}
                />
                {seen[i].given ? <button type="button" className={s.given} title="Default warranty" aria-haspopup="dialog" onClick={onWarranty}>Default</button> : null}
              </td>
              <td>{can ? <button type="button" className={`${f.round} ${s.cut}`} title="Remove" aria-label={`Remove ${r.name.trim() || 'this row'}`} onClick={() => cut(`${r.name.trim() || 'The row'} is removed`, now => ({ rows: now.rows.filter(x => x.id !== r.id) }))}><Icon name="x" /></button> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {can ? <button type="button" className={s.addLine} onClick={() => put(now => ({ rows: [...now.rows, { id: newId(), name: '', v: '' }] }))}><Icon name="plus" />Row</button> : null}
    </>
  )
}
