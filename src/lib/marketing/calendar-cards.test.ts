import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { calendarEvents, type CalEvent } from './calendar'
import { dayCards, hueOf, projectOf, signOf, signOfStage, stageOf, taskPaths, weekNo } from './calendar-cards'

const MEI = '00000000-0000-0000-0000-00000000000a'
const ALI = '00000000-0000-0000-0000-00000000000d'
const CAR = '10000000-0000-0000-0000-000000000001'
const P1 = '20000000-0000-0000-0000-000000000001'
const S1 = '20000000-0000-0000-0000-000000000003'

const board = boardFromRow({
  today: '2026-10-22',
  me: MEI,
  team: [{ id: MEI, full: 'Mei Ling', first: 'Mei' }, { id: ALI, full: 'Ali Hassan', first: 'Ali' }],
  subs: [{ id: CAR, code: 'CAR', name: 'Carres' }],
  projects: [
    { id: P1, trackId: 'MKT-CAR-2610-007', kind: 'product', sub: CAR, title: 'Year-End Video', status: 'active', cur: 1 },
    { id: S1, trackId: 'RCR-CAR-2610-001', kind: 'recurring', sub: CAR, title: 'Weekly reel', status: 'active', cur: 0, recur: { runs: ['2026-10-26'], status: 'active' } },
  ],
  stages: [
    // Out of order on purpose: the path follows the stages' numbers.
    { project: P1, idx: 2, name: 'Final', owner: ALI, status: 'planned', dueOn: '2026-10-28' },
    { project: P1, idx: 0, name: 'Script', owner: MEI, status: 'done', dueOn: '2026-10-14' },
    { project: P1, idx: 1, name: 'Edit', owner: ALI, status: 'changes', dueOn: '2026-10-21' },
    { project: S1, idx: 0, name: 'Plan', owner: MEI, status: 'planned', dueOn: '2026-10-20' },
  ],
})
const events = calendarEvents(board)
const ev = (o: Partial<CalEvent>): CalEvent => ({ ...events[0], ...o })

describe('the Calendar’s cards', () => {
  it('reads the task and the stage out of an event’s id', () => {
    expect(events.map(e => [projectOf(e) === P1, stageOf(e)])).toEqual([[true, 0], [true, 1], [false, null], [true, 2]])
    expect(stageOf({ id: 'd:x:3:Post date' })).toBe(3)
    expect(stageOf({ id: 'a:x:3' })).toBeNull()
  })

  it('a stage’s sign comes from its name', () => {
    expect(['Video script', 'Edit video', 'Post-production', 'Shooting', 'Poster design', 'Publish', 'Create video', 'Final check', 'Handover'].map(signOfStage))
      .toEqual(['note', 'scissors', 'scissors', 'camera', 'picture', 'upload', 'video', 'flag', 'list'])
  })

  it('colours by what the date is, and marks a run not opened yet', () => {
    expect(hueOf(ev({ kind: 'meet', icon: '🎬' }))).toBe('shoot')
    expect(hueOf(ev({ kind: 'meet', icon: '🗓️' }))).toBe('meet')
    expect(signOf(events[2])).toBe('repeat')
  })

  it('puts a day’s shoots in one box, first', () => {
    const cards = dayCards('2026-10-14', [ev({ id: 'd:p:0:Post', kind: 'post' }), ev({ id: 's:p:0' }), ev({ id: 'd:p:0:A', kind: 'meet', icon: '🎬' }), ev({ id: 'd:q:0:A', kind: 'meet', icon: '🎬' })])
    expect(cards.map(c => (c.shoots ? `shoots ${c.shoots.length}` : c.event.kind))).toEqual(['shoots 2', 'due', 'post'])
  })

  it('numbers a week in its month by its Monday', () => {
    expect(['2026-11-30', '2026-12-07', '2026-12-28'].map(weekNo)).toEqual([5, 1, 4])
  })
})

describe('a task’s path', () => {
  const paths = taskPaths(board, new Set(events.map(projectOf)))

  it('says each stage in order: done, now, later, whose, what it waits for, late', () => {
    expect(paths[P1].trackId).toBe('MKT-CAR-2610-007')
    expect(paths[P1].stages.map(s => [s.name, s.who, s.state, s.note, s.late])).toEqual([
      ['Script', 'Mei', 'done', null, false],
      ['Edit', 'Ali', 'now', 'Changes asked', true],
      ['Final', 'Ali', 'later', null, false],
    ])
  })

  it('a series’ stages are a pattern: no day, none of them running', () => {
    expect(paths[S1].stages.map(s => [s.due, s.state, s.late])).toEqual([[null, 'later', false]])
  })

  it('holds only the tasks asked for', () => {
    expect(Object.keys(taskPaths(board, [S1]))).toEqual([S1])
  })
})
