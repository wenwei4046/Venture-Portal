import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { HomeModel, Room } from '@/lib/marketing/home/room'

// 2026-12-27 — Decorate of the buddies' Home (Marketing View v2, note 03 — picture 03b): what is in the room is ticked, a model
// of one's own is deleted only by a second press, and its file comes back by a right click.

vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string, as?: string) => `/files/${b}/${p}${as ? `?download=${as}` : ''}` }))

import { DropHost } from '../frame/Drop'
import Tray from './Tray'

const side = { at: [0, 0, 10, 10], box: [0, 1, 1, 1], foot: [1, 1] }
const model = (id: string, name: string, file: string | null = `mine/${id}/a.glb`): HomeModel => ({ id, name, sheet: `space/${id}/a.webp`, shots: { w: 80, h: 10, sides: Array.from({ length: 8 }, () => side) } as unknown as HomeModel['shots'], file, size: 1 })
const room: Room = { wall: 'sage', floor: 'oak', art: 'hills', has: { sofa: [0, 0.1, 0, 0], 'm:r1': [1, 0.5, 0, 0] } }
const did = { onBring: vi.fn(), onWall: vi.fn(), onFloor: vi.fn(), onUpload: vi.fn(), onDelete: vi.fn(), onDone: vi.fn() }
const draw = () => render(<DropHost><Tray room={room} models={[model('r1', 'Rocket'), model('s1', 'Stool')]} {...did} /></DropHost>)
const btn = (name: string) => screen.getByRole('button', { name })

beforeEach(() => { vi.useFakeTimers(); for (const f of Object.values(did)) f.mockReset() })
afterEach(() => { cleanup(); vi.useRealTimers() })

it('what is in the room is ticked, one’s own models first, the newest before', () => {
  draw()
  const names = within(screen.getByRole('group', { name: 'Decorate' })).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)
  expect(names.slice(0, 11)).toEqual(['Furniture', 'Wall', 'Colours', 'Done', 'Upload 3D', 'Stool', 'Delete Stool', 'Rocket', 'Delete Rocket', 'Round rug', 'Striped rug'])
  expect(['Rocket', 'Stool', 'Sofa', 'Armchair'].map(n => btn(n).getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true', 'false'])
  // What stands in the park is no furniture.
  expect(names).not.toContain('Apple tree')
  fireEvent.click(btn('Armchair'))
  fireEvent.click(btn('Stool'))
  expect(did.onBring.mock.calls).toEqual([['chair'], ['m:s1']])
})

describe('a model deleted', () => {
  it('asks once more; the second press does it', () => {
    draw()
    fireEvent.click(btn('Delete Rocket'))
    expect(did.onDelete).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(700) })
    fireEvent.click(btn('Delete Rocket, press again'))
    expect(did.onDelete).toHaveBeenCalledExactlyOnceWith('r1')
  })
  it('a double click is one press: it still only asks', () => {
    draw()
    fireEvent.click(btn('Delete Rocket'))
    act(() => { vi.advanceTimersByTime(180) })
    fireEvent.click(btn('Delete Rocket, press again'))
    expect([did.onDelete.mock.calls.length, !!btn('Delete Rocket, press again')]).toEqual([0, true])
  })
  it('not by a second press somewhere else, nor much later', () => {
    draw()
    fireEvent.click(btn('Delete Rocket'))
    fireEvent.click(btn('Delete Stool'))
    expect(btn('Delete Rocket')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(3000) })
    fireEvent.click(btn('Delete Stool'))
    expect(did.onDelete).not.toHaveBeenCalled()
  })
})

it('a right click on a model fetches its file; other pieces have none', () => {
  const assign = vi.fn()
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign } as unknown as Location)
  draw()
  fireEvent.contextMenu(btn('Sofa'))
  expect(screen.queryByText('Download')).toBeNull()
  fireEvent.contextMenu(btn('Rocket'))
  fireEvent.click(screen.getByText('Download'))
  expect(assign).toHaveBeenCalledExactlyOnceWith('/files/marketing/mine/r1/a.glb?download=Rocket.glb')
  vi.restoreAllMocks()
})

it('walls and floors by their names, the ones there ticked', () => {
  draw()
  fireEvent.click(btn('Colours'))
  expect(['Sage', 'Sky', 'Oak', 'Tiles'].map(n => btn(n).getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true', 'false'])
  fireEvent.click(btn('Sky'))
  fireEvent.click(btn('Tiles'))
  expect([did.onWall.mock.calls, did.onFloor.mock.calls]).toEqual([[['sky']], [['tile']]])
})
