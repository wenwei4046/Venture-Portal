'use client'

import { Select } from '@/components/hrv/select'
import s from './notify-done.module.css'

// Who is told once the task is done (2026-12-20 — the user: "想要加一个 Done Task 之后 Notify 某个人的功能"): picked on New
// Project and on the task's page. Without `onChange` it only says who.

export interface NotifyPerson { id: string; name: string }

export default function NotifyDone({ value, people, onChange, busy = false }: {
  value: readonly string[]
  people: readonly NotifyPerson[]
  onChange?: (next: string[]) => void
  busy?: boolean
}) {
  const nameOf = (id: string) => people.find(p => p.id === id)?.name ?? 'Someone'
  const rest = people.filter(p => !value.includes(p.id))
  if (!onChange && !value.length) return null
  return (
    <div className={s.row} role="group" aria-label="Notify when done">
      <span className={s.label}>🔔 Notify when done</span>
      {value.map(id => (
        <span key={id} className={s.chip}>
          {nameOf(id)}
          {onChange ? <button type="button" className={s.x} disabled={busy} aria-label={`Take off ${nameOf(id)}`} onClick={() => onChange(value.filter(x => x !== id))}>×</button> : null}
        </span>
      ))}
      {onChange && rest.length && value.length < 20 ? (
        <Select plain className={s.pick} value="" disabled={busy} aria-label="Add a person to notify" onChange={e => { if (e.target.value) onChange([...value, e.target.value]) }}>
          <option value="">+ Add person</option>
          {rest.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      ) : null}
    </div>
  )
}
