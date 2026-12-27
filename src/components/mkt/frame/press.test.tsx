import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { pressIfStill } from './press'

// 27 Dec 2026 — a product's card did not open ("我发现它跳不进去"): it can be dragged, and a press that moves four pixels is a drag
// to the browser, which then sends no click. Let go before it left its own place, it was a press.

const heard: string[] = []
function Shelf({ gone }: { gone?: boolean }) {
  return (
    <>
      {gone ? null : (
        <article draggable onDragStart={pressIfStill} onDragEnd={() => heard.push('let go')} onClick={e => heard.push(`opened by ${(e.target as Element).tagName}, ${e.detail}${e.ctrlKey ? ', ctrl' : ''}`)}>
          <b>2392</b><i>Sofa</i>
        </article>
      )}
      <button type="button">Beyond</button>
    </>
  )
}
const card = () => screen.getByRole('article')
const under = vi.fn<(x: number, y: number) => Element | null>()
beforeEach(() => { heard.length = 0; under.mockReset().mockReturnValue(null); document.elementFromPoint = under })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('a card that can be dragged', () => {
  it('let go where it was taken is pressed: the click comes after the page let go of it, on what was pressed', () => {
    render(<Shelf />)
    under.mockReturnValue(screen.getByText('Sofa'))
    fireEvent.dragStart(card(), { ctrlKey: true })
    fireEvent.dragOver(screen.getByText('2392'))
    expect(heard).toEqual([])
    fireEvent.dragEnd(card())
    expect(heard).toEqual(['let go', expect.stringMatching(/^opened by I, 1/)])
    // Once: another's end is none of its own.
    fireEvent.dragEnd(card())
    expect(heard.filter(x => x.startsWith('opened'))).toHaveLength(1)
  })

  it('what lies there by then is another’s: the card itself is pressed', () => {
    render(<Shelf />)
    under.mockReturnValue(screen.getByRole('button'))
    fireEvent.dragStart(card())
    fireEvent.dragEnd(card())
    expect(heard).toEqual(['let go', 'opened by ARTICLE, 1'])
  })

  it('taken off its place it is no press, brought back to it neither', () => {
    render(<Shelf />)
    fireEvent.dragStart(card())
    fireEvent.dragOver(screen.getByRole('button'))
    fireEvent.dragOver(card())
    fireEvent.dragEnd(card())
    expect(heard).toEqual(['let go'])
  })

  it('a row as wide as the window, let go outside it: no press', () => {
    render(<Shelf />)
    for (const at of [{ clientX: -4, clientY: 20 }, { clientX: window.innerWidth + 90, clientY: 20 }, { clientX: 60, clientY: window.innerHeight + 5 }]) {
      fireEvent.dragStart(card())
      const end = new Event('dragend', { bubbles: true })
      fireEvent(card(), Object.assign(end, at))
    }
    expect(heard).toEqual(['let go', 'let go', 'let go'])
  })

  it('on a phone a finger that was held is no press: it has its list', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(q => ({ matches: q === '(hover: none)' }) as MediaQueryList)
    render(<Shelf />)
    fireEvent.dragStart(card())
    fireEvent.dragEnd(card())
    expect(heard).toEqual(['let go'])
  })

  it('gone from the page while it was held, it opens nothing at the next one’s end', () => {
    const { rerender } = render(<Shelf />)
    fireEvent.dragStart(card())
    rerender(<Shelf gone />)
    rerender(<Shelf />)
    fireEvent.pointerDown(card())
    fireEvent.dragEnd(card())
    expect(heard).toEqual(['let go'])
  })
})
