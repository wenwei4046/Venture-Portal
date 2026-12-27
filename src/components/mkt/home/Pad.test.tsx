import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

// 2026-12-27 — the drawing for the frame of the buddies' Home (Marketing View v2, note 03 — picture 03i).

const pictures = vi.hoisted(() => ({ bitmap: vi.fn() }))
vi.mock('./pictures', () => pictures)
import Pad from './Pad'
import type { Sketch } from './sketch'

const onHang = vi.fn(), onAsIs = vi.fn(), onChange = vi.fn(), onLost = vi.fn()
const btn = (name: string) => screen.getByRole('button', { name })
const page = () => screen.getByLabelText('Your picture')
const stroke = (from: number, to: number) => {
  fireEvent.pointerDown(page(), { button: 0, clientX: from, clientY: 10 })
  fireEvent.pointerMove(page(), { clientX: to, clientY: 40 })
  fireEvent.pointerUp(page())
}
const draw = (sketch: Sketch, busy = false) => <Pad sketch={sketch} busy={busy} onHang={onHang} onAsIs={onAsIs} onChange={onChange} onLost={onLost} />
/** Opened, its picture there (or not). */
const open = async (sketch: Sketch) => {
  const r = render(draw(sketch))
  await act(async () => {})
  return r
}
beforeEach(() => {
  for (const f of [onHang, onAsIs, onChange, onLost]) f.mockReset()
  pictures.bitmap.mockReset().mockResolvedValue({ width: 700, height: 540 })
})
afterEach(cleanup)

it('drawn, undone stroke by stroke; a new page takes everything off; each is told, to be kept', async () => {
  const sketch: Sketch = { src: '/buddies/art-hills.webp', log: [] }
  await open(sketch)
  expect([btn('Undo'), btn('New page')].map(b => (b as HTMLButtonElement).disabled)).toEqual([true, false])
  stroke(10, 60)
  fireEvent.click(btn('Teal'))
  fireEvent.click(btn('Thick'))
  stroke(20, 90)
  expect(sketch.log.map(l => [l.w, l.p.length])).toEqual([[20, 2], [48, 2]])
  expect(onChange).toHaveBeenCalledTimes(2)
  expect([btn('Teal'), btn('Clay'), btn('Thick')].map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true'])
  fireEvent.click(btn('Undo'))
  expect(sketch.log).toHaveLength(1)
  fireEvent.click(btn('New page'))
  expect(sketch).toEqual({ src: null, log: [] })
  expect(onChange).toHaveBeenCalledTimes(4)
  // Nothing on it: nothing to undo, nothing to take off, nothing to hang.
  expect([btn('Undo'), btn('New page'), btn('Hang it up')].map(b => (b as HTMLButtonElement).disabled)).toEqual([true, true, true])
})

it('closed half-way it is there again; hung up it is the page itself, and nothing is drawn meanwhile', () => {
  const sketch: Sketch = { src: null, log: [] }
  const { unmount } = render(draw(sketch))
  stroke(10, 60)
  unmount()
  const { rerender } = render(draw(sketch))
  expect(btn('Undo')).toBeEnabled()
  fireEvent.click(btn('Hang it up'))
  expect(onHang).toHaveBeenCalledExactlyOnceWith(page())
  rerender(draw(sketch, true))
  expect(btn('Hanging it up')).toBeDisabled()
  stroke(10, 60)
  expect(sketch.log).toHaveLength(1)
})

describe('the picture that hangs there now', () => {
  // Hanging a page deletes the one that hung for good: a white one, hung before the picture was on it, was nobody's picture.
  it('is waited for: until then nothing is drawn and nothing can be hung', async () => {
    let arrive = (_: unknown) => {}
    pictures.bitmap.mockReturnValue(new Promise(r => { arrive = r }))
    const sketch: Sketch = { src: '/files/marketing/space/a/picture.webp', log: [] }
    render(draw(sketch))
    expect(screen.getByRole('status')).toHaveTextContent('Opening your picture…')
    expect(btn('Hang it up')).toBeDisabled()
    stroke(10, 60)
    expect(sketch.log).toEqual([])
    await act(async () => arrive({ width: 700, height: 540 }))
    expect(screen.queryByRole('status')).toBeNull()
    // Nothing drawn on it: it hangs already.
    fireEvent.click(btn('Hang it up'))
    expect([onHang.mock.calls.length, onAsIs.mock.calls.length]).toEqual([0, 1])
    stroke(10, 60)
    fireEvent.click(btn('Hang it up'))
    expect(onHang).toHaveBeenCalledTimes(1)
  })
  it('that cannot be opened is said, and never hung over: only a new page can be', async () => {
    pictures.bitmap.mockResolvedValue(null)
    const sketch: Sketch = { src: '/files/marketing/space/a/picture.webp', log: [{ c: 'rgb(1, 2, 3)', w: 20, p: [[1, 1], [9, 9]] }] }
    await open(sketch)
    expect(screen.getByRole('alert')).toHaveTextContent('Your picture could not be opened.')
    expect(onLost).toHaveBeenCalledTimes(1)
    expect(btn('Hang it up')).toBeDisabled()
    stroke(10, 60)
    expect(sketch.log).toHaveLength(1)
    fireEvent.click(btn('New page'))
    expect(screen.queryByRole('alert')).toBeNull()
    stroke(10, 60)
    fireEvent.click(btn('Hang it up'))
    expect([sketch.src, onHang.mock.calls.length]).toEqual([null, 1])
  })
  it('that arrives, or fails, after a new page was begun changes nothing on it', async () => {
    let arrive = (_: unknown) => {}
    pictures.bitmap.mockReturnValue(new Promise(r => { arrive = r }))
    const sketch: Sketch = { src: '/files/marketing/space/a/picture.webp', log: [] }
    render(draw(sketch))
    fireEvent.click(btn('New page'))
    stroke(10, 60)
    await act(async () => arrive(null))
    expect([screen.queryByRole('alert'), onLost.mock.calls.length, sketch.log.length]).toEqual([null, 0, 1])
    expect(btn('Hang it up')).toBeEnabled()
  })
})
