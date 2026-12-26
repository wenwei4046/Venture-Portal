import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Days } from '@/lib/marketing/range'
import { DropHost } from './Drop'
import RangePick from './RangePick'

// 2026-12-27 — Marketing View v2, note 13: any days, from one list — a common run, a day and then the last one, or a month
// whole by its name. "Today" is Friday 25 December 2026; the figures begin on 1 June.

const TODAY = '2026-12-25'
const pick = vi.fn()
const DEC: Days = { from: '2026-12-01', to: TODAY }

function draw(days = DEC, first = '2026-06-01') {
  render(<DropHost><RangePick days={days} today={TODAY} first={first} onPick={pick} /></DropHost>)
  const opener = screen.getByRole('button', { name: /Dec|Nov|Jun/ })
  fireEvent.click(opener)
  return { opener, box: screen.getByRole('dialog', { name: 'Dates' }) }
}
const day = (name: string) => screen.getByRole('option', { name })

beforeEach(() => pick.mockReset())
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('any days', () => {
  it('says the days it stands on, their run lit, the last month at the right', () => {
    const { opener, box } = draw()
    expect(opener).toHaveTextContent('1 – 25 Dec')
    expect(within(box).getByRole('button', { name: 'This month' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(box).getAllByRole('listbox').map(x => x.getAttribute('aria-label'))).toEqual(['November 2026', 'December 2026'])
    expect(within(box).getByRole('status')).toHaveTextContent('1 – 25 Dec25 days')
    // The focus stands on the last of them; what is still to come cannot be chosen.
    expect(document.activeElement).toBe(day('Friday, 25 December'))
    expect(day('Saturday, 26 December')).toBeDisabled()
    expect(within(box).getByRole('button', { name: 'Month after' })).toBeDisabled()
  })

  it('a run is one press', () => {
    const { box } = draw()
    fireEvent.click(within(box).getByRole('button', { name: 'Last 7 days' }))
    expect(pick).toHaveBeenCalledExactlyOnceWith({ from: '2026-12-19', to: TODAY })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a day, then the last one — in whatever order they are pressed', () => {
    const { box } = draw()
    fireEvent.click(day('Tuesday, 8 December'))
    expect(pick).not.toHaveBeenCalled()
    expect(within(box).getByRole('status')).toHaveTextContent('8 Dec –Choose the last day')
    // What it would be follows the pointer.
    fireEvent.pointerEnter(day('Thursday, 10 December'))
    expect(within(box).getByRole('status')).toHaveTextContent('8 – 10 Dec3 days')
    fireEvent.click(day('Friday, 20 November'))
    expect(pick).toHaveBeenCalledExactlyOnceWith({ from: '2026-11-20', to: '2026-12-08' })
  })

  it('one day is chosen by pressing it twice', () => {
    draw()
    fireEvent.click(day('Tuesday, 8 December'))
    fireEvent.click(day('Tuesday, 8 December'))
    expect(pick).toHaveBeenCalledWith({ from: '2026-12-08', to: '2026-12-08' })
  })

  it('a month whole by its name, as far as there is anything of it', () => {
    const { box } = draw()
    fireEvent.click(within(box).getByRole('button', { name: 'November 2026' }))
    expect(pick).toHaveBeenLastCalledWith({ from: '2026-11-01', to: '2026-11-30' })
    cleanup()
    const again = draw(DEC, '2026-11-12')
    fireEvent.click(within(again.box).getByRole('button', { name: 'November 2026' }))
    expect(pick).toHaveBeenLastCalledWith({ from: '2026-11-12', to: '2026-11-30' })
    cleanup()
    fireEvent.click(within(draw().box).getByRole('button', { name: 'December 2026' }))
    expect(pick).toHaveBeenLastCalledWith(DEC)
  })

  it('turns back to the first month there is anything of, and no further', () => {
    const { box } = draw(DEC, '2026-10-20')
    const back = within(box).getByRole('button', { name: 'Month before' })
    fireEvent.click(back)
    expect(within(box).getAllByRole('listbox')[0]).toHaveAccessibleName('October 2026')
    expect(back).toBeDisabled()
    expect(day('Monday, 19 October')).toBeDisabled()
    expect(day('Tuesday, 20 October')).toBeEnabled()
  })

  it('the arrows walk the days and turn the month with them; Enter twice chooses; the focus comes back', () => {
    const { opener, box } = draw()
    const key = (k: string) => fireEvent.keyDown(document.activeElement!, { key: k })
    for (let i = 0; i < 4; i++) key('ArrowUp')
    expect(document.activeElement).toBe(day('Friday, 27 November'))
    // Up out of sight: the months turn with it.
    for (let i = 0; i < 4; i++) key('ArrowUp')
    expect(document.activeElement).toBe(day('Friday, 30 October'))
    expect(within(box).getAllByRole('listbox')[0]).toHaveAccessibleName('October 2026')
    fireEvent.click(document.activeElement!, { detail: 0 })
    key('ArrowRight')
    fireEvent.click(document.activeElement!, { detail: 0 })
    expect(pick).toHaveBeenCalledWith({ from: '2026-10-30', to: '2026-10-31' })
    expect(document.activeElement).toBe(opener)
  })

  it('the arrows walk the runs, once the focus is among them', () => {
    const { box } = draw()
    const runs = within(box).getAllByRole('button').filter(b => b.hasAttribute('data-run'))
    runs[0].focus()
    fireEvent.keyDown(runs[0], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(runs[1])
    fireEvent.keyDown(runs[1], { key: 'ArrowUp' })
    fireEvent.keyDown(runs[0], { key: 'ArrowUp' })
    expect(document.activeElement).toBe(runs[0])
  })

  it('stops at the first day there is and at today', () => {
    draw(DEC, '2026-12-20')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(day('Friday, 25 December'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(day('Sunday, 20 December'))
  })

  it('Esc leaves the days as they were', () => {
    const { opener } = draw()
    fireEvent.click(day('Tuesday, 8 December'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(pick).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(opener)
  })

  it('a narrow window has one month at a time', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('640px'), addEventListener: () => {}, removeEventListener: () => {} }))
    const { box } = draw()
    expect(within(box).getAllByRole('listbox')).toHaveLength(1)
    fireEvent.click(within(box).getByRole('button', { name: 'Month before' }))
    expect(within(box).getByRole('listbox')).toHaveAccessibleName('November 2026')
  })
})
