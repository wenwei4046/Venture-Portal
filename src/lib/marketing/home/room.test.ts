import { describe, expect, it } from 'vitest'
import { CUPS, GIVEN, PIECES, PIECE_KINDS, SHEET } from './catalogue'
import {
  PARK_ROOM, dyePiece, givenRoom, growPiece, homesOf, isFull, modelKey, modelOf, patched, putAway, putPiece, roomOf, roomPatch, standing, thingOf, turnPiece, wallSpot, wonAll, type HomeModel, type Room,
} from './room'

const ID = '11111111-1111-4111-8111-111111111111'
export const rocket: HomeModel = {
  id: ID, name: 'Rocket', sheet: `space/${ID}/rocket.webp`, file: `mine/${ID}/rocket.glb`, size: 900,
  shots: { w: 400, h: 200, sides: Array.from({ length: 8 }, (_, i) => ({ at: [i * 50, 0, 50, 100], box: [-1, 3, 2, 4], foot: [1, 0.8] })) },
}
const room: Room = { wall: 'cream', floor: 'oak', art: 'hills', has: { sofa: [0.4, 0.08, 0, 0], frame: [0.5, 6.9, 0, 0] } }

describe('the pieces', () => {
  it('has a picture for every piece, what stands before one, every trophy and the ball, inside the sheet', () => {
    for (const k of PIECE_KINDS) expect(SHEET.at[k]).toHaveLength(10)
    for (const p of Object.values(PIECES)) if ('fore' in p) expect(SHEET.at[p.fore]).toBeTruthy()
    for (const [k] of CUPS) expect(SHEET.at[k]).toBeTruthy()
    for (const [x, , w] of Object.values(SHEET.at)) expect(x + w).toBeLessThanOrEqual(SHEET.w)
  })
  it('gives eight homes a room could be, each of pieces that stand indoors', () => {
    expect(GIVEN).toHaveLength(8)
    for (const g of GIVEN) {
      for (const k of Object.keys(g.has)) expect(PIECES[k as 'sofa']).not.toHaveProperty('out')
      expect(roomOf({ ...g, has: g.has })).toMatchObject({ wall: g.wall, floor: g.floor, art: g.art })
    }
  })
})

describe('a room as it is kept', () => {
  it('reads the new shape, and nothing else: the room of before is no room', () => {
    expect(roomOf(room)).toEqual(room)
    expect(roomOf({ wall: 'peach', floor: 'oak', items: [{ id: 'bed1', k: 'bed', x: 14, flip: 1 }] })).toBeNull()
    expect(roomOf({ wall: 'cream', floor: 'oak', items: [] })).toBeNull()
    expect(roomOf(null)).toBeNull()
  })
  it('leaves out what it does not know: a piece of the park, a place that is no place, a picture from elsewhere', () => {
    const r = roomOf({ wall: 'sage', floor: 'wool', art: 'https://x/y.png', has: { tree: [1, 0.2], sofa: ['a', 1], bed: [1, 0.2], [modelKey(ID)]: [2, 0.5, 3, -2], 'm:x': [1, 1] } })
    expect(r).toEqual({ wall: 'sage', floor: 'wool', art: 'hills', has: { bed: [1, 0.2, 0, 0], [modelKey(ID)]: [2, 0.5, 3, -2] } })
    expect(roomOf({ ...room, art: `space/${ID}/p.webp` })?.art).toBe(`space/${ID}/p.webp`)
  })
  it('gives somebody the same home every time, and not everybody the same one', () => {
    const ids = Array.from({ length: 24 }, (_, i) => `${i}2345678-aaaa-4bbb-8ccc-12345678900${i % 10}`)
    for (const id of ids) expect(givenRoom(id)).toEqual(givenRoom(id))
    expect(new Set(ids.map(id => givenRoom(id).art)).size).toBeGreaterThan(3)
    expect(Object.keys(PARK_ROOM.has)).toContain('tree')
  })
})

