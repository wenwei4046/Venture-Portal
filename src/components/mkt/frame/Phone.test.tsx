import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import Bar, { FrameProvider, WORK_LIST, type AppFrame, type Frame } from './Bar'
import DayPick from './DayPick'
import { DropHost, useDrop, useMenu, type DropList } from './Drop'
import { Pop } from './Layer'
import RangePick from './RangePick'

// 2026-12-27 — Marketing View v2, note 18: what the frame is on a phone. Lists and panels are sheets from below, a finger held is
// the right click, and a bar too narrow for the days beside its title never cuts the title in half.

const eye = Object.assign(new EventTarget(), { width: 390, height: 844, offsetTop: 0, scale: 1 })
beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /max-width: (700|640)px/.test(q), addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('innerHeight', 844)
  vi.stubGlobal('visualViewport', Object.assign(eye, { height: 844, offsetTop: 0, scale: 1 }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

const pick = vi.fn()
const LIST: DropList = { label: 'Whose space', now: 'b', pick, items: [{ v: 'a', name: 'Aina' }, { v: 'b', name: 'Ben' }] }
function Opener({ list }: { list: DropList }) {
  const { choose } = useDrop()
  return <button type="button" onClick={e => choose(e, list)}>Open</button>
}
const open = (list = LIST) => {
  render(<DropHost><Opener list={list} /></DropHost>)
  fireEvent.click(screen.getByRole('button', { name: 'Open' }))
}

describe('a list on a phone', () => {
  it('is a sheet, headed by what it is; the finger waits for the keys', () => {
    open({ ...LIST, find: true })
    const box = screen.getByRole('listbox', { name: 'Whose space' }).closest<HTMLElement>('[data-drop]')!
    expect(box).toHaveTextContent('Whose space')
    // Nothing is placed: it lies at the foot of the screen.
    expect([box.style.left, box.style.top]).toEqual(['', ''])
    expect(document.activeElement).toBe(box)
    expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Search' }))
  })

  it('stands on the phone’s keys while they are up; zoomed in by hand it stays where it is', () => {
    open({ ...LIST, find: true })
    const box = document.querySelector<HTMLElement>('[data-drop]')!
    const now = (over: Partial<typeof eye>) => { Object.assign(eye, over); act(() => { eye.dispatchEvent(new Event('resize')) }); return box.style.getPropertyValue('--keys') }
    expect(now({})).toBe('0px')
    expect(now({ height: 508 })).toBe('336px')
    expect(now({ height: 422, scale: 2 })).toBe('0px')
  })

  it('a press beside it closes it — not the finger that was held to open it', () => {
    open()
    const beside = document.querySelector<HTMLElement>('[data-drop]')!.previousElementSibling!
    fireEvent.click(beside)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.pointerDown(beside)
    fireEvent.click(beside)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('a finger held opens the list of what it is on, and let go presses nothing', () => {
    vi.useFakeTimers()
    const went = vi.fn()
    const Row = () => {
      const menu = useMenu(el => ({ el, list: LIST }))
      return <div {...menu}><button type="button" onClick={went}>A task</button></div>
    }
    render(<DropHost><Row /></DropHost>)
    const task = screen.getByRole('button', { name: 'A task' })
    fireEvent.pointerDown(task, { pointerType: 'touch', clientX: 40, clientY: 300 })
    act(() => { vi.advanceTimersByTime(600) })
    expect(screen.getByRole('listbox', { name: 'Whose space' })).toBeInTheDocument()
    fireEvent.pointerUp(task, { pointerType: 'touch' })
    fireEvent.click(task)
    expect(went).not.toHaveBeenCalled()
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('a small window of its own needs no heading: a month says which it is', () => {
    open({ label: 'Due', body: () => <DayPick day="2026-12-28" today="2026-12-24" pick={() => {}} /> })
    const box = screen.getByRole('dialog', { name: 'Due' })
    expect(box).toHaveTextContent(/December 2026/)
    expect(box).not.toHaveTextContent('Due')
  })

  it('a panel of the frame is one too, over the page dimmed', () => {
    const shut = vi.fn()
    render(<Pop label="Notifications" className="bell" onClose={shut}><p>Nothing new</p></Pop>)
    const box = screen.getByRole('dialog', { name: 'Notifications' })
    expect(box.className).toMatch(/asSheet/)
    fireEvent.click(box.previousElementSibling!)
    expect(shut).toHaveBeenCalledOnce()
  })
})

describe('a page’s bar in the app', () => {
  const leave = vi.fn<AppFrame['leave']>(e => e.preventDefault())
  const frame = (app: Partial<AppFrame>): Frame => ({ menu: null, make: [], bell: null, came: WORK_LIST, app: { up: null, leave, clock: null, ...app } })
  const draw = (app: Partial<AppFrame>, bar: Partial<Parameters<typeof Bar>[0]> = {}) => render(<DropHost><FrameProvider value={frame(app)}><Bar title="Tracking Dashboard" short="Tracking" {...bar} /></FrameProvider></DropHost>)

  it('a page opened over the tabs has a ‹, to the page it was opened from or to More; a tab has none', () => {
    draw({ up: { href: '/marketing/more', label: 'More' } })
    fireEvent.click(screen.getByRole('link', { name: 'Back to More' }))
    expect(leave).toHaveBeenCalledWith(expect.anything(), { href: '/marketing/more', label: 'More' })
    cleanup()
    const back = { href: '/marketing/projects', label: 'Work List' }
    draw({ up: { href: '/marketing/more', label: 'More' } }, { back })
    fireEvent.click(screen.getByRole('link', { name: 'Back to Work List' }))
    expect(leave).toHaveBeenLastCalledWith(expect.anything(), back)
    cleanup()
    draw({})
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('today’s punch stands before the bell, in the words of the day', () => {
    const press = vi.fn()
    draw({ clock: { says: 'In 09:41', late: false, press } })
    fireEvent.click(screen.getByRole('button', { name: 'In 09:41' }))
    expect(press).toHaveBeenCalledOnce()
  })

  // Seen by the others while they built: *Tracki…* at 390 px beside *13 – 27 Dec*.
  it('too narrow for the days beside the whole title, their sign goes first, then the title', () => {
    const days = (words: { from: string; to: string }) => <RangePick days={words} today="2026-12-27" first="2026-01-01" onPick={() => {}} />
    /** How wide the title has to be, and how much is left of it with the days' sign and without. */
    const fits = (need: number, room: [number, number]) => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(need)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return room[this.closest('header')?.dataset.tight ? 1 : 0] })
    }
    const tight = () => screen.getByRole('banner').dataset.tight
    fits(80, [80, 104])
    draw({}, { tools: days({ from: '2026-12-01', to: '2026-12-24' }) })
    expect(tight()).toBeUndefined()
    cleanup()
    fits(80, [62, 86])
    draw({}, { tools: days({ from: '2026-12-13', to: '2026-12-27' }) })
    expect(tight()).toBe('1')
    cleanup()
    fits(80, [30, 54])
    draw({}, { tools: days({ from: '2026-11-28', to: '2026-12-27' }) })
    expect(tight()).toBe('2')
    cleanup()
    // A name too long for its bar is shortened, never taken away.
    draw({}, { title: 'Packaging and labels for the fair' })
    expect(tight()).toBeUndefined()
    vi.restoreAllMocks()
  })
})
