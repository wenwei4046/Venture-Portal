import { describe, expect, it } from 'vitest'
import { cover, placeBetween, roundIt, sizeAfter, type Pixels, type Place } from './photo-edit'

// 2027-01-02 — a driver's photo changed by hand before it is put in use: what is drawn over is covered with the colours round it. The photos here are drawn: a floor, a wall, and a
// made-up address on a dark strip, letter by letter.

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
/** A wall, a floor, and on the floor a strip with words. */
const printed = (words: (x: number, y: number) => boolean) => drawn(240, 200, (x, y) => (inside(x, y, AT) ? (words(x, y) ? LETTER : STRIP) : y < 100 ? WALL : FLOOR))

describe('what is drawn on a photo', () => {
  it('is the box between the two points, whichever way it was drawn, as far as it lies on the photo', () => {
    const size = [1000, 800] as const
    expect(placeBetween([100, 200], [300.4, 260.6], size)).toEqual({ left: 100, top: 200, right: 300, bottom: 261 })
    expect(placeBetween([300, 260], [100, 200], size)).toEqual({ left: 100, top: 200, right: 300, bottom: 260 })
    // From beside it, over its foot: the whole strip.
    expect(placeBetween([-40, 700], [1200, 900], size)).toEqual({ left: 0, top: 700, right: 1000, bottom: 800 })
  })
  it('a press that did not move, or a line beside the photo, is nothing', () => {
    expect([placeBetween([50, 50], [52, 51], [1000, 800]), placeBetween([10, 10], [500, 12], [1000, 800]), placeBetween([-50, 0], [-10, 800], [1000, 800])]).toEqual([null, null, null])
  })
  it('the size after each step: a turn lays it on its side, a crop is what was kept', () => {
    expect([sizeAfter([400, 300], []), sizeAfter([400, 300], [{ do: 'turn' }]), sizeAfter([400, 300], [{ do: 'cover', at: AT }, { do: 'turn' }, { do: 'crop', at: { left: 10, top: 20, right: 110, bottom: 320 } }])])
      .toEqual([[400, 300], [300, 400], [100, 300]])
  })
  it('only the place and what stands just outside it is read of the photo', () => {
    expect([roundIt(AT, [240, 200]), roundIt({ left: 0, top: 0, right: 50, bottom: 40 }, [240, 200])]).toEqual([{ left: 14, top: 144, right: 226, bottom: 196 }, { left: 0, top: 0, right: 56, bottom: 46 }])
  })
})

describe('a place is covered', () => {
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
    let other = 0
    for (let y = 0; y < now.height; y++) for (let x = 0; x < now.width; x++) if (!inside(x, y, AT) && String(px(now, x, y)) !== String(px(was, x, y))) other++
    expect(other).toBe(0)
  })
  it('a strip along the photo’s foot, a corner, a whole side: from the sides there are', () => {
    for (const place of [{ left: 0, top: 160, right: 240, bottom: 200 }, { left: 0, top: 0, right: 60, bottom: 50 }, { left: 180, top: 0, right: 240, bottom: 200 }]) {
      const p = drawn(240, 200, (x, y) => (inside(x, y, place) ? [0, 0, 0] : [x, y, 100]))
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