describe('everybody’s homes, as the database hands them over', () => {
  it('reads people, their rooms, their models, their trophies and hearts', () => {
    const h = homesOf({
      me: { staff: 's1', first: 'RACHEL', room, cups: { ontime: 4, first: 2 }, likes: 3 },
      models: [{ ...rocket }],
      people: [
        { staff: 's2', first: 'SITI', title: 'Designer', buddy: { on: false, who: ['goat', 'pig'], names: { goat: 'Momo' } }, room: null, models: [{ id: ID, name: 'Rocket', sheet: rocket.sheet, shots: rocket.shots }], cups: {}, likes: 0, liked: true },
        { first: 'nobody' }, null,
      ],
    })
    expect(h.me).toMatchObject({ staff: 's1', first: 'Rachel', room, likes: 3 })
    expect(h.me.cups).toEqual({ ontime: 4, first: 2, help: 0, early: 0, reel: 0, idea: 0 })
    expect(wonAll(h.me.cups)).toEqual(new Set(['ontime']))
    expect(h.models[0]).toEqual(rocket)
    expect(h.people).toHaveLength(1)
    expect(h.people[0]).toMatchObject({ id: 's2', first: 'Siti', who: ['goat', 'pig'], names: { goat: 'Momo' }, out: false, liked: true, room: givenRoom('s2') })
    // A colleague's file is never handed over.
    expect(h.people[0].models[0]).toMatchObject({ file: null, size: 0 })
  })
  it('is a home of nobody when nothing came', () => {
    expect(homesOf(null)).toEqual({ me: { staff: null, first: '', room: null, cups: { ontime: 0, first: 0, help: 0, early: 0, reel: 0, idea: 0 }, likes: 0 }, models: [], people: [] })
  })
  it('knows a model only with its eight sides', () => {
    expect(modelOf({ ...rocket, shots: { ...rocket.shots, sides: rocket.shots.sides.slice(1) } })).toBeNull()
    expect(modelOf({ ...rocket, sheet: '/etc/passwd' })).toBeNull()
  })
})

describe('what is sent to be kept', () => {
  it('is only what changed', () => {
    expect(roomPatch(room, room, true)).toBeNull()
    expect(roomPatch(room, { ...room, wall: 'sky' }, true)).toEqual({ wall: 'sky' })
    expect(roomPatch(room, putPiece(room, 'lamp', [3, 0.05, 0, 0]), true)).toEqual({ put: { lamp: [3, 0.05, 0, 0] } })
    expect(roomPatch(room, putAway(room, 'sofa'), true)).toEqual({ off: ['sofa'] })
    expect(roomPatch(room, turnPiece(dyePiece(room, 'sofa'), 'sofa'), true)).toEqual({ put: { sofa: [0.4, 0.08, 1, 1] } })
  })
  it('carries the home as it was drawn while nothing of it is kept yet', () => {
    expect(roomPatch(room, { ...room, floor: 'tile' }, false)).toEqual({ floor: 'tile', base: room })
  })
})

describe('two computers at once', () => {
  it('puts what I changed meanwhile over what the other one kept, and nothing else', () => {
    const sent = putPiece(room, 'lamp', [3, 0.05, 0, 0])
    const now = putAway({ ...sent, wall: 'sky' }, 'sofa')
    // Kept: mine as sent, and a plant the other one put in.
    const kept = putPiece(sent, 'plant', [9, 0.5, 0, 0])
    expect(patched(kept, roomPatch(sent, now, true))).toEqual({ ...putAway(kept, 'sofa'), wall: 'sky' })
    expect(patched(kept, null)).toBe(kept)
  })
  it('knows a full room', () => {
    expect(isFull(room)).toBe(false)
    expect(isFull({ ...room, has: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`m:${i}`, [0, 0.5, 0, 0]])) })).toBe(true)
  })
})

describe('pieces moved', () => {
  it('keeps a piece within the room, and one on the wall on the wall', () => {
    expect(putPiece(room, 'lamp', [3.14159, 1.4, 0, 0]).has.lamp).toEqual([3.14, 0.92, 0, 0])
    expect(putPiece(room, 'clock', [2, 99, 0, 0]).has.clock).toEqual([2, 14, 0, 0])
  })
  it('turns a piece the other way round, a model side by side, and stops growing', () => {
    const k = modelKey(ID)
    let r = putPiece(room, k, [0, 0.5, 7, 6])
    expect(turnPiece(r, k).has[k]).toEqual([0, 0.5, 0, 6])
    r = growPiece(r, k, 1)
    expect(r.has[k][3]).toBe(6)
    expect(growPiece(r, k, -1).has[k][3]).toBe(5)
    expect(turnPiece(turnPiece(room, 'sofa'), 'sofa')).toEqual(room)
    expect(turnPiece(room, 'bed')).toBe(room)
  })
  it('finds the free spot on the wall', () => {
    expect(wallSpot({ ...room, has: { frame: [0.5, 7, 0, 0], window: [-7, 7, 0, 0] } })).toBe(9)
  })
  it('knows how much floor a model takes at its size, and lists what stands there', () => {
    const k = modelKey(ID)
    const r = putPiece(room, k, [0, 0.5, 0, 1])
    expect(thingOf(k, r, [rocket])?.foot?.[0]).toBeCloseTo(1.16)
    expect(thingOf(k, r, [])).toBeNull()
    expect(standing(r, [rocket])).toEqual(['sofa', 'frame', k])
  })
})
