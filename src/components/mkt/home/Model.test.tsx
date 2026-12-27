import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

// 2026-12-27 — Upload 3D of the buddies' Home (Marketing View v2, note 03 — pictures 03c and 03d), without a graphics card: the
// studio stands in. Refusals in words, the pictures for everybody and the file for its owner, nothing left behind when it
// did not come to pass.

const lab = vi.hoisted(() => {
  class Refused extends Error { constructor(readonly why: string) { super(why) } }
  return { Refused, openModel: vi.fn(), stand: vi.fn(), look: vi.fn(), eight: vi.fn(), close: vi.fn(), open: vi.fn() }
})
vi.mock('./studio', () => ({
  Refused: lab.Refused, openModel: lab.openModel, WHY: { kind: 'This file cannot be opened here. Save it as GLB first', big: 'That is over 60 MB. Save a lighter one' },
  Studio: { open: async () => { lab.open(); return { stand: lab.stand, look: lab.look, eight: lab.eight, close: lab.close } } },
}))
const files = vi.hoisted(() => ({ put: vi.fn(), takeBack: vi.fn() }))
vi.mock('./pictures', async orig => ({ ...(await orig<object>()), ...files }))

import Model from './Model'

const SHOTS = { w: 80, h: 10, sides: [] }
const file = (name = 'my_stool.stl') => new File(['x'], name)
const onClose = vi.fn(), onPut = vi.fn()
const draw = (first: File | null = null) => render(<Model file={first} phone={false} high={900} onClose={onClose} onPut={onPut} />)
const btn = (name: string) => screen.getByRole('button', { name })
const shown = () => waitFor(() => expect(btn('Put in my room')).toBeEnabled())

beforeEach(() => {
  for (const f of [lab.openModel, lab.stand, lab.look, lab.eight, lab.close, lab.open, files.put, files.takeBack, onClose, onPut]) f.mockReset()
  lab.openModel.mockResolvedValue({ object: {}, name: 'my stool', kind: 'stl' })
  lab.eight.mockResolvedValue({ sheet: new Blob(['s'], { type: 'image/webp' }), shots: SHOTS })
  files.put.mockImplementation(async (where: string, name: string) => ({ path: `${where}/x/${name}` }))
  onPut.mockResolvedValue(null)
})
afterEach(cleanup)

it('nothing of the studio is loaded before there is a file', () => {
  draw()
  expect(screen.getByText('GLB, GLTF, OBJ or STL')).toBeInTheDocument()
  expect([lab.openModel, lab.open].map(f => f.mock.calls.length)).toEqual([0, 0])
})

it('refused, why — and another may be chosen', async () => {
  draw()
  lab.openModel.mockRejectedValueOnce(new lab.Refused('big'))
  fireEvent.change(screen.getByLabelText('Your 3D model', { selector: 'input' }), { target: { files: [file('sofa.glb')] } })
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('That is over 60 MB. Save a lighter one'))
  fireEvent.change(screen.getByLabelText('Your 3D model', { selector: 'input' }), { target: { files: [file()] } })
  await shown()
})

describe('put in the room', () => {
  it('named, sized: eight pictures for everybody, the file for its owner alone', async () => {
    draw(file())
    await shown()
    // A printer's file lies on its back: it is stood up.
    expect(lab.stand).toHaveBeenLastCalledWith({}, 3)
    fireEvent.click(btn('Tip over'))
    expect(lab.stand).toHaveBeenLastCalledWith({}, 0)
    expect(screen.getByLabelText('Name')).toHaveValue('my stool')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Grandma’s stool ' } })
    fireEvent.click(btn('Large'))
    fireEvent.click(btn('Put in my room'))
    fireEvent.click(btn('Putting it in your room'))
    await waitFor(() => expect(onPut).toHaveBeenCalledTimes(1))
    expect(lab.eight).toHaveBeenCalledExactlyOnceWith(expect.any(Number), 2)
    expect(files.put.mock.calls.map(c => c[0])).toEqual(['space', 'mine'])
    expect(files.put.mock.calls[1][1]).toMatch(/\.stl$/)
    expect(onPut).toHaveBeenCalledWith({ name: 'Grandma’s stool', shots: SHOTS, sheet: expect.stringMatching(/^space\/x\/.+\.webp$/), file: expect.stringMatching(/^mine\/x\/.+\.stl$/) })
    expect(files.takeBack).not.toHaveBeenCalled()
  })
  it('one of the two did not arrive: said, and the other is taken back', async () => {
    draw(file())
    await shown()
    files.put.mockImplementation(async (where: string) => (where === 'mine' ? { why: 'The file could not be sent. Check the connection and try again.' } : { path: 'space/x/a.webp' }))
    fireEvent.click(btn('Put in my room'))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The file could not be sent'))
    expect([files.takeBack.mock.calls, onPut.mock.calls.length]).toEqual([[[['space/x/a.webp']]], 0])
    expect(btn('Put in my room')).toBeEnabled()
  })
  it('not kept by the database: said, both taken back, the model still there to try again', async () => {
    onPut.mockResolvedValueOnce('Thirty models are enough — delete one first.')
    draw(file())
    await shown()
    fireEvent.click(btn('Put in my room'))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Thirty models are enough'))
    expect(files.takeBack.mock.calls[0][0]).toHaveLength(2)
  })
  it('closed while it was on its way: not after all, nothing stays behind', async () => {
    const { unmount } = draw(file())
    await shown()
    let arrive = (_: unknown) => {}
    files.put.mockImplementation((where: string) => (where === 'mine' ? new Promise(r => { arrive = r }) : Promise.resolve({ path: 'space/x/a.webp' })))
    fireEvent.click(btn('Put in my room'))
    await waitFor(() => expect(files.put).toHaveBeenCalledTimes(2))
    unmount()
    expect(lab.close).toHaveBeenCalledTimes(1)
    arrive({ path: 'mine/x/a.stl' })
    await waitFor(() => expect(files.takeBack).toHaveBeenCalledExactlyOnceWith(['space/x/a.webp', 'mine/x/a.stl']))
    expect(onPut).not.toHaveBeenCalled()
  })
})
