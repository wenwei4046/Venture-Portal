import { expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { minutesListFromRow } from '@/lib/marketing/minutes-list'
import MeetingMinutes from './MeetingMinutes'

const data = minutesListFromRow({ people: {}, subs: [{ id: 'a', name: 'Carres' }, { id: 'b', name: '2990' }], rows: [
  { id: '1', title: 'Kickoff', day: '2026-11-20', project: 'p1', sub: 'a', status: 'completed', text: 'Budget' },
  { id: '2', title: 'Monthly', day: '2026-12-01', project: 'p2', sub: 'b', status: 'draft' }] })
const titles = () => screen.queryAllByRole('link').map(a => a.textContent)

it('lists every minutes, newest first — searched, by subsidiary, sorted; a row opens its project; nothing to edit', () => {
  render(<MeetingMinutes data={data} />)
  expect(titles()).toEqual(['Monthly', 'Kickoff'])
  expect(screen.getByRole('link', { name: 'Kickoff' }).getAttribute('href')).toBe('/marketing/projects/p1')
  expect(screen.queryAllByRole('button')).toEqual([])
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'title' } })
  expect(titles()).toEqual(['Kickoff', 'Monthly'])
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'budget' } })
  expect(titles()).toEqual(['Kickoff'])
  fireEvent.change(screen.getByRole('combobox', { name: 'Subsidiary' }), { target: { value: 'b' } })
  expect(screen.getByText('No minutes match')).toBeTruthy()
})

it('+ New Task opens one written with meeting minutes — for whoever may open a task', () => {
  render(<MeetingMinutes data={data} canOpen />)
  expect(screen.getByRole('link', { name: '+ New Task' }).getAttribute('href')).toBe('/marketing/new?minutes=1')
})
