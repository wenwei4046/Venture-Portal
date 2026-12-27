'use client'

import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import { addCol, addRow, canSwap, COL_KINDS, COL_MAX, cutCol, cutRow, isUnnamed, setCol, setHead, swapTable, tableOf, type FlowDoc } from '@/lib/marketing/flow-doc'
import type { CanvasField } from '@/lib/marketing/canvas'
import type { MktMate } from '@/lib/marketing/work-list'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { cellWords, GridCell } from '../task/Grid'
import t from '../task/page.module.css'
import { colList, composing } from './lists'
import s from './flow.module.css'

// A table a stage asks for, being built (note 06): its columns' names on top, each with what it takes, its rows' names on the
// left; Enter goes to the next name and makes one after the last. The cells are its person's — they work as they will for them,
// and what is typed in them here is looked at, never kept.

type Side = 'col' | 'row'
const listed = (l: readonly string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0])

export default function GridEdit({ field, doc, onDoc, typed, onTyped, mates, today, fresh, onFresh }: {
  field: CanvasField
  doc: FlowDoc
  onDoc: (next: FlowDoc) => void
  /** What stands in its cells while it is looked at, a row at a time. */
  typed: string[][]
  onTyped: (cells: string[][]) => void
  mates: readonly MktMate[]
  today: string
  /** Just made: its first column is to be named. */
  fresh: boolean
  onFresh: () => void
}) {
  const { choose } = useDrop()
  const box = useRef<HTMLDivElement>(null)
  const want = useRef<{ side: Side; n: number } | null>(null)
  const v = tableOf(field)
  if (fresh && !want.current) want.current = { side: 'col', n: 0 }

  const settle = () => {
    const to = want.current
    const all = box.current?.querySelectorAll<HTMLInputElement>(to?.side === 'row' ? 'tbody th input' : 'thead th input')
    const el = to ? all?.[to.n] : undefined
    if (!el) return
    want.current = null
    el.focus({ preventScroll: true })
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }
  useEffect(() => {
    settle()
    if (fresh) onFresh()
  })

  const nameless = v.cols.flatMap((c, k) => (isUnnamed(c) ? [c.name.trim() || `Column ${k + 1}`] : []))
  const cell = (r: number, c: number) => typed[r]?.[c] ?? ''
  const put = (r: number, c: number, x: string) => onTyped(v.heads.map((_, i) => v.cols.map((_, k) => (i === r && k === c ? x : cell(i, k)))))
  /** Its shape changed; what stands in the cells moves along. */
  const reshape = (next: FlowDoc, cells?: string[][]) => {
    if (typed.length && cells) onTyped(cells)
    onDoc(next)
  }
  const all = () => v.heads.map((_, r) => v.cols.map((_, c) => cell(r, c)))
  const grow = (side: Side) => {
    want.current = { side, n: side === 'row' ? v.heads.length : v.cols.length }
    onDoc(side === 'row' ? addRow(doc, field.id) : addCol(doc, field.id))
  }
  const enter = (side: Side, n: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || composing(e)) return
    e.preventDefault()
    const names = side === 'row' ? v.heads : v.cols.map(c => c.name)
    if (n < names.length - 1) {
      want.current = { side, n: n + 1 }
      settle()
    } else if (names[n].trim()) grow(side)
  }

  return (
    <>
      <div className={t.gridBox} ref={box}>
        <table className={t.grid} style={{ '--cols': v.cols.length } as CSSProperties} aria-label={field.label || 'Table'}>
          <thead>
            <tr>
              <td />
              {v.cols.map((c, k) => {
                const kind = COL_KINDS.find(x => x.type === c.type) ?? COL_KINDS[0]
                return (
                  <th key={c.id} scope="col" className={s.th}>
                    <button type="button" className={s.thKind} title={kind.name} aria-label={`${c.name || `Column ${k + 1}`}: ${kind.name}`} aria-haspopup="listbox"
                      onClick={e => choose(e, colList(c.type, type => { if (type !== c.type) reshape(setCol(doc, field.id, k, { type }), all().map(r => r.map((x, i) => (i === k ? '' : x)))) }))}><Icon name={kind.icon} /></button>
                    <input className={isUnnamed(c) ? s.noName : undefined} placeholder={`Column ${k + 1}`} aria-label={`Column ${k + 1}`} maxLength={COL_MAX} value={c.name} onChange={e => onDoc(setCol(doc, field.id, k, { name: e.target.value }))} onKeyDown={enter('col', k)} />
                    {v.cols.length > 1 ? (
                      <button type="button" className={`${f.round} ${s.thCut}`} title="Remove column" aria-label={`Remove ${c.name || `column ${k + 1}`}`}
                        onClick={() => reshape(cutCol(doc, field.id, k), all().map(r => r.filter((_, i) => i !== k)))}><Icon name="x" /></button>
                    ) : null}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {v.heads.map((h, r) => (
              <tr key={r}>
                <th scope="row" className={s.th}>
                  <input placeholder={String(r + 1)} aria-label={`Row ${r + 1}`} maxLength={COL_MAX} value={h} onChange={e => onDoc(setHead(doc, field.id, r, e.target.value))} onKeyDown={enter('row', r)} />
                  {v.heads.length > 1 ? (
                    <button type="button" className={`${f.round} ${s.thCut}`} title="Remove row" aria-label={`Remove ${h || `row ${r + 1}`}`}
                      onClick={() => reshape(cutRow(doc, field.id, r), all().filter((_, i) => i !== r))}><Icon name="x" /></button>
                  ) : null}
                </th>
                {v.cols.map((c, k) => (
                  // What the workflow itself fills in stands, as it will for its person.
                  <td key={c.id} className={t.cell}>
                    {v.cells[r][k].trim() ? <span>{cellWords(c.type, v.cells[r][k])}</span> : <GridCell type={c.type} label={`${h || `Row ${r + 1}`}, ${c.name || `Column ${k + 1}`}`} v={cell(r, k)} mates={mates} today={today} put={x => put(r, k, x)} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={t.gridFoot}>
        <button type="button" className={t.add} onClick={() => grow('row')}><Icon name="plus" />Row</button>
        <button type="button" className={t.add} onClick={() => grow('col')}><Icon name="plus" />Column</button>
        <button type="button" className={t.add} title="Swap rows and columns" disabled={!canSwap(v)} onClick={() => reshape(swapTable(doc, field.id), v.cols.map((_, c) => v.heads.map((_, r) => cell(r, c))))}><Icon name="swap" />Swap</button>
      </div>
      {nameless.length ? <p className={s.nameThem} role="note">{`Give ${listed(nameless)} a name, so people know what to write.`}</p> : null}
    </>
  )
}
