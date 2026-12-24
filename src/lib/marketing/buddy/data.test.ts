import { describe, expect, it } from 'vitest'
import { birthdayOn, buddyFromRow, choiceToRow, daysIn, waiting } from './data'

describe('the buddies as the database hands them over', () => {
  it('nothing yet: the tiger, nobody to call, no work', () => {
    expect(buddyFromRow(null)).toMatchObject({ set: { who: ['tiger'] }, bday: '', fed: [], first: '', tasks: [] })
  })
  it('a stage is a task: its id, its kind from its name, its days; the name said as a name', () => {
    const d = buddyFromRow({ set: { who: ['pig'], bday: '08-31' }, fed: ['p1:0'], first: 'MEI', tasks: [
      { p: 'p1', i: 0, title: 'Reel', stage: 'Shooting', due: '2026-12-24', days: 2, doneAt: null, mine: true },
      { p: 'p1', i: 1, title: 'Reel', stage: 'Video editing', due: null, days: 0, doneAt: '2026-12-23T02:00:00Z', mine: false }, { i: 2 }, 'x'] })
    expect([d.first, d.bday, d.fed]).toEqual(['Mei', '08-31', ['p1:0']])
    expect(d.tasks.map(t => [t.id, t.kind, t.days, t.done, t.mine])).toEqual([['p1:0', 'shoot', 2, false, true], ['p1:1', 'edit', 1, true, false]])
    expect(waiting(d, Date.parse('2026-12-23T08:00:00Z'))).toBe(1)
    expect(waiting({ ...d, fed: ['p1:1'] }, Date.parse('2026-12-23T08:00:00Z'))).toBe(0)
  })
  it('a choice sent back as the database takes it: the birthday only when it is a day', () => {
    const { set } = buddyFromRow(null)
    expect(choiceToRow(set, '02-29')).toMatchObject({ who: ['tiger'], bday: '02-29' })
    expect('bday' in choiceToRow(set, '13-40')).toBe(false)
  })
  it('a birthday: today, or up to three days late — over a new year too; the 29th of February on the 28th', () => {
    expect(['12-23', '12-22', '12-20', '12-19', '12-24', ''].map(b => birthdayOn(b, '2026-12-23'))).toEqual(['bday', 'bdlate', 'bdlate', null, null, null])
    expect(birthdayOn('12-31', '2027-01-02')).toBe('bdlate')
    expect([birthdayOn('02-29', '2027-02-28'), birthdayOn('02-29', '2028-02-28'), birthdayOn('02-29', '2028-02-29')]).toEqual(['bday', null, 'bday'])
    expect([daysIn(2), daysIn(4), daysIn(0)]).toEqual([29, 30, 31])
  })
})
