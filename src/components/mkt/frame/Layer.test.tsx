import { renderToString } from 'react-dom/server'
import { hydrateRoot, type Root } from 'react-dom/client'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MvWindow } from './Layer'

// 2026-12-27: the Work List opens minutes at /marketing/projects/<id>?minutes=1 — that page comes from the server with its
// window open. Drawing it there asked the document who had the focus, and the browser found a window the server had not sent:
// either way the whole page was drawn again.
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
