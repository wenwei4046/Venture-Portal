import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { dayInWeek, movableOf, movedWords, refusal } from './move'

// A stage's card dragged on the Calendar (2026-12-24): whose may be lifted, where they may land, what a week stands for.

const T = '2026-12-16' // a Wednesday
const board = boardFromRow({
  today: T, me: 'mei', team: [], subs: [{ id: 'car', code: 'CAR', name: 'Carres' }],
  projects: [
    { id: 'mine', trackId: 'TSK-mine', sub: 'car', kind: 'quick', title: 'A', status: 'active', cur: 1, owner: 'mei' },
    { id: 'theirs', trackId: 'TSK-theirs', sub: 'car', kind: 'quick', title: 'B', status: 'active', cur: 0, owner: 'ali' },
    { id: 'series', trackId: 'TSK-series', sub: 'car', kind: 'recurring', title: 'C', status: 'active', cur: 0, owner: 'mei' },
    { id: 'product', trackId: 'TSK-product', sub: 'car', kind: 'product', title: 'D', status: 'active', cur: 0, owner: 'mei' },
    { id: 'over', trackId: 'TSK-over', sub: 'car', kind: 'quick', title: 'E', status: 'done', cur: 0, owner: 'mei' },
  ],
  stages: [
    { project: 'mine', idx: 0, name: 'Idea', status: 'done', dueOn: '2026-12-10' },
    { project: 'mine', idx: 1, name: 'Script', status: 'accepted', dueOn: '2026-12-18' },
    { project: 'mine', idx: 2, name: 'Edit', status: 'planned', dueOn: '2026-12-22' },
    ...['theirs', 'series', 'product', 'over'].map(project => ({ project, idx: 0, name: 'Do', status: 'accepted', dueOn: '2026-12-18' })),
  ],
})

describe('moving a stage on the Calendar', () => {
  it('lets the owner lift the stages not done, and a manager everybody’s', () => {
    const own = movableOf(board, { manage: false, edit: true })
    expect(own).toEqual({ 's:mine:1': { from: T, before: null }, 's:mine:2': { from: '2026-12-18', before: 'Script' } })
    expect(Object.keys(movableOf(board, { manage: true, edit: false })).sort()).toEqual(['s:mine:1', 's:mine:2', 's:theirs:0'])
    expect(movableOf(board, { manage: false, edit: false })).toEqual({})
  })
  it('the stage after one that came late: not before the day its person is held to (2026-12-27)', () => {
    const late = { ...board, stages: board.stages.map(s => (s.project === 'mine' && s.idx === 1 ? { ...s, dayOn: '2026-12-29' } : s)) }
    expect(movableOf(late, { manage: true, edit: true })['s:mine:2']).toEqual({ from: '2026-12-29', before: 'Script' })
  })
  it('says why a day is refused', () => {
    const m = { from: '2026-12-18', before: 'Script' }
    expect(refusal(m, '2026-12-15', T)).toBe('Pick today or a later day')
    expect(refusal(m, '2026-12-17', T)).toBe('Script comes first, and is due 18 Dec')
    expect(refusal(m, '2026-12-18', T)).toBeNull()
  })
  it('takes a week as the weekday it is due on, this week never before today', () => {
    const tue = { on: '2026-12-22', due: '2026-12-22' }
    expect([dayInWeek('2026-12-28', tue, T), dayInWeek('2026-12-14', tue, T), dayInWeek('2026-12-21', tue, T)]).toEqual(['2026-12-29', T, '2026-12-22'])
  })
  // The review, 2026-12-27: a late one, let go on another week, was saved on today's own weekday — a Sunday.
  it('late, it keeps the weekday it was due on, and nobody who names a week is given a weekend', () => {
    const SUNDAY = '2026-12-20'
    const late = { on: SUNDAY, due: '2026-12-15' }
    expect([dayInWeek('2026-12-21', late, SUNDAY), dayInWeek('2026-12-14', late, SUNDAY)]).toEqual(['2026-12-22', SUNDAY])
    const weekend = { on: '2026-12-27', due: '2026-12-27' }
    expect([dayInWeek('2027-01-04', weekend, T), dayInWeek('2026-12-14', weekend, T)]).toEqual(['2027-01-08', '2026-12-18'])
    // Of this week only the weekend is left: no day of it.
    expect(dayInWeek('2026-12-14', { on: '2026-12-22', due: '2026-12-22' }, SUNDAY)).toBeNull()
  })
  it('says where it went, and what came along', () => {
    expect(movedWords('Script', '2026-12-21', 1)).toBe('Script is due 21 Dec · 1 later stage moved too')
    expect(movedWords('Edit', '2026-12-21', 0)).toBe('Edit is due 21 Dec')
  })
})
