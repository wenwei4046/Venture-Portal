'use client'

import type { CSSProperties } from 'react'
import { shortDay } from '@/lib/marketing/board'
import { loginNote, type MktMate } from '@/lib/marketing/work-list'
import type { TaskCol } from '@/lib/marketing/task'
import { colCalled, tableRows, type FormCol, type FormField } from '@/lib/marketing/tasks'
import DayPick from '../frame/DayPick'
import { clearLine, useDrop } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import t from './page.module.css'

// A table (note 06): its names on top and on the left, a cell where they meet. A row's name is what its template wrote in
// the first column; a row without one is numbered. What the template filled in stands; the rest is its person's, each cell as
// its column asks — and they may add rows.

const SIGN: Partial<Record<FormCol['type'], IconName>> = { Checkbox: 'tick', Date: 'date', Person: 'user' }
const DAY = /^\d{4}-\d{2}-\d{2}$/
/** A cell in words, as it is read. */
export const cellWords = (type: FormCol['type'], v: string) => (type === 'Checkbox' ? (v === 'true' ? 'Yes' : v === 'false' ? 'No' : '') : type === 'Date' && DAY.test(v) ? shortDay(v) : v)

/** A cell its person fills in, as its column asks. */
export function GridCell({ type, label, v, mates, today, put }: {
  type: FormCol['type']
  label: string
  v: string
  mates: readonly MktMate[]
  today: string
  put: (v: string, atOnce?: boolean) => void
}) {
  const { choose } = useDrop()
  const sign = SIGN[type]
  if (!sign) return <textarea rows={1} aria-label={label} value={v} maxLength={500} inputMode={type === 'Number' ? 'decimal' : undefined} onChange={e => put(e.target.value)} />
  return (
    <button
      type="button" aria-label={label} aria-haspopup="menu" className={v ? t.full : undefined}
      onClick={e => choose(e, type === 'Date' ? {
        label, body: ({ close }) => <DayPick day={DAY.test(v) ? v : null} today={today} from={null} pick={d => { close(true); put(d, true) }} clear={() => { close(true); put('', true) }} />,
      } : type === 'Checkbox' ? {
        label, now: v, pick: x => put(x, true), items: [{ v: 'true', name: 'Yes' }, { v: 'false', name: 'No' }, ...clearLine(!!v, () => put('', true))],
      } : {
        label, now: v, pick: x => put(x, true), items: [...mates.map(m => ({ v: m.name, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: loginNote(m) })), ...clearLine(!!v, () => put('', true))],
      })}
    >
      <Icon name={sign} /><span>{cellWords(type, v) || (type === 'Checkbox' ? 'Yes / No' : type)}</span>
    </button>
  )
}

export default function Grid({ f, value, extra, sid, edit }: {
  f: FormField
  /** Its rows as the stage keeps them. */
  value: unknown
  extra: readonly TaskCol[]
  /** The stage it is on: a column another stage fills in is only read here. */
  sid: string | null
  /** Its person fills it in. */
  edit?: { mates: readonly MktMate[]; today: string; put: (rows: string[][], atOnce?: boolean) => void }
}) {
  const cols: Pick<FormCol, 'name' | 'type' | 'stage'>[] = [...(f.cols ?? []), ...extra.map(c => ({ name: c.name, type: c.type }))]
  const preset = f.rows ?? []
  const kept = tableRows(value)
  const rows = kept.length ? [...kept, ...preset.slice(kept.length)] : preset.length ? preset : edit ? [[], [], []] : []
  const named = preset.length > 0 && preset.every(r => (r[0] ?? '').trim())
  const first = named ? 1 : 0
  const shown = cols.slice(first)
  const put = (r: number, c: number, v: string, atOnce = false) => {
    const next = rows.map(row => cols.map((_, k) => row[k] ?? ''))
    next[r][c] = v
    edit?.put(next, atOnce)
  }

  const cell = (r: number, c: number) => {
    const { type, stage } = cols[c]
    const v = rows[r][c] ?? ''
    const label = `${named && rows[r][0] ? rows[r][0] : `Row ${r + 1}`}, ${colCalled(cols[c], c)}`
    const fixed = !edit || !!(preset[r]?.[c] ?? '').trim() || (!!stage && !!sid && stage !== sid)
    if (fixed || !edit) return <td key={c} className={`${t.cell}${edit && !v ? ` ${t.cellOff}` : ''}`}><span>{cellWords(type, v)}</span></td>
    return <td key={c} className={t.cell}><GridCell type={type} label={label} v={v} mates={edit.mates} today={edit.today} put={(x, atOnce) => put(r, c, x, atOnce)} /></td>
  }

  return (
    <>
      <div className={t.gridBox}>
        <table className={`${t.grid}${named ? '' : ` ${t.gridNo}`}`} style={{ '--cols': shown.length } as CSSProperties} aria-label={f.label}>
          <thead>
            <tr>
              <td />
              {shown.map((c, k) => <th key={k} scope="col"><span title={c.name}>{colCalled(c, k + first)}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                <th scope="row">
                  {named && edit && !(preset[r]?.[0] ?? '').trim() ? (
                    <input placeholder={String(r + 1)} aria-label={`Row ${r + 1}`} maxLength={500} value={row[0] ?? ''} onChange={e => put(r, 0, e.target.value)} />
                  ) : <span title={named ? row[0] : undefined}>{(named && row[0]) || r + 1}</span>}
                </th>
                {shown.map((_, k) => cell(r, k + first))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit ? (
        <div className={t.gridFoot}>
          <button type="button" className={t.add} onClick={() => edit.put([...rows.map(row => cols.map((_, k) => row[k] ?? '')), cols.map(() => '')])}><Icon name="plus" />Row</button>
        </div>
      ) : null}
    </>
  )
}
