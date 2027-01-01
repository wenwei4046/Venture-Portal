import { describe, expect, it } from 'vitest'
import { cover, placesToCover, shareOf, shownSize, type Pixels, type Place } from './cover'

// 2027-01-01 — what a camera app printed on a photo is painted over for the version customers see (Loo: "照片上印着的地址、地图和 GPS … 自动盖掉"). The photos here are drawn: a floor, a wall,
// and a made-up address on a dark strip, letter by letter.

type Rgb = readonly [number, number, number]
function drawn(w: number, h: number, at: (x: number, y: number) => Rgb): Pixels {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...at(x, y), 255], (y * w + x) * 4)
  return { data, width: w, height: h }
}
const px = (p: Pixels, x: number, y: number) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3)]
const FLOOR: Rgb = [180, 150, 110], WALL: Rgb = [230, 228, 220], STRIP: Rgb = [20, 20, 20], LETTER: Rgb = [255, 255, 255]
const AT: Place = { left: 20, top: 150, right: 220, bottom: 190 }
const inside = (x: number, y: number, p: Place) => x >= p.left && x < p.right && y >= p.top && y < p.bottom
/** A wall, a floor, and on the floor a strip with words: every fourth column of it a letter. */
const printed = (words: (x: number, y: number) => boolean) => drawn(240, 200, (x, y) => (inside(x, y, AT) ? (words(x, y) ? LETTER : STRIP) : y < 100 ? WALL : FLOOR))

describe('what customers see is no larger than an AI looks at a photo', () => {
  it('2000 px on its longest side at most, and 4,784 squares of 28 px', () => {
    expect([shownSize(1280, 960), shownSize(4000, 3000), shownSize(3000, 4000), shownSize(1, 1)]).toEqual([[1280, 960], [2000, 1500], [1500, 2000], [1, 1]])
    for (const [w, h] of [[4000, 4000], [3000, 2900], [2000, 2000], [1999, 1950]]) {
      const [a, b] = shownSize(w, h)
      expect([Math.ceil(a / 28) * Math.ceil(b / 28) <= 4784, Math.max(a, b) <= 2000, Math.abs(a / b - w / h) < 0.01]).toEqual([true, true, true])
    }
    expect(shownSize(4000, 4000)[0]).toBeGreaterThan(1900)
  })
})

describe('the places to paint', () => {
  it('a little larger than they were named, never beyond the photo; those that meet are one', () => {
    expect(placesToCover([{ left: 100, top: 100, right: 200, bottom: 120 }], 1000, 800)).toEqual([{ left: 90, top: 90, right: 210, bottom: 130 }])
    expect(placesToCover([{ left: 0, top: 780, right: 1000, bottom: 800 }], 1000, 800)).toEqual([{ left: 0, top: 770, right: 1000, bottom: 800 }])
    // Three lines of an address, and a map apart from them.
    const lines = [0, 1, 2].map(i => ({ left: 50, top: 600 + i * 30, right: 400, bottom: 624 + i * 30 }))
    expect(placesToCover([...lines, { left: 800, top: 50, right: 900, bottom: 150 }], 1000, 800)).toEqual([{ left: 40, top: 590, right: 410, bottom: 694 }, { left: 790, top: 40, right: 910, bottom: 160 }])
    expect(placesToCover([{ left: 5000, top: 5000, right: 5010, bottom: 5010 }], 1000, 800)).toEqual([])
  })
  it('how much of the photo they are', () => {
    expect([shareOf([{ left: 0, top: 0, right: 500, bottom: 800 }], 1000, 800), shareOf([], 10, 10)]).toEqual([0.5, 0])
  })
})

describe('a place is painted over', () => {
  it('with what stands around it: no strip and no letter is left', () => {
    const p = printed((x, y) => x % 4 === 0 && y > 155 && y < 185)
    cover(p, AT)
    const all: number[][] = []
    for (let y = AT.top; y < AT.bottom; y++) for (let x = AT.left; x < AT.right; x++) all.push(px(p, x, y))
    // Floor all round: floor within.
    expect(all.every(c => c.every((v, i) => Math.abs(v - FLOOR[i]) <= 1))).toBe(true)
  })
  it('nothing of what stood there is used: two addresses leave the very same picture', () => {
    const [a, b] = [printed((x, y) => (x * 7 + y * 3) % 5 === 0), printed((x, y) => (x + y) % 3 === 0)]
    expect(a.data).not.toEqual(b.data)
    cover(a, AT)
    cover(b, AT)
    expect(a.data).toEqual(b.data)
  })
  it('the rest of the photo stays as it was', () => {
    const was = printed(() => true), now = printed(() => true)
    cover(now, AT)
    for (let y = 0; y < now.height; y++) for (let x = 0; x < now.width; x++) if (!inside(x, y, AT)) expect(px(now, x, y)).toEqual(px(was, x, y))
  })
  it('a strip along the photo’s foot, a corner, a whole side: from the sides there are', () => {
    const shade = (x: number, y: number): Rgb => [x, y, 100]
    for (const place of [{ left: 0, top: 160, right: 240, bottom: 200 }, { left: 0, top: 0, right: 60, bottom: 50 }, { left: 180, top: 0, right: 240, bottom: 200 }]) {
      const p = drawn(240, 200, (x, y) => (inside(x, y, place) ? [0, 0, 0] : shade(x, y)))
      cover(p, place)
      let dark = 0
      for (let y = place.top; y < place.bottom; y++) for (let x = place.left; x < place.right; x++) if (px(p, x, y)[2] !== 100) dark++
      expect(dark).toBe(0)
    }
    // All of it: nothing stands around it.
    const p = drawn(10, 10, () => [1, 2, 3])
    cover(p, { left: 0, top: 0, right: 10, bottom: 10 })
    expect(px(p, 5, 5)).toEqual([128, 128, 128])
  })
  it('runs on from its edge: no line shows where it begins', () => {
    const p = drawn(240, 200, (x, y) => (inside(x, y, AT) ? STRIP : [60 + Math.round(x / 2), 90, 200 - Math.round(x / 2)]))
    cover(p, AT)
    for (const x of [30, 120, 210]) expect(Math.abs(px(p, x, AT.top)[0] - px(p, x, AT.top - 1)[0])).toBeLessThanOrEqual(4)
  })
})
