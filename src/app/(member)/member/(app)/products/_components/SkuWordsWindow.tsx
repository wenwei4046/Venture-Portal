'use client'

import { useId, useState } from 'react'
import type { ContsSku } from '@/lib/conts/sku'
import FloatingWindow from './FloatingWindow'
import { EditingButtons } from './ui'
import c from './products.module.css'

/** IR SKU Master › Edit on an ERP SKU (the user, 2026-12-27: "全部都能改description"): the name and description the CRM shows.
 *  The description starts blank, not as the ERP's: that one names suppliers, and what is saved here customers can see. */
export default function SkuWordsWindow({ sku, busy, error, onClose, onSave }: {
  sku: ContsSku; busy: boolean; error: string; onClose: () => void; onSave: (words: { name: string | null; description: string | null }) => void
}) {
  const titleId = useId()
  const [name, setName] = useState(sku.name), [words, setWords] = useState(sku.own_description ?? '')
  const next = { name: name.trim() === sku.erp_name.trim() ? null : name.trim() || null, description: words.trim() || null }
  const changed = next.name !== sku.own_name || next.description !== sku.own_description
  return (
    <FloatingWindow open layer="combo" labelledBy={titleId} onDismiss={() => { if (!busy) onClose() }}>
      <div className={c.winHead}><h2 id={titleId} className={c.confirmTitle}>Edit {sku.code}</h2></div>
      <div className={c.winBody}>
        <p className={c.note}>Shown in the CRM and on quotations. The ERP is not changed.</p>
        <label className={c.field}>
          <span className={c.fieldLabel}>NAME</span>
          <input className={c.fieldInput} aria-label="Name" value={name} maxLength={200} placeholder={sku.erp_name} disabled={busy} onChange={e => setName(e.target.value)} />
          <span className={c.fieldNote}>ERP name: {sku.erp_name || 'none'}. Leave it blank to use that.</span>
        </label>
        <label className={c.field}>
          <span className={c.fieldLabel}>DESCRIPTION</span>
          <input className={c.fieldInput} aria-label="Description" value={words} maxLength={500} disabled={busy} onChange={e => setWords(e.target.value)} />
          <span className={c.fieldNote}>Customers can see it. The ERP&apos;s own description is never shown to them.</span>
        </label>
        {error ? <p role="alert" className={c.danger}>{error}</p> : null}
      </div>
      <div className={c.winFoot}><div className={c.winFootRow}><span className={c.footSpacer} />
        <EditingButtons cancelLabel="Cancel" onCancel={onClose} saveLabel="Save" changes={changed ? 1 : 0} saving={busy} onSave={() => { if (changed) onSave(next) }} />
      </div></div>
    </FloatingWindow>
  )
}
