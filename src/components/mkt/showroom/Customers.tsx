'use client'

import { useEffect, useState } from 'react'
import { phoneText, whyLine } from '@/lib/leads/visits'
import { fileRoute } from '@/lib/storage/browser'
import { officeTime } from '@/lib/office-time'
import { asked, inWords, isWhy, whyKey, wordOf, type LogFieldDef, type LogVisit } from '@/lib/showroom-log/model'
import { nameIn, namesIn } from '@/lib/showroom-log/products'
import { VOICE_BUCKET } from '@/lib/showroom-log/voice'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import type { SetupProduct } from '@/lib/showroom-log/admin'
import type { Part } from './parts'
import VoicePlay from './VoicePlay'
import s from './showroom.module.css'

const goods = (cell: string, all: readonly SetupProduct[]) => namesIn(cell).map(n => nameIn(all, n)).join(', ')
const day = (d: string | null) => (d ? officeTime(`${d}T00:00:00+08:00`).format('D MMM YYYY') : '')
/** One column for why, whatever the status. */
const WHY: LogFieldDef = { key: whyKey('close_sales'), label: '为什么', kind: 'many', section: '', must: false, options: [] }
/** What a visit has for one field of the form. */
export function cell(v: LogVisit, x: LogFieldDef, fields: readonly LogFieldDef[], all: readonly SetupProduct[]): string {
  switch (x.key) {
    case 'staff': return v.by
    case 'visitOn': return day(v.visitOn)
    case 'name': return v.name
    case 'phone': return v.phone ? phoneText(v.phone) : ''
    case 'repeat': return x.options.find(o => o.v === (v.repeat ? 'repeat' : 'new'))?.label ?? ''
    case 'source': case 'status': case 'brand': return v[x.key] ? wordOf(fields, x.key, v[x.key]) : ''
    case 'products': return goods(v.products, all)
    case 'items': return goods(v.items, all)
    case 'purchaseOn': return day(v.purchaseOn)
    case 'sales': return v.sales === null ? '' : v.sales.toLocaleString('en-US', { maximumFractionDigits: 2 })
    case 'orderNo': case 'addOns': case 'remarks': return v[x.key]
  }
  if (isWhy(x.key)) return v.whys.map(whyLine).join(' / ')
  const a = v.extra[x.key], word = (w: string) => x.options.find(o => o.v === w)?.label ?? w
  return Array.isArray(a) ? a.map(word).join(', ') : x.kind === 'date' ? day(a ?? null) : a ? word(a) : ''
}

/** What was pressed, then their own words, then their voice; under it what was said while the visit stood at another status. */
const Whys = ({ v, fields }: { v: LogVisit; fields: readonly LogFieldDef[] }) => v.whys.map(w => (
  <div key={w.status} data-was={w.on ? '' : undefined}>
    {w.on ? <i data-is={w.status}>{wordOf(fields, 'status', w.status)} · {officeTime(`${w.on}T00:00:00+08:00`).format('D MMM')}</i> : null}
    {w.picks.length ? <b>{w.picks.join('、')}</b> : null}
    {w.said ? <q>{w.said}</q> : null}
    {w.voice && v.voices?.[w.status] ? <VoicePlay className={s.hear} src={fileRoute(VOICE_BUCKET, v.voices[w.status]!.path)} seconds={w.voice} /> : null}
    {v.voices?.[w.status]?.heard ? <small>AI heard: {v.voices[w.status]!.heard}</small> : null}
  </div>
))

/** Who came to one branch in the last 90 days: a column a field of its form, its own among them. */
export default function Customers({ shop, acts }: Part) {
  const [rows, setRows] = useState<LogVisit[] | null | undefined>(undefined)
  const [find, setFind] = useState('')
  const read = acts.readLogCustomers
  useEffect(() => {
    let here = true
    read(shop.id).then(r => { if (here) setRows(r && r.map(v => ({ ...v, whys: inWords(v.whys, shop.fields) }))) }, () => { if (here) setRows(null) })
    return () => { here = false }
  }, [read, shop.id, shop.fields])
  const fields = shop.fields.filter(x => x.active && !isWhy(x.key))
  const why = shop.fields.some(x => x.active && isWhy(x.key)) || !!rows?.some(v => v.whys.length)
  const cols = asked(fields, shop.sections, 'close_sales', why ? [WHY] : []).sort((a, b) => Number(b.key === 'visitOn') - Number(a.key === 'visitOn'))
  const q = find.trim().toLowerCase()
  const shown = (rows ?? []).map(v => ({ v, cells: cols.map(x => cell(v, x, fields, shop.products)) })).filter(r => !q || r.cells.some(c => c.toLowerCase().includes(q)))
  return (
    <section className={`${f.sheet} ${s.box}`} aria-label="Customers">
      <header>
        <h2>{rows ? `${shown.length} ${shown.length === 1 ? 'customer' : 'customers'}` : 'Customers'}</h2>
        <label className={`${s.mark} ${s.find}`}><Icon name="find" /><input className={s.input} type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Find" aria-label="Find a customer" /></label>
      </header>
      {rows === undefined ? <p className={f.none}>Reading…</p> : rows === null ? <p className={f.none}>They could not be read just now</p> : !shown.length ? <p className={f.none}>{rows.length ? 'Nobody by that' : 'Nobody yet'}</p> : (
        <div className={s.wide} tabIndex={0} role="group" aria-label="Customers, by field">
          <table>
            <thead><tr>{cols.map(x => <th key={x.key} scope="col" data-num={x.key === 'sales' ? '' : undefined}>{x.label}</th>)}</tr></thead>
            <tbody>{shown.map(({ v, cells }) => <tr key={v.id}>{cells.map((c, i) => isWhy(cols[i].key) ? <td key={cols[i].key} data-why=""><Whys v={v} fields={fields} /></td> : <td key={cols[i].key} data-num={cols[i].key === 'sales' ? '' : undefined} title={c.length > 28 ? c : undefined}>{cols[i].key === 'status' ? <i data-is={v.status}>{c}</i> : c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
