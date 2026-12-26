import { expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { TaskRow } from '@/lib/marketing/task-table'
import TaskTable from './TaskTable'

const row = (title: string, over: Partial<TaskRow> = {}): TaskRow => ({
  key: title, trackId: `TSK-${title}`, project: 'Carres', emoji: '🛋️', title, detail: 'Stage 1/3 · First draft', status: 'In progress',
  tone: 'progress', due: null, late: 0, assignee: { name: 'Mei Ling', bg: 'none' }, ...over,
})

it('one view at a time, sorted as picked; a row opens its task', () => {
  render(<TaskTable data={{ mine: [row('A', { project: 'Hookka', due: '2026-12-21' }), row('B', { due: '2026-12-25' })], assigned: [row('C')], pending: [] }} />)
  expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Project', 'Status', 'Task Name', 'Due Date', 'Assignee'])
  const titles = () => screen.queryAllByRole('link').filter(a => a.textContent !== 'Work List').map(a => a.textContent)
  expect(titles()).toEqual(['A', 'B'])
  expect(screen.getByRole('link', { name: 'A' }).getAttribute('href')).toBe('/marketing/projects/TSK-A')
  const sort = screen.getByRole('combobox', { name: 'Sort by' })
  expect(Array.from((sort as HTMLSelectElement).options).map(o => o.text)).toEqual(['Project', 'Status', 'Task Name', 'Due Date', 'Assignee'])
  fireEvent.change(sort, { target: { value: 'project' } })
  expect(titles()).toEqual(['B', 'A'])
  fireEvent.click(screen.getByRole('button', { name: /^Task Assigned/ }))
  expect(titles()).toEqual(['C'])
  fireEvent.click(screen.getByRole('button', { name: /^Task Pending/ }))
  expect(titles()).toEqual([])
  expect(screen.getByText('Nothing waiting on others right now')).toBeTruthy()
})
