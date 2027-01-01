import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Step } from '@/lib/marketing/photo-edit'

// 2027-01-02 — a driver's photo changed by hand before its Use (Loo: "他们可以按 edit 那个照片"): drawn over, cut down, turned, each step taken back. How a place is covered is
// photo-edit.test.ts; what is kept of it, Deliveries.test.tsx. The photo here is a sheet of 400 × 300, shown at half its size.

const mocks = vi.hoisted(() => ({ open: vi.fn(), step: vi.fn(), save: vi.fn() }))
vi.mock('./picture', async original => {
  const real = await original<typeof import('./picture')>()
  return { ...real, pictureOf: mocks.open, opened: async (src: string) => mocks.open(await fetch(src, { cache: 'no-store' })), download: mocks.save, withStep: (c: HTMLCanvasElement, s: Step) => { mocks.step(s); return real.withStep(c, s) } }
})

import EditPhoto, { type Draft } from './EditPhoto'

const sheet = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h })
const done = vi.fn<(pic: HTMLCanvasElement | null) => Promise<string | null>>()
const closed = vi.fn<(left: Draft | null) => void>()
const draw = async (more: Partial<Parameters<typeof EditPhoto>[0]> = {}) => {
  render(<EditPhoto now="/files/marketing/now.jpg" name="KABBIN, photo 2" onDone={done} onClose={closed} {...more} />)
  await act(async () => { await Promise.resolve() })
}
const button = (name: string) => screen.getByRole('button', { name })
const press = async (name: string) => { await act(async () => { fireEvent.click(button(name)) }) }
const photo = () => screen.getByRole('img', { name: 'KABBIN, photo 2' }) as HTMLCanvasElement
const says = () => screen.getByRole('status').textContent
/** Drawn with the pointer, in what one sees: the photo stands 100 from the left, 50 from the top, 200 × 150. */
const drag = async (from: [number, number], to: [number, number], end = 'pointerUp') => {
  const on = photo().parentElement!
  const at = ([clientX, clientY]: [number, number]) => ({ clientX, clientY, pointerId: 7, button: 0 })
  await act(async () => { fireEvent.pointerDown(on, at(from)); fireEvent.pointerMove(on, at(to)); fireEvent[end as 'pointerUp'](on, at(to)) })
}
const steps = () => mocks.step.mock.calls.map(c => c[0] as Step)

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url)))
  mocks.open.mockImplementation(async () => sheet(400, 300))
  done.mockResolvedValue(null)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, top: 50, width: 200, height: 150, right: 300, bottom: 200, x: 100, y: 50 } as DOMRect)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('EditPhoto', () => {
  it('what is drawn over is covered, in the photo’s own pixels; Undo takes the last step back', async () => {
    await draw()
    expect([vi.mocked(fetch).mock.calls, says()]).toEqual([[['/files/marketing/now.jpg', { cache: 'no-store' }]], 'Draw over what to cover'])
    expect(button('Undo')).toBeDisabled()
    await drag([110, 180], [290, 195])
    await drag([120, 60], [140, 80])
    expect(steps()).toEqual([{ do: 'cover', at: { left: 20, top: 260, right: 380, bottom: 290 } }, { do: 'cover', at: { left: 40, top: 20, right: 80, bottom: 60 } }])
    mocks.step.mockClear()
    await press('Undo')
    // Gone back to the photo nothing was done to, and the first step again.
    expect(steps()).toEqual([{ do: 'cover', at: { left: 20, top: 260, right: 380, bottom: 290 } }])
    await act(async () => { fireEvent.keyDown(screen.getByRole('dialog'), { key: 'z', ctrlKey: true }) })
    expect(button('Undo')).toBeDisabled()
  })
  it('a press that does not move is nothing, nor one the browser took away', async () => {
    await draw()
    await drag([150, 100], [151, 100])
    await drag([110, 60], [200, 150], 'pointerCancel')
    expect(steps()).toEqual([])
  })
  it('cut down to what is drawn, and turned: what is handed over is what one sees', async () => {
    await draw()
    await press('Crop')
    expect([says(), button('Crop').getAttribute('aria-pressed')]).toEqual(['Draw over what to keep', 'true'])
    await drag([100, 50], [300, 170])
    await press('Turn')
    expect(steps()).toEqual([{ do: 'crop', at: { left: 0, top: 0, right: 400, bottom: 240 } }, { do: 'turn' }])
    await press('Done')
    const pic = done.mock.calls[0][0]!
    expect([pic.width, pic.height]).toEqual([240, 400])
  })
  it('it could not be kept: why is said, and what was done stands there still', async () => {
    done.mockResolvedValue('Somebody worked on that photo meanwhile. Look at it again.')
    await draw()
    await press('Turn')
    await press('Done')
    expect([says(), button('Undo').hasAttribute('disabled'), closed.mock.calls.length]).toEqual(['Somebody worked on that photo meanwhile. Look at it again.', false, 0])
  })
  it('nothing was done to it: Done only closes', async () => {
    await draw()
    await press('Done')
    expect([done.mock.calls.length, closed.mock.calls]).toEqual([0, [[null]]])
  })
  it('changed before: the driver’s own can be gone back to', async () => {
    await draw({ own: '/files/marketing/own.webp' })
    await press('Original')
    expect(vi.mocked(fetch).mock.calls.map(c => c[0])).toEqual(['/files/marketing/now.jpg', '/files/marketing/own.webp'])
    expect(screen.queryByRole('button', { name: 'Original' })).toBeNull()
    await press('Done')
    expect(done.mock.calls).toEqual([[null]])
  })
  it('closed with something not kept, it is handed back, and gone on from', async () => {
    await draw()
    await press('Turn')
    await press('Close')
    expect(closed.mock.calls).toEqual([[{ own: false, steps: [{ do: 'turn' }] }]])
    cleanup()
    mocks.step.mockClear()
    await draw({ left: { own: false, steps: [{ do: 'turn' }] } })
    expect([steps(), button('Undo').hasAttribute('disabled')]).toEqual([[{ do: 'turn' }], false])
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(closed).toHaveBeenLastCalledWith({ own: false, steps: [{ do: 'turn' }] })
  })
  // Loo, 2 January: "i need have button to downlaod, so that they can edit more detail. then upload back again".
  it('downloaded as it stands, changed in another program, and put back: it stands there, and can be taken back', async () => {
    mocks.save.mockResolvedValue(true)
    await draw()
    await press('Turn')
    await press('Download')
    const saved = mocks.save.mock.calls[0]
    expect([saved[0].width, saved[0].height, saved[1]]).toEqual([300, 400, 'KABBIN, photo 2'])
    mocks.open.mockResolvedValueOnce(sheet(1200, 900))
    await act(async () => { fireEvent.change(screen.getByLabelText('The changed photo'), { target: { files: [new File(['x'], 'done.jpg', { type: 'image/jpeg' })] } }) })
    await press('Done')
    expect([done.mock.calls[0][0]?.width, done.mock.calls[0][0]?.height]).toEqual([1200, 900])
    await press('Undo')
    await press('Done')
    expect([done.mock.calls[1][0]?.width, done.mock.calls[1][0]?.height]).toEqual([300, 400])
  })
  it('a file that cannot be opened is said, and what stood there stays; one let go on the window goes the same way', async () => {
    await draw()
    mocks.open.mockResolvedValueOnce(null)
    await act(async () => { fireEvent.change(screen.getByLabelText('The changed photo'), { target: { files: [new File(['x'], 'done.psd')] } }) })
    expect([says(), button('Undo').hasAttribute('disabled')]).toEqual(['That file cannot be opened here. A JPG, PNG or WebP can', true])
    mocks.open.mockResolvedValueOnce(sheet(10, 20))
    const drop = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [new File(['x'], 'done.jpg', { type: 'image/jpeg' })] } })
    await act(async () => { window.dispatchEvent(drop) })
    expect(button('Undo').hasAttribute('disabled')).toBe(false)
  })
  it('one that cannot be opened is said', async () => {
    mocks.open.mockResolvedValue(null)
    await draw()
    expect([says(), button('Done').hasAttribute('disabled')]).toEqual(['The photo could not be opened', true])
  })
})
