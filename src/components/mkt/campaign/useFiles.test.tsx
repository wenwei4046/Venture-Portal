import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { useFiles } from './useFiles'

// 2026-12-27 — found walking the Claim page: with a window open over a page that takes files as well, a file let go in the
// window went nowhere. The page heard it first and called it handled; the window, whose it was, took it for somebody else's.

const [page, win] = [vi.fn(), vi.fn()]
function Ear({ name, take }: { name: string; take: ((files: File[]) => void) | null }) {
  return <p>{name}: {useFiles(take) ? 'over' : 'not'}</p>
}
const draw = (open: boolean) => <><Ear name="page" take={page} />{open ? <Ear name="window" take={win} /> : null}<i data-task="">a task</i></>
const file = new File(['x'], 'receipt.pdf')
const send = (type: 'dragover' | 'drop', el: Element = document.body) => {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(e, { dataTransfer: { types: ['Files'], files: [file] } })
  act(() => { el.dispatchEvent(e) })
  return e.defaultPrevented
}
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('a file let go', () => {
  it('is the page’s; with a window over it, the window’s alone; the page’s again once that is closed', () => {
    const { rerender } = render(draw(false))
    send('dragover')
    expect(screen.getByText('page: over')).toBeInTheDocument()
    send('drop')
    expect([page.mock.calls, win.mock.calls]).toEqual([[[[file]]], []])
    rerender(draw(true))
    send('dragover')
    expect([!!screen.getByText('page: not'), !!screen.getByText('window: over')]).toEqual([true, true])
    send('drop')
    expect([page.mock.calls.length, win.mock.calls]).toEqual([1, [[[file]]]])
    rerender(draw(false))
    send('drop')
    expect(page).toHaveBeenCalledTimes(2)
  })
  it('never opens in the tab, also where nobody takes it: inside a task opened in place', () => {
    render(draw(true))
    expect([send('dragover', screen.getByText('a task')), send('drop', screen.getByText('a task'))]).toEqual([true, true])
    expect([page.mock.calls.length, win.mock.calls.length]).toEqual([0, 0])
  })
})
