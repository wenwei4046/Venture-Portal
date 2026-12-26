import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { minutesListFromRow } from '@/lib/marketing/minutes-list'
import { mktMates, workRows } from '@/lib/marketing/work-list'
import { SAMPLE_NOW, sampleBoard, sampleMinutes, sampleStaff } from '@/test/mkt-sample'

// 2026-12-26 — the Work List of Marketing View v2 (note 05), drawn with the handoff's sample: one list searched, sorted and
// looked through by its tabs; a press opens a row, a right click passes it on or deletes it, pointing at it shows its audit
// trail. What a row says is lib/marketing/work-list.test.ts.

const actions = vi.hoisted(() => ({ changeMktSubtask: vi.fn(), deleteMktProject: vi.fn(), removeMktSubtask: vi.fn(), restoreMktProject: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const taskActions = vi.hoisted(() => ({ reassignMktStage: vi.fn() }))
vi.mock('@/lib/marketing/task-actions', () => taskActions)
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { DropHost } from '../frame/Drop'
import { madeRows } from './made'
import WorkList from './WorkList'

const board = boardFromRow(sampleBoard())
const ROWS = workRows(board, minutesListFromRow(sampleMinutes()).rows, { me: sampleStaff('Rachel'), manage: true, own: true }, SAMPLE_NOW)
const draw = (view: 'list' | 'card' = 'list') => render(<DropHost><WorkList rows={ROWS} mates={mktMates(board)} view={view} /></DropHost>)
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-row]')]
const row = (name: string) => rows().find(r => within(r).queryByText(name)) as HTMLElement
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const BACKDROP = 'Mid Valley fair booth backdrop'
const WALL = 'Measure the 6 m booth wall'

beforeEach(() => {
  for (const f of [...Object.values(actions), ...Object.values(taskActions), ...Object.values(router)]) f.mockReset()
  for (const f of [...Object.values(actions), ...Object.values(taskActions)]) f.mockResolvedValue({ ok: true, page: null, batch: 'b1' })
  sessionStorage.clear()
})
afterEach(cleanup)

describe('one list of everything', () => {
  it('a head sorts it, once more the other way; the search and the tabs narrow it', async () => {
    draw()
    const dates = screen.getByRole('columnheader', { name: 'Date' })
    expect(dates.getAttribute('aria-sort')).toBe('ascending')
    const names = () => rows().map(r => r.querySelector('a')?.textContent ?? '')
    await press(screen.getByRole('button', { name: 'Name' }))
    const up = names()
    expect([...up].sort((a, b) => a.localeCompare(b))).toEqual(up)
    await press(screen.getByRole('button', { name: 'Name' }))
    expect(screen.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort')).toBe('descending')
    expect(names()).toEqual([...up].reverse())
    await press(screen.getAllByRole('button', { name: 'Minutes' })[0])
    expect(rows().length).toBe(ROWS.filter(r => r.kind === 'min').length)
    await press(screen.getAllByRole('button', { name: 'All' })[0])
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'booth wall' } })
    expect(names()).toEqual([WALL])
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'nothing like it' } })
    expect(screen.getByText('No results')).toBeInTheDocument()
  })

  it('a press anywhere on a row opens it, and coming back the list stands as it was left', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { unmount } = draw()
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'booth' } })
    await press(row(BACKDROP).children[4] as HTMLElement)
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-HC-2612-021')
    await press(row(BACKDROP).children[4] as HTMLElement, { ctrlKey: true })
    expect(open).toHaveBeenCalledExactlyOnceWith('/marketing/projects/TSK-HC-2612-021', '_blank')
    unmount()
    draw()
    expect((screen.getAllByRole('searchbox')[0] as HTMLInputElement).value).toBe('booth')
    open.mockRestore()
  })

  // 2026-12-27, found by the review: every card is a link, which went on before the list heard the press.
  it('the press that closes a list opens nothing, a card neither; the next one does', async () => {
    draw('card')
    const card = () => row(BACKDROP)
    const link = vi.fn()
    card().addEventListener('click', link)
    fireEvent.contextMenu(card())
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.pointerDown(card())
    expect(screen.queryByRole('menu')).toBeNull()
    const closing = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    await act(async () => { card().dispatchEvent(closing) })
    expect([closing.defaultPrevented, link.mock.calls.length, sessionStorage.length]).toEqual([true, 0, 0])
    // Opened with the keys straight after, it opens.
    fireEvent.contextMenu(card())
    fireEvent.pointerDown(card())
    fireEvent.keyDown(card(), { key: 'Enter' })
    await act(async () => { card().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })
    expect([link.mock.calls.length, sessionStorage.length]).toEqual([1, 1])
  })

  // 2026-12-27 — New Task (note 08): the new one stands on top with its ID, until one looks elsewhere.
  it('a task just made stands on top, a recurring one’s first run before it — until the list is searched or sorted', async () => {
    const whole = ROWS.filter(r => r.kind !== 'min' && !r.part)
    const [last, first] = [whole.at(-1)!, whole.at(-2)!].map(r => r.task)
    const top = () => rows().slice(0, 2).map(r => r.dataset.fresh)
    const codes = () => rows().map(r => r.children[1].textContent)
    madeRows([last, first], false)
    draw()
    expect([top(), codes().slice(0, 2), rows().filter(r => r.dataset.fresh).length]).toEqual([['true', 'true'], [whole.at(-1)!.code, whole.at(-2)!.code], 2])
    await press(screen.getByRole('button', { name: 'Name' }))
    expect(rows().some(r => r.dataset.fresh)).toBe(false)
    // Made over this very list: it hears of it, wherever it stood.
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'nothing like it' } })
    await act(async () => { madeRows([last], true) })
    expect([top()[0], (screen.getAllByRole('searchbox')[0] as HTMLInputElement).value]).toEqual(['true', ''])
    // The next visit is an ordinary one.
    cleanup()
    draw()
    expect(rows().some(r => r.dataset.fresh)).toBe(false)
  })

  it('cards instead of a list, kept for the next visit', async () => {
    draw()
    await press(screen.getByRole('button', { name: 'Card' }))
    expect(screen.queryByRole('table')).toBeNull()
    expect(rows().length).toBe(ROWS.length)
    expect(document.cookie).toContain('vp-mkt-work=card')
    await press(screen.getByRole('button', { name: 'List' }))
    expect(document.cookie).not.toContain('vp-mkt-work=card')
  })
})

