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

  // A row as wide as the window goes out of it over nothing else. Let go on its place, it leaves for nowhere too — at once.
  it('out of the window and let go there it is no press; let go on its place it is, though it left for nowhere then', () => {
    render(<Shelf />)
    const at = (name: string, timeStamp: number) => fireEvent(card(), Object.defineProperty(new Event(name, { bubbles: true }), 'timeStamp', { value: timeStamp }))
    const taken = (leaves: number, ends: number) => {
      heard.length = 0
      fireEvent.dragStart(card())
      at('dragleave', leaves)
      at('dragend', ends)
      return heard.length > 1
    }
    expect([taken(1000, 1004), taken(1000, 1900)]).toEqual([true, false])
    // Out and in again, and let go on its place.
    heard.length = 0
    fireEvent.dragStart(card())
    at('dragleave', 1000)
    fireEvent.dragOver(card())
    at('dragend', 2000)
    expect(heard).toHaveLength(2)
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
