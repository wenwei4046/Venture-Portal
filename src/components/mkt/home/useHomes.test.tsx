import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { givenRoom, homesOf, patched, type HomeModel, type Homes, type Room, type RoomPatch } from '@/lib/marketing/home/room'

// One's home kept (Marketing View v2, 2026-12-27 — note 03): only what changed, once it settled; a refusal said and put back;
// two computers at once; a model of one's own; hearts.

const actions = vi.hoisted(() => ({ saveMktHome: vi.fn(), addMktHomeModel: vi.fn(), dropMktHomeModel: vi.fn(), likeMktHome: vi.fn() }))
vi.mock('@/lib/marketing/home-actions', () => actions)
const read = vi.hoisted(() => ({ readHomesNow: vi.fn() }))
vi.mock('@/lib/marketing/home/read', () => read)

import { useHomes } from './useHomes'

const ME = '00000000-0000-4000-8000-000000000012', ALI = '00000000-0000-4000-8000-000000000013', SITI = '00000000-0000-4000-8000-000000000015'
const ROOM: Room = { wall: 'sage', floor: 'oak', art: 'hills', has: { sofa: [0, 0.1, 0, 0], lamp: [4, 0.1, 0, 0] } }
const person = (staff: string, first: string, likes = 0) => ({ staff, first, title: null, buddy: { on: true, who: ['dog'], names: {} }, room: ROOM, models: [], cups: {}, likes, liked: false })
const homes = (room: Room | null = ROOM): Homes => homesOf({ me: { staff: ME, first: 'Mei', room, cups: {}, likes: 0 }, models: [], people: [person(ALI, 'Ali'), person(SITI, 'Siti', 2)] })
/** The database: it keeps the room, whoever changed it last. */
let kept: Room
const wall = (r: Room, w: Room['wall']): Room => ({ ...r, wall: w })
const move = (r: Room, k: string, x: number): Room => ({ ...r, has: { ...r.has, [k]: [x, r.has[k][1], 0, 0] } })
const start = (first = homes(), seen = false) => {
  const say = vi.fn()
  return { say, ...renderHook(({ h }) => useHomes(h, say, seen), { initialProps: { h: first } }) }
}
const settle = (ms = 500) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  kept = ROOM
  actions.saveMktHome.mockImplementation(async (p: RoomPatch) => { kept = patched(p.base ?? kept, p); return { ok: true, room: kept } })
})
afterEach(() => { vi.useRealTimers() })

