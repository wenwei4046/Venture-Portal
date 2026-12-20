import { expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { TrackTask } from '@/lib/marketing/tracking'
import TeamWorkload, { type WorkPerson } from './TeamWorkload'

const task: TrackTask = {
  projectId: 'p1', trackId: 'TSK-1', title: 'Banner', sub: null, flow: '', flowName: '', flowIcon: '', cur: 1, stages: ['Draft', 'Design'], stageName: 'Design',
  owner: 'mei', ownerName: 'Mei', waitsOn: 'mei', tone: 'ok', why: 'On track', due: '2026-12-22', days: 2.4,
}
const person = (over: Partial<WorkPerson>): WorkPerson => ({ id: 'mei', name: 'Mei', role: 'Designer', capacity: 5, load: [task], loadLabel: '1 of 5 slots', loadTone: 'some', ...over })

it('each person’s tasks, their time on the stage and how full they are', () => {
  render(<TeamWorkload people={[person({}), person({ id: 'ali', name: 'Ali', load: [], loadLabel: 'Free', loadTone: 'free' })]} />)
  const mei = screen.getByRole('region', { name: 'Mei' })
  expect(within(mei).getByText('1 / 5 · Has room')).toBeTruthy()
  expect(within(mei).getByText('Stage 2/2 · Design')).toBeTruthy()
  expect(within(mei).getByText('2 days')).toBeTruthy()
  expect(within(mei).getByRole('link', { name: 'Banner' }).getAttribute('href')).toBe('/marketing/projects/TSK-1')
  expect(within(screen.getByRole('region', { name: 'Ali' })).getByText('0 / 5 · Free')).toBeTruthy()
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search person' }), { target: { value: 'ali' } })
  expect(screen.queryByRole('region', { name: 'Mei' })).toBeNull()
})
