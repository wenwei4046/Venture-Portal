import { describe, expect, it } from 'vitest'
import { minutesFieldFromRow, rulesFromRow, startRows, tableAnswer, type MinutesField } from './minutes'

// A minutes template's fields and rules as the database keeps them (`mkt_minutes_check`; tests/member-sql/validate-marketing-minutes.mjs, -v2, -v3).
// What Builder › Minutes makes of them: minutes-form.test.ts, minutes-doc.test.ts.

const read = (v: unknown) => minutesFieldFromRow(v) as MinutesField

describe('a field as it is read', () => {
  it('with its id, its hint tidied, its columns and starting rows — a cell a column', () => {
    expect(read({ id: 'a', name: 'Attendees', type: 'People', req: true, pic: true, lock: true, help: '  Who came  ' }))
      .toEqual({ key: 'a', name: 'Attendees', type: 'People', req: true, pic: true, lock: true, help: 'Who came' })
    expect(read({ id: 's', name: 'Shot list', type: 'Table', cols: [{ name: 'Shot', type: 'Text' }, { name: 'Due', type: 'Nonsense' }], rows: [['Wide'], ['a', 'b', 'c']], staffCols: true }))
      .toEqual({ key: 's', name: 'Shot list', type: 'Table', req: false, pic: false, lock: false, cols: [{ name: 'Shot', type: 'Text' }, { name: 'Due', type: 'Date' }], rows: [['Wide', ''], ['a', 'b']], staffRows: true, staffCols: true })
  })
  it('which of the page’s sections it is, and what is already written in it (2026-12-27)', () => {
    expect(read({ id: 'd', name: 'Discussion', type: 'Table', ask: 'points', cols: [] }).ask).toBe('points')
    expect(read({ id: 'o', name: 'Objective', type: 'Long text', ask: 'nonsense', pre: 'We want to' })).toMatchObject({ pre: 'We want to' })
    expect(read({ id: 'o', name: 'Objective', type: 'Long text', ask: 'nonsense' })).not.toHaveProperty('ask')
  })
  it('of no known kind: none; without an id of its own: one for the page', () => {
    expect([minutesFieldFromRow({ name: 'Odd', type: 'Video' }), minutesFieldFromRow(null)]).toEqual([null, null])
    const [a, b] = [read({ name: 'A', type: 'Date' }), read({ id: 'not an id!', name: 'A', type: 'Date' })]
    expect(a.key).toMatch(/^[A-Za-z0-9_-]{1,24}$/)
    expect(b.key).toMatch(/^[A-Za-z0-9_-]{1,24}$/)
    expect(a.key).not.toBe(b.key)
  })
})

it('the rules: only a true is one, both PICs only where the PIC signs off', () => {
  expect(rulesFromRow({ sign: true, pic: 'yes', picAll: true, project: true })).toEqual({ sign: true, pic: false, picAll: false, project: true, file: false, lock: false })
  expect(rulesFromRow(null)).toEqual({ sign: false, pic: false, picAll: false, project: false, file: false, lock: false })
})

describe('a table', () => {
  const t = read({ id: 's', name: 'Shots', type: 'Table', cols: [{ name: 'Shot', type: 'Text' }, { name: 'Who', type: 'Person' }], rows: [['Wide', '']] })
  it('starts with its rows, two blank ones where it has none', () => {
    expect([startRows(t), startRows({ cols: t.cols })]).toEqual([[['Wide', '']], [['', ''], ['', '']]])
  })
  it('a project’s own minutes read the starting rows until somebody writes in; the staff’s own columns after the template’s', () => {
    expect(tableAnswer(t, undefined)).toEqual({ cols: ['Shot', 'Who'], types: ['Text', 'Person'], xcols: [], rows: [['Wide', '']] })
    expect(tableAnswer(t, { rows: [['Close', 'mei', 'Van']], xcols: ['Props'] })).toEqual({ cols: ['Shot', 'Who', 'Props'], types: ['Text', 'Person', 'Text'], xcols: ['Props'], rows: [['Close', 'mei', 'Van']] })
    expect(tableAnswer(t, { rows: [] }).rows).toEqual([])
  })
})
