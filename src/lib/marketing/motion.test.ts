import { afterEach, describe, expect, it, vi } from 'vitest'
import { advance, fold, settled, spring, type Vals } from './motion'
import { channels, paintSea } from './sea'

const run = (bounce: number) => {
  const q = { x: { p: 0, v: 0, t: 100 } }
  let top = 0
  let steps = 0
  while (!settled(q) && steps++ < 600) {
    advance(q, 1 / 60, 0.35, bounce)
    top = Math.max(top, q.x.p)
  }
  return { top, steps, at: q.x.p }
}
const less = (on: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: on }))

afterEach(() => vi.unstubAllGlobals())

describe('the springs', () => {
  it('arrive, and overshoot only when asked to bounce', () => {
    const smooth = run(0)
    expect(smooth.at).toBeCloseTo(100, 0)
    expect(smooth.top).toBeLessThanOrEqual(100.2)
    expect(smooth.steps).toBeLessThan(90)
    expect(run(0.3).top).toBeGreaterThan(102)
  })

  it('for somebody who asked for less motion, are there at once', () => {
    less(true)
    const seen: Vals[] = []
    const done = vi.fn()
    const sp = spring(v => seen.push(v))
    sp.jump({ x: 0 })
    sp.to({ x: 50 }, 0.4, 0.2, done)
    expect(seen.at(-1)).toEqual({ x: 50 })
    expect(done).toHaveBeenCalledOnce()
  })

  it('a line folded back in keeps no style of the fold', () => {
    less(true)
    const el = document.createElement('div')
    document.body.append(el)
    const gone = vi.fn()
    fold(el, true, gone)
    expect(gone).toHaveBeenCalledOnce()
    expect(el.style.opacity).toBe('0')
    fold(el, false)
    expect(el.style.height).toBe('')
    expect(el.style.opacity).toBe('')
  })
})

describe('the water', () => {
  it('paints every pixel, between its own colours', () => {
    const px = new Uint8ClampedArray(8 * 8 * 4)
    paintSea(px, 8, 8, { x: 0, y: 0, w: 1, h: 1 }, 20, { base: [250, 250, 250], a: [134, 212, 224], b: [246, 170, 204] })
    for (let i = 0; i < px.length; i += 4) {
      expect(px[i + 3]).toBe(255)
      expect(px[i]).toBeGreaterThanOrEqual(134)
      expect(px[i]).toBeLessThanOrEqual(250)
    }
  })

  it('reads a token’s channels, and nothing else', () => {
    expect(channels(' 134 212 224')).toEqual([134, 212, 224])
    expect(channels('')).toBeNull()
    expect(channels('#86D4E0')).toBeNull()
  })
})
