import { describe, expect, it } from 'vitest'
import { boardFromRow } from './board'
import { sortTasks, taskTable, type TaskRow } from './task-table'

// My Space's task table (2026-12-20): what each of its three views holds, and how it says it. Rachel manages, Mei does.
const MEI = '00000000-0000-0000-0000-00000000000a'
const RACHEL = '00000000-0000-0000-0000-00000000000b'
const CAR = '10000000-0000-0000-0000-000000000001'
const HK = '10000000-0000-0000-0000-000000000002'
const P = (n: number) => `20000000-0000-0000-0000-00000000000${n}`

const board = (me: string | null, stages: Record<string, unknown>[], projects: Record<string, unknown>[] = [], subtasks: Record<string, unknown>[] = []) =>
  boardFromRow({
    today: '2026-10-22', me,
    team: [{ id: MEI, full: 'Mei Ling', first: 'Mei' }, { id: RACHEL, full: 'Rachel Tan', first: 'Rachel' }],
    subs: [{ id: CAR, code: 'CAR', name: 'Carres', emoji: '🛋️' }, { id: HK, code: 'HK', name: 'Hookka', emoji: '🪝' }],
    projects: stages.map((_, i) => ({ id: P(i), trackId: `TSK-${i}`, kind: 'quick', sub: CAR, title: `Task ${i}`, status: 'active', cur: 0, owner: RACHEL, ...projects[i] })),
    stages: stages.map((s, i) => ({ project: P(i), idx: 0, name: 'Design', dept: '', appr: [], apprIdx: 0, startedAt: '2026-10-19T01:00:00Z', ...s })),
    subtasks,
  })
const NOW = new Date('2026-10-22T04:00:00Z')
const says = (rows: TaskRow[]) => rows.map(r => `${r.title} | ${r.status} | ${r.assignee?.name ?? '—'} | ${r.late}`)

describe('the three views', () => {
  it('a task given to somebody: My Task for its doer, Task Assigned for who owns it', () => {
    const stage = [{ owner: MEI, status: 'accepted', dueOn: '2026-10-20' }]
    const mei = taskTable(board(MEI, stage), NOW)
    expect([says(mei.mine), mei.assigned, mei.pending]).toEqual([['Task 0 | In progress | Mei Ling | 2'], [], []])
    const rachel = taskTable(board(RACHEL, stage), NOW)
    expect([rachel.mine, says(rachel.assigned), rachel.pending]).toEqual([[], ['Task 0 | In progress | Mei Ling | 2'], []])
    expect(rachel.assigned[0]).toMatchObject({ project: 'Carres', detail: 'Stage 1/1 · Design', trackId: 'TSK-0' })
  })

  it('handed in: pending for its doer, the approver named; the approver has it to approve', () => {
    const stage = [{ owner: MEI, status: 'review', appr: [{ kind: 'person', staff: RACHEL }] }]
    expect(says(taskTable(board(MEI, stage), NOW).pending)).toEqual(['Task 0 | Waiting for Rachel | Mei Ling | 0'])
    expect(says(taskTable(board(RACHEL, stage), NOW).mine)).toEqual(['Task 0 | Needs your approval | Mei Ling | 0'])
  })

  it('given out by the viewer, who approves it later: Task Assigned only, never Task Pending too', () => {
    const t = taskTable(board(RACHEL, [{ owner: MEI, status: 'accepted', appr: [{ kind: 'person', staff: RACHEL }] }]), NOW)
    expect([says(t.assigned), t.pending]).toEqual([['Task 0 | In progress | Mei Ling | 0'], []])
  })

  it('a stage nobody has yet shows to its owner; a done task and one’s own are not assigned', () => {
    const b = board(RACHEL, [{ status: 'todo' }, { owner: MEI, status: 'done' }, { owner: RACHEL, status: 'accepted' }], [{}, { status: 'done' }])
    expect(says(taskTable(b, NOW).assigned)).toEqual(['Task 0 | Not started | — | 0'])
  })

  it('a subtask: its assignee’s task, its stage owner’s assigned — late until it is approved, sent or not', () => {
    const sub = (status: string, startedAt: string | null = '2026-10-20T01:00:00Z') => [{ id: 's1', code: 'TSK-0-S1', project: P(0), stage: 0, title: 'Thumbnail', assignee: MEI, dueOn: '2026-10-21', status, startedAt }]
    const stage = [{ owner: RACHEL, status: 'accepted' }]
    const hers = taskTable(board(MEI, stage, [], sub('working')), NOW).mine
    expect([says(hers), hers[0].trackId]).toEqual([['Thumbnail | In progress | Mei Ling | 1'], 'TSK-0-S1'])
    expect(says(taskTable(board(RACHEL, stage, [], sub('ready')), NOW).assigned)).toEqual(['Thumbnail | Needs your review | Mei Ling | 1'])
    expect(says(taskTable(board(MEI, stage, [], sub('todo', null)), NOW).mine)).toEqual(['Thumbnail | Assigned | Mei Ling | 1'])
  })

  it('accept, then start: Assigned, Pending, In progress', () => {
    const at = (status: string, startedAt: string | null) => taskTable(board(MEI, [{ owner: MEI, status, startedAt }]), NOW).mine[0].status
    expect([at('todo', null), at('accepted', null), at('accepted', '2026-10-22T01:00:00Z')]).toEqual(['Assigned', 'Pending', 'In progress'])
  })

  it('nobody accepted it in four working hours: said in red, a stage as a subtask', () => {
    const was = '2026-10-21T01:00:00Z'
    const b = board(MEI, [{ owner: MEI, status: 'todo', startedAt: null, enteredAt: was }, { owner: RACHEL, status: 'accepted' }], [],
      [{ id: 's1', code: 'TSK-1-S1', project: P(1), stage: 0, title: 'Thumbnail', assignee: MEI, status: 'todo', createdAt: was }])
    expect(taskTable(b, NOW).mine.map(r => `${r.title} | ${r.status} | ${r.tone}`)).toEqual(['Task 0 | Not accepted | red', 'Thumbnail | Not accepted | red'])
  })

  it('a login on nobody’s record has none', () => {
    expect(taskTable(board(null, [{ owner: MEI, status: 'accepted' }]), NOW)).toEqual({ mine: [], assigned: [], pending: [] })
  })
})

it('sorted by status — sent back first, not started last —, by name, by assignee — nobody last', () => {
  const b = board(RACHEL, [{ status: 'todo' }, { owner: MEI, status: 'accepted' }, { owner: MEI, status: 'changes' }], [{ title: 'A' }, { title: 'C' }, { title: 'B' }])
  const by = (k: Parameters<typeof sortTasks>[1]) => sortTasks(taskTable(b, NOW).assigned, k).map(r => r.title).join('')
  expect([by('status'), by('title'), by('assignee')]).toEqual(['BCA', 'ABC', 'BCA'])
})

it('sorted by the soonest date (none last), or by project', () => {
  const b = board(MEI, [{ owner: MEI, status: 'accepted' }, { owner: MEI, status: 'accepted', dueOn: '2026-10-30' }, { owner: MEI, status: 'accepted', dueOn: '2026-10-25' }], [{}, {}, { sub: HK }])
  const { mine } = taskTable(b, NOW)
  expect(sortTasks(mine, 'due').map(r => r.title)).toEqual(['Task 2', 'Task 1', 'Task 0'])
  expect(sortTasks(mine, 'project').map(r => `${r.project} ${r.title}`)).toEqual(['Carres Task 1', 'Carres Task 0', 'Hookka Task 2'])
})