describe('a right click', () => {
  it('passes a task on, a sub-task too; the one who has it already changes nothing', async () => {
    draw()
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Rachel')
    await press(screen.getByRole('option', { name: /Hafiz/ }))
    expect(taskActions.reassignMktStage).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 0, sampleStaff('Hafiz'))
    expect(screen.getByRole('status')).toHaveTextContent(`${BACKDROP} → Hafiz`)
    fireEvent.contextMenu(row('Pick 5 photos from the last fair'))
    await press(screen.getByRole('menuitem', { name: 'Pass to' }))
    // Never to whoever gave it.
    expect(screen.getByRole('option', { name: /Rachel/ })).toBeDisabled()
    await press(screen.getByRole('option', { name: /Mei/ }))
    expect(actions.changeMktSubtask).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2', { staff: sampleStaff('Mei') })
  })

  it('deletes it — asked once more, its sub-tasks with it — and Undo gives it back', async () => {
    draw()
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(actions.deleteMktProject).not.toHaveBeenCalled()
    await press(screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }))
    expect(actions.deleteMktProject).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021')
    expect([row(BACKDROP), row(WALL)]).toEqual([undefined, undefined])
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(actions.restoreMktProject).toHaveBeenCalledExactlyOnceWith('b1')
    expect(row(BACKDROP)).toBeTruthy()
  })

  it('says how much goes with it, though the search shows it alone', async () => {
    draw()
    const more = async () => {
      fireEvent.contextMenu(row(BACKDROP))
      await press(screen.getByRole('menuitem', { name: 'Delete' }))
      const said = screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }).textContent
      fireEvent.keyDown(window, { key: 'Escape' })
      return said
    }
    const whole = await more()
    expect(whole).toMatch(/and \d+ more$/)
    fireEvent.change(screen.getAllByRole('searchbox')[0], { target: { value: 'Rachel' } })
    expect(row(WALL)).toBeUndefined()
    expect(await more()).toBe(whole)
  })

  it('refused, it stays and the reason is said; a sub-task is taken back for good', async () => {
    draw()
    actions.deleteMktProject.mockResolvedValue({ ok: false, reason: 'Whoever opened it deletes it.' })
    fireEvent.contextMenu(row(BACKDROP))
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: new RegExp(`Delete ${BACKDROP}`) }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Whoever opened it deletes it.'))
    expect(row(BACKDROP)).toBeTruthy()
    fireEvent.contextMenu(row('Pick 5 photos from the last fair'))
    await press(screen.getByRole('menuitem', { name: 'Take back' }))
    await press(screen.getByRole('menuitem', { name: 'Take back Pick 5 photos from the last fair' }))
    expect(actions.removeMktSubtask).toHaveBeenCalledExactlyOnceWith('TSK-HC-2612-021', 'TSK-HC-2612-021-S2')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('one deleted on its own page is said here, with the way back', async () => {
    sessionStorage.setItem('mkt-gone', JSON.stringify({ batch: 'b9', name: 'CNY reels' }))
    draw()
    expect(screen.getByRole('status')).toHaveTextContent('Deleted “CNY reels”')
    await press(screen.getByRole('button', { name: 'Undo' }))
    expect(actions.restoreMktProject).toHaveBeenCalledExactlyOnceWith('b9')
  })
})

describe('pointing at a row', () => {
  it('its audit trail shows after a moment, goes to the next row at once, and leaves with the pointer', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
    draw()
    const over = (name: string) => fireEvent.pointerOver(row(name).children[4], { pointerType: 'mouse', clientX: 700, clientY: 300 })
    over(BACKDROP)
    expect(screen.queryByRole('tooltip')).toBeNull()
    const look = await screen.findByRole('tooltip')
    expect(within(look).getAllByRole('listitem').map(x => x.children[1].textContent)).toEqual(['Created', 'Brief', 'Design', 'Print & install'])
    expect(look.querySelector('[aria-current="step"]')).toHaveTextContent('Rachel')
    over('Before / after reno video')
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveAccessibleName('Before / after reno video, Audit Trail'))
    // Sent back: what has to change stands under its stage.
    expect(screen.getByRole('tooltip').querySelector('q')).toBeTruthy()
    fireEvent.pointerLeave(row(BACKDROP).parentElement as HTMLElement, { pointerType: 'mouse' })
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    width.mockRestore()
  })
})
