import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boardFromRow } from '@/lib/marketing/board'
import { calendarEvents, readWindow } from '@/lib/marketing/calendar'
import { projectOf, taskPaths } from '@/lib/marketing/calendar-cards'
import { stageDays, type AnyView } from '@/lib/marketing/plan-weeks'
import { movableOf } from '@/lib/marketing/move'
import MktCalendar from './MktCalendar'

const actions = vi.hoisted(() => ({ moveMktStage: vi.fn(), undoMktMove: vi.fn() }))
vi.mock('@/lib/marketing/calendar-actions', () => actions)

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
    { project: 'p1', idx: 1, name: 'Edit', owner: 'ali', status: 'accepted', startedAt: '2026-12-10T01:00:00Z', dueOn: '2026-12-15' },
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

describe('a card dragged to another day', () => {
  const board2 = boardFromRow({
    today: '2026-12-16', me: 'mei', team: [{ id: 'mei', full: 'Mei Ling', first: 'Mei' }], subs: [{ id: 'car', code: 'CAR', name: 'Carres' }],
    projects: [{ id: 'q1', trackId: 'TSK-CAR-2612-001', kind: 'quick', sub: 'car', title: 'Sofa video', status: 'active', cur: 0, owner: 'mei' }],
    stages: [
      { project: 'q1', idx: 0, name: 'Script', owner: 'mei', status: 'accepted', startedAt: '2026-12-10T01:00:00Z', dueOn: '2026-12-17' },
      { project: 'q1', idx: 1, name: 'Edit', owner: 'mei', status: 'planned', dueOn: '2026-12-22' },
    ],
  })
  const evs = calendarEvents(board2)
  const show = (may = { manage: false, edit: true }) => render(
    <MktCalendar events={evs} paths={taskPaths(board2, evs.map(projectOf))} subs={board2.subs} today={board2.today} me="mei" who={null} people={{ mei: 'Mei' }}
      days={stageDays(board2)} view="month" day="2026-12-16" window={readWindow('2026-12-16')} movable={movableOf(board2, may)} canAdd />,
  )
  const cell = (day: string) => document.querySelector<HTMLElement>(`[data-drop][data-day="${day}"]`)!
  const dayOf = (name: RegExp) => screen.getAllByRole('link', { name }).find(a => !a.closest('[data-leaving]'))?.closest<HTMLElement>('[data-day]')?.dataset.day
  const under = { now: null as Element | null }
  const drag = async (name: RegExp, to: string) => {
    under.now = cell(to)
    fireEvent.pointerDown(screen.getByRole('link', { name }), { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 60 })
    await act(() => new Promise(r => setTimeout(r, 40)))
    await act(async () => { fireEvent.pointerUp(window, { pointerId: 1, clientX: 60, clientY: 60 }) })
    // The click that ends a drag opens nothing for a moment.
    await act(() => new Promise(r => setTimeout(r, 40)))
  }
  beforeEach(() => {
    actions.moveMktStage.mockReset().mockResolvedValue({ ok: true, event: 7, later: 1 })
    actions.undoMktMove.mockReset().mockResolvedValue({ ok: true })
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    document.elementsFromPoint = () => (under.now ? [under.now] : [])
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saves the stage on its new day and offers Undo', async () => {
    show()
    await drag(/Stage 1 · Script/, '2026-12-18')
    expect(actions.moveMktStage).toHaveBeenCalledWith('q1', 0, '2026-12-18', '2026-12-17')
    fireEvent.click(screen.getByRole('button', { name: 'Undo the last move' }))
    await act(async () => {})
    expect(actions.undoMktMove).toHaveBeenCalledWith('q1', 7)
    expect(screen.queryByRole('button', { name: 'Undo the last move' })).toBeNull()
  })

  it('stands on the new day while the save is on its way, and goes back when it is refused', async () => {
    let answer: (v: unknown) => void = () => {}
    actions.moveMktStage.mockReturnValue(new Promise(r => { answer = r }))
    show()
    await drag(/Stage 2 · Edit/, '2026-12-24')
    expect(dayOf(/Stage 2 · Edit/)).toBe('2026-12-24')
    await act(async () => answer({ ok: false, reason: 'Edit was moved to 23 Dec meanwhile. Look at it again.' }))
    expect(dayOf(/Stage 2 · Edit/)).toBe('2026-12-22')
  })

  it('lands nowhere it may not: the past, before the stage in front — nor for somebody else’s task', async () => {
    const { unmount } = show()
    await drag(/Stage 1 · Script/, '2026-12-14')
    await drag(/Stage 2 · Edit/, '2026-12-16')
    unmount()
    show({ manage: false, edit: false })
    await drag(/Stage 1 · Script/, '2026-12-18')
    expect(actions.moveMktStage).not.toHaveBeenCalled()
  })

  it('offers a new task due on a working day still to come', () => {
    show()
    expect(screen.getByRole('link', { name: 'Add a task due 18 Dec' }).getAttribute('href')).toBe('/marketing/new?day=2026-12-18')
    expect(screen.queryByRole('link', { name: 'Add a task due 16 Dec' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Add a task due 19 Dec' })).toBeNull()
  })

  it('covers the later weeks, shows one when pressed, and covers it again', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Covered' }))
    expect(screen.queryByRole('link', { name: /Stage 2 · Edit/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show 21 Dec to 27 Dec, 1 date' }))
    expect(screen.getByRole('link', { name: /Stage 2 · Edit/ })).toBeTruthy()
    fireEvent.contextMenu(document.querySelector('[data-mon="2026-12-21"]')!)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cover this week' }))
    expect(screen.queryByRole('link', { name: /Stage 2 · Edit/ })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Shown' }))
    expect(screen.getByRole('link', { name: /Stage 2 · Edit/ })).toBeTruthy()
  })
})
