import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot, type Root } from 'react-dom/client'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DropHost, useDrop } from './Drop'
import FormWindow from './FormWindow'
import { MvWindow } from './Layer'
import See from './See'

// 2026-12-27: the Work List opens minutes at /marketing/projects/<id>?minutes=1 — that page comes from the server with its
// window open. Drawing it there asked the document who had the focus, and the browser found a window the server had not sent:
// either way the whole page was drawn again.
// …and note 10's New Campaign: a window made from a line of a list, over the page alone.
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.body.innerHTML = '' })
const app = <main><MvWindow label="Minutes" onClose={() => {}}>Kickoff</MvWindow></main>

describe('a window over the page', () => {
  it('open as its page comes from the server: drawn once the browser has it, the focus in it, nothing drawn twice', () => {
    vi.stubGlobal('document', undefined)
    const html = renderToString(app)
    vi.unstubAllGlobals()
    expect(html).toBe('<main></main>')
    const box = document.body.appendChild(document.createElement('div'))
    box.innerHTML = html
    const bad = vi.fn()
    let root: Root | undefined
    act(() => { root = hydrateRoot(box, app, { onRecoverableError: bad }) })
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Minutes' }))
    expect(bad).not.toHaveBeenCalled()
    act(() => root?.unmount())
  })

  it('takes the focus as it opens and gives it back to what opened it', () => {
    const draw = (open: boolean) => <><button type="button">Open</button>{open ? <MvWindow label="Minutes" onClose={() => {}}><input aria-label="Agenda" /></MvWindow> : null}</>
    const { rerender } = render(draw(false))
    screen.getByRole('button', { name: 'Open' }).focus()
    rerender(draw(true))
    const box = screen.getByRole('dialog', { name: 'Minutes' })
    expect(document.activeElement).toBe(box)
    // The keys stay inside it.
    screen.getByRole('textbox', { name: 'Agenda' }).focus()
    fireEvent.keyDown(box, { key: 'Tab' })
    expect(box.contains(document.activeElement)).toBe(true)
    rerender(draw(false))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open' }))
  })
})

describe('a window something new is made in', () => {
  function Shell({ onClose }: { onClose: () => void }) {
    const { choose } = useDrop()
    const [open, setOpen] = useState(false)
    const close = () => { setOpen(false); onClose() }
    return (
      <>
        <button type="button" onClick={e => choose(e, { label: 'New', items: [{ name: 'New Campaign', do: () => setOpen(true) }] })}>+</button>
        <main data-mv-stage="" />
        {open ? <FormWindow label="New Campaign" onClose={close}><input data-first="" aria-label="Name" /><button type="button">Create</button></FormWindow> : null}
      </>
    )
  }
  const draw = () => {
    const closed = vi.fn()
    render(<DropHost><Shell onClose={closed} /></DropHost>)
    fireEvent.click(screen.getByRole('button', { name: '+' }), { detail: 1 })
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Campaign' }), { detail: 1 })
    return { closed, box: screen.getByRole('dialog', { name: 'New Campaign' }) }
  }

  it('starts at what is written first; Esc gives the focus back to what opened the list it was picked from', () => {
    const { closed } = draw()
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect([closed.mock.calls.length, document.activeElement]).toEqual([1, screen.getByRole('button', { name: '+' })])
  })

  it('a press beside it closes it — one that began in it, on its words, does not', () => {
    const { closed, box } = draw()
    const room = box.parentElement as HTMLElement
    fireEvent.pointerDown(box)
    fireEvent.click(room)
    expect(closed).not.toHaveBeenCalled()
    fireEvent.pointerDown(room)
    fireEvent.click(room)
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it('Tab goes round inside it', () => {
    const { box } = draw()
    const last = screen.getByRole('button', { name: 'Create' })
    last.getClientRects = () => [{}] as unknown as DOMRectList
    const first = screen.getByRole('textbox', { name: 'Name' })
    first.getClientRects = last.getClientRects
    last.focus()
    fireEvent.keyDown(box, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
  })

  // 2026-12-27, the review: Shift Tab in a photo opened large went to the last button of the window under it.
  it('what is opened over it keeps its own keys', () => {
    const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
    render(<DropHost><FormWindow label="New Campaign" onClose={() => {}}><button type="button">Create</button><See list={[{ key: 'a', name: 'a.jpg', src: '/a.jpg' }]} at={0} onAt={() => {}} onClose={() => {}} /></FormWindow></DropHost>)
    const large = screen.getByRole('dialog', { name: 'a.jpg' })
    const close = screen.getByRole('button', { name: 'Close' })
    for (const shiftKey of [true, false]) {
      close.focus()
      fireEvent.keyDown(close, { key: 'Tab', shiftKey })
      expect(large.contains(document.activeElement)).toBe(true)
    }
    rects.mockRestore()
  })
})
