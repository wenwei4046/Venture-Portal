import { expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { doneFromRow, type TaskRow } from '@/lib/marketing/task-table'
import AllTasks from './AllTasks'
import TaskTable from '../myspace/TaskTable'

const row = (title: string, over: Partial<TaskRow> = {}): TaskRow => ({
  key: title, trackId: `TSK-${title}`, project: 'Carres', emoji: '🛋️', title, detail: 'Stage 1/3 · First draft', status: 'In progress',
  tone: 'progress', due: null, late: 0, assignee: { name: 'Mei Ling', bg: 'none' }, ...over,
})
const done = doneFromRow([
  { id: 'a', trackId: 'TSK-A', title: 'Banner', sub: 'Carres', emoji: '🛋️', closed: true, day: '2026-12-01', parts: ['Design'], who: 'Rachel', whoTitle: null, mine: true },
  { id: 'b', trackId: 'TSK-B', title: 'Reel', sub: 'Hookka', emoji: '🪝', closed: false, day: '2026-12-10', parts: [], who: null, whoTitle: null },
  { trackId: 'junk' },
])
const titles = () => screen.queryAllByRole('link').filter(a => a.getAttribute('href')?.startsWith('/marketing/projects/')).map(a => a.textContent)

it('a finished task, as a row', () => {
  expect(done.map(r => [r.title, r.status, r.tone, r.detail, r.due, r.mine, r.assignee?.name ?? null])).toEqual([
    ['Banner', 'Done', 'done', 'Design', '2026-12-01', true, 'Rachel'], ['Reel', 'My part done', 'progress', 'TSK-B', '2026-12-10', false, null],
  ])
})

it('every task running under its project; searched; the finished ones, the last first, only one’s own when ticked', () => {
  render(<AllTasks running={[row('A', { project: 'Hookka' }), row('B'), row('C', { project: 'Hookka' })]} data={{ mine: [row('B')], assigned: [], pending: [] }} done={done} />)
  expect(screen.getAllByRole('rowheader').map(h => h.textContent)).toEqual(['🛋️ Carres 1', '🛋️ Hookka 2'])
  expect(titles()).toEqual(['B', 'A', 'C'])
  fireEvent.change(screen.getByRole('combobox', { name: 'Project' }), { target: { value: 'Hookka' } })
  expect(titles()).toEqual(['A', 'C'])
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search tasks' }), { target: { value: 'nothing' } })
  expect(screen.getByText('No task matches')).toBeTruthy()
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search tasks' }), { target: { value: '' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Project' }), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: /^Done/ }))
  expect(titles()).toEqual(['Reel', 'Banner'])
  expect(screen.getByRole('columnheader', { name: 'Done On' })).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Only mine' }))
  expect(titles()).toEqual(['Banner'])
})

it('My Space’s table: one’s own finished tasks, and the way to All Task', () => {
  render(<TaskTable data={{ mine: [], assigned: [], pending: [] }} done={done} />)
  expect(screen.getByRole('link', { name: 'All Task' }).getAttribute('href')).toBe('/marketing/tasks')
  fireEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Done' }))
  expect(titles()).toEqual(['Reel', 'Banner'])
})
