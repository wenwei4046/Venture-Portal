import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { calendarEvents } from './calendar'
import { kindOf, stageDays, weekRange, weeksOf, workloadOf, workOf } from './plan-weeks'

// 2026-12-24 — InHub's Workload on the portal's dates.
const board = boardFromRow({
  today: '2026-12-16',
  me: 'mei',
  team: [{ id: 'mei', full: 'Mei Ling', first: 'Mei' }, { id: 'ali', full: 'Ali Hassan', first: 'Ali' }],
  subs: [{ id: 'car', code: 'CAR', name: 'Carres' }],
  projects: [{ id: 'p1', trackId: 'TSK-CAR-2612-001', kind: 'quick', sub: 'car', title: 'Sofa process', status: 'active', cur: 1 }],
  stages: [
    { project: 'p1', idx: 0, name: 'Script', owner: 'mei', status: 'done', dueOn: '2026-12-08', sla: 1 },
    { project: 'p1', idx: 1, name: 'Edit video', owner: 'ali', status: 'accepted', dueOn: '2026-12-22', sla: 7 },
    { project: 'p1', idx: 2, name: 'Final check', owner: null, status: 'planned', dueOn: '2026-12-24', sla: 2 },
  ],
  dates: [{ project: 'p1', stage: 2, field: 'Go out', kind: 'post', day: '2026-12-28' }],
})
const events = calendarEvents(board)
const days = stageDays(board)

describe('the month as InHub’s weeks', () => {
  it('a week is the month’s its Monday is in', () => {
    expect(weeksOf('2026-12-16').map(w => `W${w.n} ${weekRange(w)}`)).toEqual(['W1 7 to 13 Dec', 'W2 14 to 20 Dec', 'W3 21 to 27 Dec', 'W4 28 Dec to 3 Jan'])
    expect(weeksOf('2026-11-01')).toHaveLength(5)
    expect(weeksOf('2027-02-01')[0].monday).toBe('2027-02-01')
  })
})

describe('what a week holds', () => {
  it('by kind of work, read from the stage’s name', () => {
    expect(events.map(kindOf)).toEqual(['pre', 'edit', 'approve', 'post'])
    expect(kindOf({ kind: 'meet', icon: '🎬', line2: 'Shoot' })).toBe('shoot')
    expect(kindOf({ kind: 'due', icon: '🔁', line2: 'Run 3 opens · Design poster' })).toBe('design')
  })
  it('a long stage’s days fall on the weeks they are worked in', () => {
    const edit = workOf(events, days).filter(w => w.who === 'ali').map(w => [w.monday, w.days])
    // Seven working days back from Tue 22 Dec: two in W3, five in W2.
    expect(edit).toEqual([['2026-12-21', 2], ['2026-12-14', 5]])
  })
})

describe('the month’s workload', () => {
  const l = workloadOf('2026-12-01', workOf(events, days), id => ({ mei: 'Mei', ali: 'Ali' })[id] ?? '—')
  it('counts five days a week for everybody with work, and unassigned work as nobody’s', () => {
    expect([l.people, l.cap, l.room, l.total]).toEqual([2, 10, 40, 10])
    expect(l.persons.map(p => [p.name, p.total.days, p.share])).toEqual([['Ali', 7, 70], ['Mei', 1, 10], ['Not assigned', 2, 20]])
    expect(l.byWeek.map(c => c.days)).toEqual([1, 5, 4, 0])
  })
  it('lists InHub’s five kinds and any other that has work', () => {
    expect(l.kinds.map(k => k.name)).toEqual(['Pre-production', 'Shooting', 'Editing', 'Designing', 'Approval', 'Posting'])
  })
  it('an empty month divides by nothing', () => {
    const none = workloadOf('2027-03-01', [], () => '')
    expect([none.total, none.cap, none.kinds.every(k => k.share === 0), none.persons]).toEqual([0, 5, true, []])
  })
})
