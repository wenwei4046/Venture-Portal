'use client'

import { useEffect, useState } from 'react'
import { phoneText } from '@/lib/leads/visits'
import { officeTime } from '@/lib/office-time'
import { asked, wordOf, type LogFieldDef, type LogVisit } from '@/lib/showroom-log/model'
import { nameIn, namesIn } from '@/lib/showroom-log/products'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import type { SetupProduct } from '@/lib/showroom-log/admin'
import type { Part } from './parts'
import s from './showroom.module.css'

const goods = (cell: string, all: readonly SetupProduct[]) => namesIn(cell).map(n => nameIn(all, n)).join(', ')
const day = (d: string | null) => (d ? officeTime(`${d}T00:00:00+08:00`).format('D MMM YYYY') : '')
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
  const a = v.extra[x.key], word = (w: string) => x.options.find(o => o.v === w)?.label ?? w
  return Array.isArray(a) ? a.map(word).join(', ') : x.kind === 'date' ? day(a ?? null) : a ? word(a) : ''
}

/** Who came to one branch in the last 90 days: a column a field of its form, its own among them. */
export default function Customers({ shop, acts }: Part) {
  const [rows, setRows] = useState<LogVisit[] | null | undefined>(undefined)
  const [find, setFind] = useState('')
  const read = acts.readLogCustomers
  useEffect(() => {
    let here = true
    read(shop.id).then(r => { if (here) setRows(r) }, () => { if (here) setRows(null) })
    return () => { here = false }
  }, [read, shop.id])
  const fields = shop.fields.filter(x => x.active)
  const cols = asked(fields, shop.sections, true).sort((a, b) => Number(b.key === 'visitOn') - Number(a.key === 'visitOn'))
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
            <tbody>{shown.map(({ v, cells }) => <tr key={v.id}>{cells.map((c, i) => <td key={cols[i].key} data-num={cols[i].key === 'sales' ? '' : undefined} title={c.length > 28 ? c : undefined}>{cols[i].key === 'status' ? <i data-is={v.status}>{c}</i> : c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
