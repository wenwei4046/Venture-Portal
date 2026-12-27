'use client'

import { useId, useState } from 'react'
import { typedPrice, type ContsOwnItem, type ContsSku } from '@/lib/conts/sku'
import FloatingWindow from './FloatingWindow'
import { EditingButtons } from './ui'
import c from './products.module.css'

/** IR SKU Master › Add item, and Edit on one added here (the user, 2026-12-24). `sku` = the one being changed. */
export default function OwnItemWindow({ sku, categories, busy, error, onClose, onSave }: {
  sku: ContsSku | null; categories: readonly string[]; busy: boolean; error: string; onClose: () => void; onSave: (item: ContsOwnItem) => void
}) {
  const titleId = useId(), listId = useId()
  const [d, setD] = useState({ code: sku?.code ?? '', name: sku?.name ?? '', description: sku?.description ?? '', category: sku?.category ?? '', uom: sku?.uom ?? '', erpSku: sku?.erp_sku ?? '', price: '', on: true })
  const price = typedPrice(d.price), badPrice = price === undefined
  const ready = d.name.trim() !== '' && (d.category.trim() !== '' || d.erpSku.trim() !== '') && !badPrice
  const field = (key: 'code' | 'name' | 'description' | 'category' | 'uom' | 'erpSku' | 'price', label: string, max: number, more: { note?: string; placeholder?: string; list?: string; disabled?: boolean } = {}) => (
    <label className={c.field}>
      <span className={c.fieldLabel}>{label.toUpperCase()}</span>
      <input className={c.fieldInput} aria-label={label} value={d[key]} maxLength={max} list={more.list} placeholder={more.placeholder} disabled={busy || more.disabled}
        inputMode={key === 'price' ? 'decimal' : undefined} aria-invalid={(key === 'price' && badPrice) || undefined} onChange={e => setD({ ...d, [key]: e.target.value })} />
      {more.note ? <span className={c.fieldNote}>{more.note}</span> : null}
    </label>
  )
  return (
    <FloatingWindow open layer="combo" labelledBy={titleId} onDismiss={() => { if (!busy) onClose() }}>
      <div className={c.winHead}><h2 id={titleId} className={c.confirmTitle}>{sku ? `Edit ${sku.code}` : 'Add item'}</h2></div>
      <div className={c.winBody}>
        <p className={c.note}>An item of the CRM&apos;s own, with its own name and price. The ERP is not changed.</p>
        {field('name', 'Name', 200)}
        {field('description', 'Description', 500, { note: 'Size, material or what is included. Customers can see it.' })}
        {field('category', 'Category', 60, { list: listId, note: 'One of the ERP’s. With a The Conts SKU below, the item takes that SKU’s category.' })}
        <datalist id={listId}>{categories.map(x => <option key={x} value={x} />)}</datalist>
        {field('uom', 'Unit', 20, { placeholder: 'PCS, SET, SQFT…' })}
        {field('erpSku', 'The Conts SKU', 120, { placeholder: 'RN-PAINTING', note: 'What a sales order sells it as; the name above goes in the remark. Many items can use one SKU.' })}
        {sku ? null : field('code', 'Code', 60, { note: 'Leave it blank for the next IR number.' })}
        {sku ? null : field('price', 'Selling price (RM)', 14, { note: badPrice ? 'Type a price above 0, such as 1,250.00.' : 'Without one, the quote shows No price yet.' })}
        {sku ? null : <label><input type="checkbox" checked={d.on} disabled={busy} onChange={e => setD({ ...d, on: e.target.checked })} /> Put it on the quote</label>}
        {error ? <p role="alert" className={c.danger}>{error}</p> : null}
      </div>
      <div className={c.winFoot}><div className={c.winFootRow}><span className={c.footSpacer} />
        <EditingButtons cancelLabel="Cancel" onCancel={onClose} saveLabel={sku ? 'Save' : 'Add item'} changes={ready ? 1 : 0} saving={busy}
          onSave={() => { if (ready) onSave({ code: d.code.trim(), name: d.name.trim(), description: d.description.trim(), category: d.category.trim(), uom: d.uom.trim(), erpSku: d.erpSku.trim(), ...(sku ? {} : { price: price ?? null, on: d.on }) }) }} />
      </div></div>
    </FloatingWindow>
  )
}
