import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

// 2026-12-27 — the drawing for the frame of the buddies' Home (Marketing View v2, note 03 — picture 03i).

vi.mock('./pictures', () => ({ bitmap: vi.fn(async () => null) }))
import Pad, { type Sketch } from './Pad'

const onHang = vi.fn()
const btn = (name: string) => screen.getByRole('button', { name })
const page = () => screen.getByLabelText('Your picture')
const stroke = (from: number, to: number) => {
  fireEvent.pointerDown(page(), { button: 0, clientX: from, clientY: 10 })
  fireEvent.pointerMove(page(), { clientX: to, clientY: 40 })
  fireEvent.pointerUp(page())
}
beforeEach(() => onHang.mockReset())
afterEach(cleanup)

it('drawn, undone stroke by stroke; a new page takes everything off', () => {
  const sketch: Sketch = { src: '/buddies/art-hills.webp', log: [] }
  render(<Pad sketch={sketch} busy={false} onHang={onHang} />)
  expect([btn('Undo'), btn('New page')].map(b => (b as HTMLButtonElement).disabled)).toEqual([true, false])
  stroke(10, 60)
  fireEvent.click(btn('Teal'))
  fireEvent.click(btn('Thick'))
  stroke(20, 90)
  expect(sketch.log.map(l => [l.w, l.p.length])).toEqual([[20, 2], [48, 2]])
  expect([btn('Teal'), btn('Clay'), btn('Thick')].map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true'])
  fireEvent.click(btn('Undo'))
  expect(sketch.log).toHaveLength(1)
  fireEvent.click(btn('New page'))
  expect(sketch).toEqual({ src: null, log: [] })
  // Nothing on it: nothing to undo, nothing to take off.
  expect([btn('Undo'), btn('New page')].map(b => (b as HTMLButtonElement).disabled)).toEqual([true, true])
})

it('closed half-way it is there again; hung up it is the page itself, and nothing is drawn meanwhile', () => {
  const sketch: Sketch = { src: null, log: [] }
  const { unmount } = render(<Pad sketch={sketch} busy={false} onHang={onHang} />)
  stroke(10, 60)
  unmount()
  const { rerender } = render(<Pad sketch={sketch} busy={false} onHang={onHang} />)
  expect(btn('Undo')).toBeEnabled()
  fireEvent.click(btn('Hang it up'))
  expect(onHang).toHaveBeenCalledExactlyOnceWith(page())
  rerender(<Pad sketch={sketch} busy onHang={onHang} />)
  expect(btn('Hanging it up')).toBeDisabled()
  stroke(10, 60)
  expect(sketch.log).toHaveLength(1)
})
