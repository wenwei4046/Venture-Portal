import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { dropSketch, keepSketch, sketchLeft, type Sketch } from './sketch'

// 2026-12-27 — a picture half drawn, kept in this browser until it hangs (Marketing View v2, note 03): another page looked at
// meanwhile, or this one loaded again, lost every stroke of it.

const drawn: Sketch = { src: '/buddies/art-hills.webp', log: [{ c: 'rgb(1, 2, 3)', w: 20, p: [[10.123, 20.456], [30, 40.06]] }] }
beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('is there again, stroke by stroke — a person each, until it is dropped', () => {
  keepSketch('mei', 'hills', drawn)
  expect(sketchLeft('mei', 'hills')).toEqual({ src: drawn.src, log: [{ c: 'rgb(1, 2, 3)', w: 20, p: [[10.1, 20.5], [30, 40.1]] }] })
  expect(sketchLeft('ali', 'hills')).toBeNull()
  dropSketch('mei')
  expect(sketchLeft('mei', 'hills')).toBeNull()
})
it('is gone once another picture hangs there, and once nothing is left of it', () => {
  keepSketch('mei', 'hills', drawn)
  expect(sketchLeft('mei', 'space/a/picture.webp')).toBeNull()
  keepSketch('mei', 'hills', { src: null, log: [] })
  expect([sketchLeft('mei', 'hills'), localStorage.length]).toEqual([null, 0])
})
it('is nothing when the browser holds something else, or holds nothing at all', () => {
  for (const bad of ['{', 'null', '7', '{"of":"hills"}', '{"of":"hills","src":3,"log":[{"c":"red","w":1,"p":[[1,2]]}]}', '{"of":"hills","src":null,"log":[{"c":"red","w":1,"p":[["1",2]]}]}', '{"of":"hills","src":null,"log":[{"c":"red","w":1,"p":[]}]}']) {
    localStorage.setItem('mkt-home-sketch:mei', bad)
    expect(sketchLeft('mei', 'hills'), bad).toBeNull()
  }
  const no = () => { throw new Error('refused') }
  vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no })
  expect(() => { keepSketch('mei', 'hills', drawn); dropSketch('mei') }).not.toThrow()
  expect(sketchLeft('mei', 'hills')).toBeNull()
  vi.unstubAllGlobals()
})
