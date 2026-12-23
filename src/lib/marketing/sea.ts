// The gradient behind Marketing's Calendar, moving like water — InHub's js/sea.js, its sums unchanged. A tiny picture that
// the browser stretches and smooths. The colours are the --mk-gl-water-* tokens (globals.css), handed in. Pure.

export type Rgb = readonly [number, number, number]
export interface Water { base: Rgb; a: Rgb; b: Rgb }

/** Six pools of colour drifting about their places: which water, how much of it on a crest, where, its own rhythm. */
const POOLS = [
  { of: 'a', k: 0.5, x: 0.06, y: 0.92, p: 0 }, { of: 'a', k: 0.5, x: 0.54, y: 0.78, p: 1.7 }, { of: 'b', k: 0.44, x: 0.98, y: 0.86, p: 3.9 },
  { of: 'b', k: 0.44, x: 0.1, y: 0.2, p: 5.1 }, { of: 'a', k: 0.5, x: 0.56, y: 0.1, p: 2.6 }, { of: 'a', k: 0.5, x: 0.96, y: 0.24, p: 0.8 },
] as const

const crest = (a: number) => Math.sin(a + 0.45 * Math.sin(a))

/** One picture of the water at `t` seconds, W × H, into `px` (RGBA). x, y, w, h: where the panel is, in steps of 1000 px,
 * so a swell is the same size everywhere. */
export function paintSea(px: Uint8ClampedArray, W: number, H: number, box: { x: number; y: number; w: number; h: number }, t: number, water: Water): void {
  const pools = POOLS.map(o => ({ c: water[o.of], k: o.k, x: o.x + 0.17 * Math.sin(0.33 * t + o.p), y: o.y + 0.13 * Math.sin(0.27 * t + 1.7 * o.p) }))
  for (let j = 0, n = 0; j < H; j++) {
    for (let i = 0; i < W; i++, n += 4) {
      const u = i / (W - 1)
      const v = j / (H - 1)
      const x = box.x + u * box.w
      const y = box.y + v * box.h
      const long = crest(11.5 * y + 1.8 * x + 1.2 * Math.sin(2.9 * x + 0.35 * t) - 1.2 * t)
      const short = crest(20 * y - 3.6 * x + 0.9 * Math.sin(5.1 * x - 0.4 * t) - 1.9 * t + 1)
      const lift = 0.5 + 0.5 * (0.74 * long + 0.26 * short)
      let r = 0, g = 0, b = 0, a = 0, all = 0
      for (const o of pools) {
        const dx = u - o.x
        const dy = v - o.y
        const k = Math.exp(-20 * (dx * dx + dy * dy))
        r += o.c[0] * k; g += o.c[1] * k; b += o.c[2] * k; a += o.k * k; all += k
      }
      const k = (a / all) * (0.14 + 0.86 * lift)
      px[n] = water.base[0] + (r / all - water.base[0]) * k
      px[n + 1] = water.base[1] + (g / all - water.base[1]) * k
      px[n + 2] = water.base[2] + (b / all - water.base[2]) * k
      px[n + 3] = 255
    }
  }
}

/** "134 212 224" → its channels; anything else → null. */
export function channels(v: string): Rgb | null {
  const n = v.trim().split(/\s+/).map(Number)
  return n.length === 3 && n.every(x => x >= 0 && x <= 255) ? [n[0], n[1], n[2]] : null
}