describe('kept', () => {
  it('drawn at once, sent once it settled, only what changed', async () => {
    const { result } = start()
    act(() => result.current.change(move(result.current.room, 'sofa', 1)))
    act(() => result.current.change(move(result.current.room, 'sofa', 2)))
    expect(result.current.room.has.sofa[0]).toBe(2)
    expect(actions.saveMktHome).not.toHaveBeenCalled()
    await settle()
    expect(actions.saveMktHome).toHaveBeenCalledExactlyOnceWith({ put: { sofa: [2, 0.1, 0, 0] } })
    // Moved back to where it is kept: nothing to send.
    act(() => result.current.change(move(result.current.room, 'sofa', 3)))
    act(() => result.current.change(move(result.current.room, 'sofa', 2)))
    await settle()
    expect(actions.saveMktHome).toHaveBeenCalledTimes(1)
  })
  it('the first change of a home nobody kept yet says what was drawn', async () => {
    const { result } = start(homes(null))
    const given = givenRoom(ME)
    expect(result.current.room).toEqual(given)
    act(() => result.current.change(wall(result.current.room, given.wall === 'sun' ? 'sky' : 'sun')))
    await settle()
    expect(actions.saveMktHome.mock.calls[0][0]).toMatchObject({ base: { wall: given.wall, has: given.has }, wall: given.wall === 'sun' ? 'sky' : 'sun' })
    act(() => result.current.change(wall(result.current.room, 'lilac')))
    await settle()
    expect(actions.saveMktHome.mock.calls[1][0]).toEqual({ wall: 'lilac' })
  })
  it('refused: said, and put back as it is kept', async () => {
    const { result, say } = start()
    actions.saveMktHome.mockResolvedValueOnce({ ok: false, reason: 'Decorating is not open to you.' })
    act(() => result.current.change(wall(result.current.room, 'lilac')))
    await settle()
    expect(say).toHaveBeenCalledExactlyOnceWith('Decorating is not open to you.')
    expect(result.current.room).toEqual(ROOM)
    actions.saveMktHome.mockRejectedValueOnce(new Error('offline'))
    act(() => result.current.change(wall(result.current.room, 'lilac')))
    await settle()
    expect(say).toHaveBeenLastCalledWith('Your home could not be saved. Please try again.')
    expect(result.current.room.wall).toBe('sage')
  })
  it('what one changes while a save is on its way goes after it, and what the other computer kept stays', async () => {
    const { result } = start()
    let answer = (_: unknown) => {}
    actions.saveMktHome.mockImplementationOnce(() => new Promise(r => { answer = r }))
    act(() => result.current.change(wall(result.current.room, 'lilac')))
    await settle()
    act(() => result.current.change(move(result.current.room, 'sofa', 5)))
    // The other computer put the lamp elsewhere meanwhile.
    kept = move(wall(ROOM, 'lilac'), 'lamp', -4)
    await act(async () => { answer({ ok: true, room: kept }); await vi.advanceTimersByTimeAsync(0) })
    expect([result.current.room.has.sofa[0], result.current.room.has.lamp[0]]).toEqual([5, -4])
    await settle()
    expect(actions.saveMktHome).toHaveBeenLastCalledWith({ put: { sofa: [5, 0.1, 0, 0] } })
    expect(kept.has).toMatchObject({ sofa: [5, 0.1, 0, 0], lamp: [-4, 0.1, 0, 0] })
  })
  it('leaving the page keeps what was moved a moment ago', async () => {
    const { result, unmount } = start()
    act(() => result.current.change(wall(result.current.room, 'sky')))
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(actions.saveMktHome).toHaveBeenCalledExactlyOnceWith({ wall: 'sky' })
  })
  it('the page read again is drawn — not over what is just being changed', async () => {
    const { result, rerender } = start()
    act(() => result.current.change(wall(result.current.room, 'sky')))
    rerender({ h: homes(wall(ROOM, 'blush')) })
    expect(result.current.room.wall).toBe('sky')
    await settle()
    rerender({ h: homes(wall(ROOM, 'blush')) })
    expect(result.current.room.wall).toBe('blush')
  })
})

describe('a drawing hung', () => {
  const ART = 'space/a/picture.webp', OTHER = 'space/b/picture.webp'
  const hang = async (result: { current: ReturnType<typeof useHomes> }) => { let got = false; await act(async () => { got = await result.current.hang(ART) }); return got }
  it('goes after what was moved a moment ago, over the one it was drawn over, and stands once it is kept', async () => {
    const { result } = start()
    act(() => result.current.change(wall(result.current.room, 'sky')))
    expect(await hang(result)).toBe(true)
    expect(actions.saveMktHome.mock.calls.map(c => c[0])).toEqual([{ wall: 'sky' }, { art: ART, over: 'hills' }])
    expect(result.current.room).toMatchObject({ wall: 'sky', art: ART })
  })
  it('the first thing one keeps says the home that was drawn', async () => {
    const { result } = start(homes(null))
    expect(await hang(result)).toBe(true)
    expect(actions.saveMktHome.mock.calls[0][0]).toMatchObject({ art: ART, over: givenRoom(ME).art, base: { has: givenRoom(ME).has } })
  })
  it('refused: said, and what hangs there now is drawn', async () => {
    const { result, say } = start()
    actions.saveMktHome.mockResolvedValueOnce({ ok: false, reason: 'Another picture hangs there now.' })
    read.readHomesNow.mockResolvedValueOnce({ ...homes(), me: { ...homes().me, room: { ...ROOM, art: OTHER } } })
    expect(await hang(result)).toBe(false)
    expect([say.mock.calls, result.current.room.art]).toEqual([[['Another picture hangs there now.']], OTHER])
    // Offline: as it was.
    actions.saveMktHome.mockRejectedValueOnce(new Error('offline'))
    read.readHomesNow.mockResolvedValueOnce(null)
    expect(await hang(result)).toBe(false)
    expect([say.mock.calls.at(-1), result.current.room.art]).toEqual([['Your home could not be saved. Please try again.'], OTHER])
  })
  it('kept, its answer lost on the way: it hangs', async () => {
    const { result, say } = start()
    actions.saveMktHome.mockRejectedValueOnce(new Error('offline'))
    read.readHomesNow.mockResolvedValueOnce({ ...homes(), me: { ...homes().me, room: { ...ROOM, art: ART } } })
    expect(await hang(result)).toBe(true)
    expect([say.mock.calls.length, result.current.room.art]).toEqual([0, ART])
  })
})

