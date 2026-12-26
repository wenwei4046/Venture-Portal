import { describe, expect, it } from 'vitest'
import { channels, paintSea } from './sea'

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
