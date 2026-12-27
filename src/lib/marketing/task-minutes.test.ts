import { describe, expect, it } from 'vitest'
import type { MinutesDoc } from './project'
import { minutesState, picWho } from './task-minutes'
import type { TaskPicMinutes } from './task'

// Where a task's meeting minutes stand, as its page says it (②a-3, 2026-10-25), and the PIC approving them (②a-4). New Task
// makes none since it is one window (2026-12-27); the tasks that have them keep them. The database's side is
// tests/member-sql/validate-marketing-task-minutes.mjs and validate-marketing-task-pic.mjs.

const RULES = { sign: true, pic: false, picAll: false, project: true, file: false, lock: true }
const doc: MinutesDoc = {
  id: 'm1', title: 'Kickoff', intake: true, status: 'draft', rev: 1, locked: false, notes: '', vals: { Attendees: ['s1', 's2', 's3'], Agenda: 'x' }, signed: { s1: 'now' },
  completedAt: null, completedBy: null, updatedBy: null,
  template: { id: 't1', version: 3, name: 'Kickoff', fields: [
    { key: 'a', name: 'Attendees', type: 'People', lock: true, req: true, pic: false }, { key: 'b', name: 'Agenda', type: 'Long text', lock: false, req: true, pic: true },
    { key: 'c', name: 'Signatures', type: 'Signature', lock: false, req: false, pic: false },
  ], rules: RULES },
}
const names: Record<string, string> = { s1: 'Mei', s2: 'Ali', s3: 'Siti' }
const name = (id: string) => names[id]

describe('whom the PIC’s approval waits for', () => {
  it('one PIC, either of two, or both', () => {
    expect(picWho({ pic: 'Kelvin', pic2: '' })).toBe('Kelvin (PIC)')
    expect(picWho({ pic: 'Kelvin', pic2: 'Hana' })).toBe('Kelvin or Hana (PIC)')
    expect(picWho({ pic: 'Kelvin', pic2: 'Hana' }, true)).toBe('Kelvin and Hana (PIC)')
    expect(picWho({ pic: ' ', pic2: '' })).toBe('the PIC')
    expect(picWho({ pic: '', pic2: 'Hana' })).toBe('Hana (PIC)')
  })
})

describe('a task’s minutes on its page', () => {
  const unsigned: MinutesDoc = { ...doc, template: { ...doc.template, rules: { ...RULES, sign: false } } }
  it('where they stand: whom they wait for to sign, complete — locked when the template says', () => {
    expect(minutesState(doc, name)).toEqual({ label: 'Waiting for Ali, Siti to sign', done: false })
    expect(minutesState({ ...doc, status: 'completed', locked: true }, name)).toEqual({ label: 'Complete · locked', done: true })
    expect(minutesState({ ...doc, status: 'completed' }, name)).toEqual({ label: 'Complete', done: true })
    expect(minutesState(unsigned, name)).toEqual({ label: 'Draft', done: false })
  })

  it('the PIC approving them: not sent, waiting for them — or for the other of two — sent back, approved, started before', () => {
    const pm: TaskPicMinutes = { status: 'minutes', pic: 'Kelvin', whatsapp: '012-345 6789', pic2: '', whatsapp2: '', link: null, link2: null, sentAt: null,
      reply: null, override: null, ok: null, edited: null }
    const both: MinutesDoc = { ...unsigned, template: { ...unsigned.template, rules: { ...unsigned.template.rules, picAll: true } } }
    expect(minutesState(doc, name, pm)).toEqual({ label: 'Waiting for Ali, Siti to sign', done: false })
    expect(minutesState(unsigned, name, pm)).toEqual({ label: 'Not sent to the PIC yet', done: false })
    expect(minutesState({ ...unsigned, status: 'sent' }, name, { ...pm, status: 'waiting_pic' })).toEqual({ label: 'Waiting for Kelvin (PIC)', done: false })
    expect(minutesState({ ...both, status: 'sent' }, name, { ...pm, status: 'waiting_pic', pic2: 'Hana', ok: { 1: { name: 'Kelvin Tan', at: null } } }))
      .toEqual({ label: 'Waiting for Hana (PIC) · Kelvin Tan approved', done: false })
    expect(minutesState({ ...unsigned, status: 'sent' }, name, { ...pm, status: 'changes', reply: { decision: 'changes', name: 'Kelvin Tan', reason: 'x', at: null, pic: 1 } }))
      .toEqual({ label: 'Changes requested by Kelvin Tan (PIC)', done: false, red: true })
    expect(minutesState({ ...unsigned, status: 'completed', locked: true }, name, { ...pm, status: 'active', reply: { decision: 'approved', name: 'Kelvin Tan', reason: '', at: null, pic: 1 } }))
      .toEqual({ label: 'Approved by Kelvin Tan via link · locked', done: true })
    expect(minutesState({ ...unsigned, status: 'sent' }, name, { ...pm, status: 'active', override: { by: 'SIA', at: null, reason: 'phone' } }))
      .toEqual({ label: 'Started before PIC approval', done: false })
  })
})