describe('a model of one’s own', () => {
  const M: HomeModel = { id: 'm1', name: 'Rocket', sheet: 'space/a/r.webp', shots: { w: 1, h: 1, sides: [] }, file: 'mine/b/r.glb', size: 10 }
  const add = { name: 'Rocket', sheet: M.sheet, shots: M.shots, file: M.file as string, at: [1, 0.5, 0, 0] as [number, number, number, number] }
  it('stands in the room once it is kept; refused, why', async () => {
    const { result } = start()
    actions.addMktHomeModel.mockResolvedValueOnce({ ok: true, model: M, room: { ...ROOM, has: { ...ROOM.has, 'm:m1': [1, 0.5, 0, 0] } } })
    let got: unknown
    await act(async () => { got = await result.current.addModel(add) })
    expect(got).toEqual(M)
    expect([result.current.models.map(m => m.id), result.current.room.has['m:m1']]).toEqual([['m1'], [1, 0.5, 0, 0]])
    expect(actions.addMktHomeModel).toHaveBeenCalledExactlyOnceWith({ ...add, base: null })
    actions.addMktHomeModel.mockResolvedValueOnce({ ok: false, reason: 'Thirty models are enough — delete one first.' })
    await act(async () => { got = await result.current.addModel(add) })
    expect(got).toBe('Thirty models are enough — delete one first.')
  })
  it('deleted, it leaves the list and the room; not deleted, it stays', async () => {
    const h = homes()
    const { result, say } = start({ ...h, models: [M], me: { ...h.me, room: { ...ROOM, has: { ...ROOM.has, 'm:m1': [1, 0.5, 0, 0] } } } })
    actions.dropMktHomeModel.mockResolvedValueOnce({ ok: false, reason: 'Not now.' })
    await act(async () => { await result.current.dropModel('m1') })
    expect([say.mock.calls, result.current.models.length]).toEqual([[['Not now.']], 1])
    actions.dropMktHomeModel.mockResolvedValueOnce({ ok: true, room: ROOM })
    await act(async () => { await result.current.dropModel('m1') })
    expect([result.current.models, result.current.room]).toEqual([[], ROOM])
    // Nothing of it is sent again.
    await settle()
    expect(actions.saveMktHome).not.toHaveBeenCalled()
  })
})

describe('the others', () => {
  it('a heart is there at once, and gone again when it could not be kept', async () => {
    const { result, say } = start()
    const siti = () => result.current.people.find(p => p.id === SITI)!
    actions.likeMktHome.mockResolvedValueOnce({ ok: true, likes: 3, message: null })
    await act(async () => { await result.current.like(siti(), true) })
    expect([siti().liked, siti().likes]).toEqual([true, 3])
    actions.likeMktHome.mockResolvedValueOnce({ ok: false, reason: 'No.' })
    await act(async () => { await result.current.like(siti(), false) })
    expect([siti().liked, siti().likes, say.mock.calls.at(-1)]).toEqual([true, 3, ['No.']])
  })
  it('are read again when one goes there a while after the page was read — not every time', async () => {
    const { result } = start()
    read.readHomesNow.mockResolvedValue({ ...homes(), people: homes().people.slice(0, 1) })
    act(() => result.current.refresh())
    expect(read.readHomesNow).not.toHaveBeenCalled()
    await settle(61_000)
    await act(async () => { result.current.refresh(); await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.people.map(p => p.id)).toEqual([ALI])
    act(() => result.current.refresh())
    expect(read.readHomesNow).toHaveBeenCalledTimes(1)
  })
  it('are not read again while one views as somebody: the answer is the login’s, not theirs', async () => {
    const { result } = start(homes(), true)
    await settle(61_000)
    await act(async () => { result.current.refresh(); await result.current.again() })
    expect(read.readHomesNow).not.toHaveBeenCalled()
  })
})
