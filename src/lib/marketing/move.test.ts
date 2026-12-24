import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { calendarEvents } from './calendar'
import { dayAt, movableOf, movedWords, refusal, withMoves } from './move'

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
  it('says why a day is refused', () => {
    const m = { from: '2026-12-18', before: 'Script' }
    expect(refusal(m, '2026-12-15', T)).toBe('Pick today or a later day')
    expect(refusal(m, '2026-12-17', T)).toBe('Script comes first, and is due 18 Dec')
    expect(refusal(m, '2026-12-18', T)).toBeNull()
  })
  it('takes a week as the same day of it, this week never before today', () => {
    expect(dayAt({ day: '2026-12-20' }, '2026-12-22', T)).toBe('2026-12-20')
    expect(dayAt({ week: '2026-12-28' }, '2026-12-22', T)).toBe('2026-12-29')
    expect(dayAt({ week: '2026-12-14' }, '2026-12-22', T)).toBe(T)
    expect(dayAt({ week: '2026-12-21' }, '2026-12-22', T)).toBe('2026-12-22')
    expect(dayAt({}, '2026-12-22', T)).toBeNull()
  })
  it('draws a dropped card on its new day, and says what came along', () => {
    const evs = calendarEvents(board)
    expect(withMoves(evs, {})).toBe(evs)
    expect(withMoves(evs, { 's:mine:1': '2026-12-21' }).find(e => e.id === 's:mine:1')?.day).toBe('2026-12-21')
    expect(movedWords('Script', '2026-12-21', 1)).toBe('Script is due 21 Dec · 1 later stage moved too')
    expect(movedWords('Edit', '2026-12-21', 0)).toBe('Edit is due 21 Dec')
  })
})
