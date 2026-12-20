'use client'

import { useState, type KeyboardEvent } from 'react'
import type { OptionLists } from '@/lib/marketing/options'
import { FIELD_GLYPH, FIELD_TYPES, isChoiceType, type FieldType, type FormField } from '@/lib/marketing/tasks'
import FieldSettings from './FieldSettings'
import TableEditor from './TableEditor'
import b from './builder.module.css'

// What a stage fills in (`Workflow Builder.dc.html`): its fields, each with its glyph, its name (a note's words, in
// italic on cream), its kind and ✕ — a table's columns in a line under it with Edit table — and a field added by name
// and kind (Enter or Add). ⚙ opens a field's settings under it (FieldSettings); a table opens its
// editor as it is added, a choice its settings — it needs its options.

export const MAX_FIELDS = 20

const NEW_TABLE_COLS: NonNullable<FormField['cols']> = [
  { name: 'Item', type: 'Text' },
  { name: 'Qty', type: 'Number' },
  { name: 'Done', type: 'Checkbox' },
]

export default function FieldsEditor({
  form,
  onChange,
  presetRows,
  stageName,
  lists = {},
  hasPic = false,
  onTyped,
}: {
  form: FormField[]
  onChange: (next: FormField[]) => void
  /** A workflow template's tables keep preset rows; a quick task's do not (yet). */
  presetRows: boolean
  stageName: string
  lists?: OptionLists
  /** Whether the task has a PIC — else what the PIC sees is not asked. */
  hasPic?: boolean
  /** The field typed and not added yet (null: none) — for a Done that adds it rather than lose it. */
  onTyped?: (f: FormField | null) => void
}) {
  const [draft, setDraft] = useState('')
  const [kind, setKind] = useState<FieldType>('Text')
  const [table, setTable] = useState<number | null>(null)
  const [settings, setSettings] = useState<number | null>(null)

  const setField = (j: number, next: FormField) => onChange(form.map((f, k) => (k === j ? next : f)))
  const made = (words: string, k: FieldType): FormField | null => {
    const label = words.trim()
    if (!label) return null
    return k === 'Table'
      ? { label, type: 'Table', cols: NEW_TABLE_COLS.map(c => ({ ...c })), ...(presetRows ? { rows: [] } : {}) }
      : { label, type: k }
  }
  const type = (words: string, k: FieldType) => {
    setDraft(words)
    setKind(k)
    onTyped?.(made(words, k))
  }
  const add = () => {
    const f = made(draft, kind)
    if (!f || form.length >= MAX_FIELDS) return
    onChange([...form, f])
    type('', kind)
    if (kind === 'Table') setTable(form.length)
    setSettings(isChoiceType(kind) ? form.length : null)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    add()
  }
  const open = table !== null && form[table]?.type === 'Table' ? form[table] : null

  return (
    <div className={b.wbFields}>
      {form.map((f, j) => {
        const cols = f.cols ?? []
        const rows = presetRows ? f.rows ?? [] : []
        const kindText = f.type === 'Note' ? 'Note · read-only'
          : f.type === 'Table' ? (presetRows ? `Table · ${cols.length} × ${rows.length}` : `Table · ${cols.length} column${cols.length === 1 ? '' : 's'}`)
          : f.type
        return (
          <div key={j} className={`${b.wbFieldRow}${f.type === 'Note' ? ` ${b.wbFieldNote}` : ''}`}>
            <div className={b.wbFieldLine}>
              <span className={b.wbGlyph}>{FIELD_GLYPH[f.type]}</span>
              <input
                className={`${b.wbFieldName}${f.type === 'Note' ? ` ${b.wbFieldNameNote}` : ''}`}
                value={f.label}
                maxLength={f.type === 'Note' ? 300 : 60}
                onChange={e => setField(j, { ...f, label: e.target.value })}
                aria-label={f.type === 'Note' ? 'Note' : 'Field name'}
              />
              <span className={b.wbFieldType}>{kindText}</span>
              {f.type === 'Note' && !hasPic ? null : (
                <button type="button" className={b.fieldGear} aria-expanded={settings === j} aria-label={`Settings of ${f.label || 'this field'}`} title="Settings"
                  onClick={() => setSettings(k => (k === j ? null : j))}>⚙</button>
              )}
              <button type="button" className={b.wbFieldX} aria-label="Remove field"
                onClick={() => { setSettings(null); onChange(form.filter((_, k) => k !== j)) }}>×</button>
            </div>
            {f.type === 'Table' ? (
              <div className={b.wbTblLine}>
                <span className={b.wbTblSum}>
                  {cols.map(c => c.name || '…').join(' · ')}
                  {rows.length ? ` — ${rows.length} preset row${rows.length === 1 ? '' : 's'}` : ''}
                </span>
                <button type="button" className={b.wbTblEdit} onClick={() => setTable(j)}>Edit table</button>
              </div>
            ) : null}
            {settings === j ? <FieldSettings field={f} lists={lists} hasPic={hasPic} onChange={next => setField(j, next)} /> : null}
          </div>
        )
      })}
      {form.length < MAX_FIELDS ? (
        <div className={b.wbFieldAdd}>
          <input
            className={b.wbFieldInput}
            value={draft}
            onChange={e => type(e.target.value, kind)}
            onKeyDown={onKey}
            maxLength={kind === 'Note' ? 300 : 60}
            placeholder={kind === 'Note' ? 'Note' : kind === 'Table' ? 'Table name' : 'Field name'}
            aria-label="New field"
          />
          <select className={b.wbSelect} value={kind} onChange={e => type(draft, e.target.value as FieldType)} aria-label="Field type">
            {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <button type="button" className={b.fieldAddBtn} aria-label="Add field" disabled={!draft.trim()} onClick={add}>Add</button>
        </div>
      ) : null}
      {open && table !== null ? (
        <TableEditor field={open} stageName={stageName} presetRows={presetRows} onChange={next => setField(table, next)} onClose={() => setTable(null)} />
      ) : null}
    </div>
  )
}
