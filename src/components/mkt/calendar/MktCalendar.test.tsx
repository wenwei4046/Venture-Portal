import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boardFromRow } from '@/lib/marketing/board'
import { calendarEvents, readWindow } from '@/lib/marketing/calendar'
import { projectOf, taskPaths } from '@/lib/marketing/calendar-cards'
import { stageDays, type AnyView } from '@/lib/marketing/plan-weeks'
import MktCalendar from './MktCalendar'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const board = boardFromRow({
  today: '2026-12-16',
  me: 'mei',
  team: [{ id: 'mei', full: 'Mei Ling', first: 'Mei' }, { id: 'ali', full: 'Ali Hassan', first: 'Ali' }],
  subs: [{ id: 'car', code: 'CAR', name: 'Carres' }, { id: 'hk', code: 'HK', name: 'Hookka' }],
  projects: [
    { id: 'p1', trackId: 'MKT-CAR-2612-007', kind: 'product', sub: 'car', title: 'Sofa process', status: 'active', cur: 1 },
    { id: 'p2', trackId: 'TSK-HK-2612-002', kind: 'quick', sub: 'hk', title: 'Ad copy', status: 'active', cur: 0 },
  ],
  stages: [
    { project: 'p1', idx: 0, name: 'Script', owner: 'mei', status: 'done', dueOn: '2026-12-08' },
    { project: 'p1', idx: 1, name: 'Edit', owner: 'ali', status: 'accepted', dueOn: '2026-12-15' },
    { project: 'p1', idx: 2, name: 'Approval', owner: 'mei', status: 'planned', dueOn: '2026-12-22' },
    { project: 'p2', idx: 0, name: 'Copy', owner: 'mei', status: 'todo', dueOn: '2026-12-17' },
  ],
})
const events = calendarEvents(board)

const draw = (who: { id: string; name: string } | null = null, view: AnyView = 'month') => render(
  <MktCalendar events={events} paths={taskPaths(board, events.map(projectOf))} subs={board.subs} today={board.today} me="mei" who={who}
    people={{ mei: 'Mei', ali: 'Ali' }} days={stageDays(board)} view={view} day="2026-12-16" window={readWindow('2026-12-16')} />,
)
const cards = () => screen.queryAllByRole('link').map(a => a.getAttribute('aria-label'))

describe('the Calendar in InHub’s look', () => {
  beforeEach(() => {
    push.mockClear()
    // No movement: what folds away is gone at once.
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('draws every date as a card that opens its task by its code', () => {
    draw()
    expect(cards()).toHaveLength(4)
    expect(screen.getByRole('link', { name: /Sofa process.*Stage 2/ }).getAttribute('href')).toBe('/marketing/projects/MKT-CAR-2612-007')
    expect(screen.getByText('Overdue')).toBeTruthy()
    expect(document.querySelector('[aria-current="date"]')?.textContent).toBe('16')
  })

  it('filters by person, layer and done; a token takes each one off', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Me' }))
    expect(cards()).toHaveLength(3)
    fireEvent.click(screen.getByRole('radio', { name: 'Hide done' }))
    expect(cards()).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Me' }))
    expect(cards()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /Stage due dates/ }))
    expect(cards()).toHaveLength(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear all' })[0])
    expect(cards()).toHaveLength(4)
  })

  it('opens on one person from the search, and lets them go', () => {
    draw({ id: 'ali', name: 'Ali' })
    expect(cards()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ali' }))
    expect(cards()).toHaveLength(4)
  })

  it('pointing at a card lights the task’s other dates and says its code and whole path', () => {
    vi.useFakeTimers()
    draw()
    fireEvent.pointerOver(screen.getByRole('link', { name: /Stage 2/ }))
    expect(document.querySelectorAll('[data-kin]')).toHaveLength(3)
    expect(screen.queryByRole('group', { name: /preview/ })).toBeNull()
    act(() => void vi.advanceTimersByTime(160))
    const peek = screen.getByRole('group', { name: 'Sofa process, preview' })
    expect(within(peek).getByText('MKT-CAR-2612-007')).toBeTruthy()
    expect(within(peek).getAllByRole('listitem').map(li => li.textContent)).toEqual(['ScriptTue 8 DecMei', 'EditTue 15 DecAliOverdue', 'ApprovalTue 22 DecMei'])
    fireEvent.pointerOut(screen.getByRole('link', { name: /Stage 2/ }))
    act(() => void vi.advanceTimersByTime(360))
    expect(screen.queryByRole('group', { name: /preview/ })).toBeNull()
    expect(document.querySelectorAll('[data-kin]')).toHaveLength(0)
  })

  it('Month, Week, List; a month outside what was read is read again, still for the same person', () => {
    draw({ id: 'ali', name: 'Ali' })
    fireEvent.click(screen.getByRole('radio', { name: 'Week' }))
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('14 Dec – 20 Dec 2026')
    fireEvent.click(screen.getByRole('radio', { name: 'List' }))
    expect(screen.getByRole('heading', { level: 3, name: /Dec/ }).textContent).toBe('Tue 15 Dec')
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(push).toHaveBeenCalledWith('/marketing/calendar?d=2026-07-01&view=list&who=ali', { scroll: false })
  })

  it('To-do, Board and Workload stand beside the calendar on the same dates and Filter', () => {
    draw()
    fireEvent.click(screen.getByRole('radio', { name: 'To-do' }))
    const now = screen.getByRole('region', { name: 'W2, 14 to 20 Dec' })
    expect(within(now).getByText('This week')).toBeTruthy()
    expect(within(now).getAllByRole('link')).toHaveLength(2)
    expect(screen.queryByRole('radio', { name: 'Month' })).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Board' }))
    expect(screen.getByRole('columnheader', { name: 'Editing' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Approval' })).toBeTruthy()
    expect(screen.getByText('This month · Dec 2026')).toBeTruthy()
    expect(cards()).toHaveLength(4)

    fireEvent.click(screen.getByRole('radio', { name: 'Workload' }))
    expect(screen.getByRole('rowheader', { name: 'Mei' })).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'By stage' }))
    expect(screen.getByRole('rowheader', { name: 'Shooting' })).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Calendar' }))
    expect(screen.getByRole('radio', { name: 'Month' }).getAttribute('aria-checked')).toBe('true')
  })

  it('weeks past what was read are read again', () => {
    draw(null, 'board')
    expect(push).not.toHaveBeenCalled()
    for (let i = 0; i < 8; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(push).toHaveBeenLastCalledWith('/marketing/calendar?d=2027-08-01&view=board', { scroll: false })
  })
})
