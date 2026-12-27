import { describe, expect, it } from 'vitest'
import { Figure } from '../buddy/figure'
import { GIVEN } from './catalogue'
import { givenRoom, type HomeModel, type Place } from './room'
import { level, sizeOf } from './size'
import { drawPiece, kitShot, modelShot, posed, sheetAt, smallShot, sunAt, verb } from './view'

const none = { won: new Set<never>() }
const px = (v: unknown) => parseFloat(String(v))

describe('how large the room is drawn', () => {
  it('lays 23 units out beside the chat, and moves to the middle when it is folded without growing', () => {
    const open = sizeOf(1192, 836, true)
    const shut = sizeOf(1192, 836, false)
    expect(open.u).toBeCloseTo((1192 - 304) / 23)
    expect(shut.u).toBe(open.u)
    expect(open.lo).toBeCloseTo(-11.5)
    expect(shut.mid).toBe(596)
    expect(open.hi * open.u + open.mid).toBeCloseTo(1192)
  })
  it('is wider than a phone, and slid', () => {
    const z = sizeOf(390, 740, true)
    expect(z).toMatchObject({ phone: true, aside: false })
    expect(z.wide).toBeGreaterThan(390)
    expect(z.u).toBeGreaterThanOrEqual(28)
  })
  it('has the chat over the room between the two', () => {
    expect(sizeOf(800, 700, true)).toMatchObject({ phone: false, tight: true, aside: false })
  })
  it('lets what hangs come down on a low wall', () => {
    expect(sizeOf(1700, 560, true).low).toBeGreaterThan(0)
    expect(sizeOf(1192, 1000, true).low).toBe(0)
  })
})

describe('a piece on the screen', () => {
  const z = sizeOf(1440, 900, true)
  const has: Record<string, Place> = { sofa: [2, 0.1, 0, 0], ledge: [7, 7.3, 0, 0], bed: [-7, 0.2, 0, 0], music: [3, 0.05, 1, 0], clock: [0, 8, 0, 2] }
  it('stands on the floor where it is kept, and hangs on the wall at its height', () => {
    const s = drawPiece('sofa', { has }, [], z, none)
    expect(s?.x).toBeCloseTo(2 * z.u)
    expect(s?.y).toBeCloseTo(z.yf + 0.1 * z.deep * z.K)
    expect(s?.box.zIndex).toBe(level(0.1 * z.deep, z))
    expect(drawPiece('ledge', { has }, [], z, none)).toMatchObject({ y: z.yf - (7.3 - z.low) * z.u })
    expect(drawPiece('lamp', { has }, [], z, none)).toBeNull()
  })
  it('is nearer the nearer it is, and what stands before somebody in it is over them', () => {
    const near = drawPiece('sofa', { has: { sofa: [2, 0.8, 0, 0] } }, [], z, none)
    expect(Number(near?.box.zIndex)).toBeGreaterThan(Number(drawPiece('sofa', { has }, [], z, none)?.box.zIndex))
    const bed = drawPiece('bed', { has }, [], z, none)
    expect(Number(bed?.fore?.zIndex)).toBe(Number(bed?.box.zIndex) + 3)
  })
  it('is mirrored when turned around, its record with it, and takes its colour', () => {
    const m = drawPiece('music', { has }, [], z, none)
    expect(m?.pic.transform).toBe('scaleX(-1)')
    const as = drawPiece('music', { has: { music: [3, 0.05, 0, 0] } }, [], z, none)
    expect(px(m?.disc?.left)).toBeGreaterThan(px(as?.disc?.left))
    expect(drawPiece('clock', { has }, [], z, none)?.pic.filter).toMatch(/hue-rotate/)
    // A record player has no other colours.
    expect(drawPiece('music', { has: { music: [3, 0.05, 0, 2] } }, [], z, none)?.pic.filter).toBeUndefined()
  })
  it('shows the trophies won on the shelf, the others as they are still to win', () => {
    const c = drawPiece('ledge', { has }, [], z, { won: new Set(['ontime', 'reel'] as const) })?.cups
    expect(c?.map(x => x.won)).toEqual([true, false, false, false, true, false])
  })
  it('draws every given home', () => {
    for (let i = 0; i < 40; i++) {
      const r = givenRoom(`person-${i}`)
      for (const k of Object.keys(r.has)) expect(drawPiece(k, r, [], z, none)).not.toBeNull()
    }
    expect(GIVEN).toHaveLength(8)
  })
})

describe('a model of one’s own', () => {
  const m: HomeModel = {
    id: 'a', name: 'Rocket', sheet: 'space/x/r.webp', file: null, size: 0,
    shots: { w: 800, h: 400, sides: Array.from({ length: 8 }, (_, i) => ({ at: [(i % 4) * 200, Math.floor(i / 4) * 200, 200, 200], box: [-1, 2, 2, 2], foot: [1, 1] })) },
  }
  it('shows the side it is turned to, larger or smaller', () => {
    expect(modelShot(m, [0, 0.5, 5, 0]).at).toEqual([200, 200, 200, 200])
    expect(modelShot(m, [0, 0.5, 7, 0], 2).at).toEqual([200, 0, 200, 200])
    expect(modelShot(m, [0, 0.5, 0, 1]).w).toBeCloseTo(2.32)
    const z = sizeOf(1440, 900, true)
    const d = drawPiece('m:a', { has: { 'm:a': [0, 0.5, 5, 0] } }, [m], z, none)
    expect(d?.sheet).toBe('space/x/r.webp')
    // The sheet drawn so that the side fills its picture.
    expect(px(d?.pic.backgroundSize)).toBeCloseTo((800 / 200) * 2 * z.u, 0)
  })
})

describe('the rest', () => {
  it('makes a small picture fit its box', () => {
    const s = smallShot(kitShot('sofa'), 74, 58)
    expect(px(s.width)).toBeLessThanOrEqual(74.1)
    expect(px(s.height)).toBeLessThanOrEqual(58.1)
    expect(sheetAt(kitShot('tree'), 96)).toMatchObject({ backgroundPosition: '0.00px 0.00px' })
  })
  it('throws light on the floor only where a window hangs', () => {
    const z = sizeOf(1440, 900, true)
    expect(sunAt({ has: {} }, z)).toBeNull()
    expect(sunAt({ has: { window: [-7, 7, 0, 0] } }, z)?.left).toBe(`${(-6.6 * z.u).toFixed(1)}px`)
  })
  it('poses a figure as its sheet says', () => {
    const f = new Figure('rabbit', 0, () => 0.5)
    expect(posed(f, 0.1, 69)).toMatchObject({ at: expect.stringMatching(/^-?0\.00px/) })
  })
  it('says in a word what a piece does', () => {
    const o = { mine: true, music: false, dark: false }
    expect([verb('sofa', o), verb('bed', o), verb('frame', o), verb('frame', { ...o, mine: false }), verb('music', { ...o, music: true }), verb('lamp', o), verb('books', o)]).toEqual(['Sit', 'Nap', 'Draw', 'Look', 'Stop the music', 'Lights off', ''])
  })
})
