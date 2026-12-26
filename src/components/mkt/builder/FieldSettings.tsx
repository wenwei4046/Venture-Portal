'use client'

import { useState } from 'react'
import { Select } from '@/components/hrv/select'
import { OPTION_MAX, type OptionLists } from '@/lib/marketing/options'
import { CAL_KINDS, isChoiceType, MAX_FIELD_OPTIONS, type CalKind, type FormField } from '@/lib/marketing/tasks'
import CanvasSwitch from '../workflows/CanvasSwitch'
import c from '../workflows/canvas.module.css'
import b from './builder.module.css'

// A quick task's field's settings (2026-12-20 — the user: "Canvas template 点不到"), what a workflow's canvas sets on its
// own: required before its stage is handed in (unset = yes, a table's too since 2026-12-27), seen by the PIC (only on a task that has one),
// a date on the calendar, a choice's options — its own, or a shared list's.

export default function FieldSettings({ field, lists, hasPic, onChange }: {
  field: FormField
  lists: OptionLists
  hasPic: boolean
  onChange: (next: FormField) => void
}) {
  const [opt, setOpt] = useState('')
  const set = (patch: Partial<FormField>) => onChange({ ...field, ...patch })
  const opts = field.opts ?? []
  const names = Object.keys(lists)
  const word = opt.trim().replace(/\s+/g, ' ')
  const mayAdd = !!word && opts.length < MAX_FIELD_OPTIONS && !opts.some(o => o.toLowerCase() === word.toLowerCase())
  const add = () => {
    if (!mayAdd) return
    set({ opts: [...opts, word] })
    setOpt('')
  }
  const cal = field.cal ?? null
  return (
    <div className={b.fieldSet} role="group" aria-label={`Settings of ${field.label || 'this field'}`}>
      {isChoiceType(field.type) ? (
        <>
          {names.length ? (
            <label className={b.field}>
              <span className={b.wbLevelN}>Options</span>
              <Select plain className={b.pickBox} value={field.list ?? ''} onChange={e => set({ list: e.target.value || undefined })}>
                <option value="">Own options</option>
                {names.map(n => <option key={n} value={n}>Shared list · {n}</option>)}
              </Select>
            </label>
          ) : null}
          {field.list ? null : (
            <>
              {opts.length ? (
                <div className={c.opts}>
                  {opts.map(o => (
                    <span key={o} className={c.opt}>
                      {o}
                      <button type="button" className={c.optX} aria-label={`Remove ${o}`} onClick={() => set({ opts: opts.filter(x => x !== o) })}>×</button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className={c.optAdd}>
                <input className={c.popInput} value={opt} maxLength={OPTION_MAX} aria-label="New option" placeholder="New option"
                  onChange={e => setOpt(e.target.value)}
                  onKeyDown={e => {
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                    e.preventDefault()
                    add()
                  }} />
                <button type="button" className={c.optBtn} aria-label="Add option" disabled={!mayAdd} onClick={add}>Add</button>
              </div>
            </>
          )}
        </>
      ) : null}
      {field.type === 'Note' ? null : (
        <CanvasSwitch on={field.req !== false} label="Required" onChange={req => set({ req })} />
      )}
      {hasPic ? <CanvasSwitch on={field.pic !== false} label="Visible to PIC" onChange={pic => set({ pic })} /> : null}
      {field.type === 'Date' ? (
        <>
          <CanvasSwitch on={!!cal} label="Show on calendar" onChange={on => set({ cal: on ? { kind: 'post', pic: false } : null })} />
          {cal ? (
            <Select plain className={b.pickBox} aria-label="Which date is it?" value={cal.kind}
              onChange={e => set({ cal: { ...cal, kind: e.target.value as CalKind } })}>
              {CAL_KINDS.map(k => <option key={k.key} value={k.key}>{k.glyph} {k.label}</option>)}
            </Select>
          ) : null}
          {cal && hasPic ? <CanvasSwitch on={cal.pic} label="On the PIC's calendar" onChange={pic => set({ cal: { ...cal, pic } })} /> : null}
        </>
      ) : null}
    </div>
  )
}
