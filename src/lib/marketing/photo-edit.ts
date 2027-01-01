// A driver's photo put right by hand before it is put in use (2027-01-01 — Loo: "给 marketing 他们自己手动按 use 之前，他们可以按 edit 那个照片，这样就不需要 AI 那边确认"): a place on it covered — an
// address, a map —, cut down to a part of it, turned. Each step is kept in the pixels of the photo as it stood then, so that the last one can be taken back. Pure.

/** In pixels from the photo's top left corner; `right` and `bottom` are the first that are not in it. */
export interface Place { left: number; top: number; right: number; bottom: number }
export type Step = { do: 'cover' | 'crop'; at: Place } | { do: 'turn' }

/** The photo's size after these, one after the other; a turn is a quarter, clockwise. */
export const sizeAfter = (size: readonly [number, number], steps: readonly Step[]) =>
  steps.reduce<readonly [number, number]>(([w, h], s) => (s.do === 'turn' ? [h, w] : s.do === 'crop' ? [s.at.right - s.at.left, s.at.bottom - s.at.top] : [w, h]), size)

/** What was drawn from one point to another, as far as it lies on the photo. Null: a press that did not move, which means nothing. */
export function placeBetween([ax, ay]: readonly [number, number], [bx, by]: readonly [number, number], [w, h]: readonly [number, number]): Place | null {
  const on = (v: number, most: number) => Math.round(Math.max(0, Math.min(most, v)))
  const p: Place = { left: on(Math.min(ax, bx), w), top: on(Math.min(ay, by), h), right: on(Math.max(ax, bx), w), bottom: on(Math.max(ay, by), h) }
  const least = Math.max(4, Math.round(Math.max(w, h) * 0.008))
  return p.right - p.left < least || p.bottom - p.top < least ? null : p
}

// ── Covered ─────────────────────────────────────────────────────────────────

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
/** So many pixels outside a side say its colour. */
const DEEP = 6
/** What has to be read of the photo for it: the place, and what stands just outside it. */
export const roundIt = (p: Place, [w, h]: readonly [number, number]): Place =>
  ({ left: Math.max(0, p.left - DEEP), top: Math.max(0, p.top - DEEP), right: Math.min(w, p.right + DEEP), bottom: Math.min(h, p.bottom + DEEP) })

/** The colours along one side of a place, just outside it: the sum of those before each, so that the mean of any run of them is one step. */
function sideOf({ data, width }: Pixels, length: number, at: (i: number, out: number) => readonly [x: number, y: number], rows: number) {
  const sums = new Float64Array((length + 1) * 3)
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < 3; c++) {
      let n = 0
      for (let out = 0; out < rows; out++) { const [x, y] = at(i, out); n += data[(y * width + x) * 4 + c] }
      sums[(i + 1) * 3 + c] = sums[i * 3 + c] + n / rows
    }
  }
  return (i: number, wide: number, c: number) => {
    const from = Math.max(0, Math.round(i - wide)), to = Math.min(length, Math.round(i + wide) + 1)
    return (sums[to * 3 + c] - sums[from * 3 + c]) / (to - from)
  }
}

/** Paints one place over: every pixel the mix of the colours outside its four sides, the nearer the more — and the further in, the wider the run of them, so that they run
 * into each other. Nothing of what stood there is used for it: no letter can be read out of what is left, however it is looked at. A side that is the photo's own edge has no
 * colours. */
export function cover(p: Pixels, place: Place): void {
  const { left, top, right, bottom } = place
  const [w, h] = [right - left, bottom - top]
  if (w <= 0 || h <= 0) return
  const sides = [
    { rows: Math.min(DEEP, top), length: w, at: (i: number, out: number) => [left + i, top - 1 - out] as const, far: (_: number, y: number) => y + 1, along: (x: number) => x },
    { rows: Math.min(DEEP, p.height - bottom), length: w, at: (i: number, out: number) => [left + i, bottom + out] as const, far: (_: number, y: number) => h - y, along: (x: number) => x },
    { rows: Math.min(DEEP, left), length: h, at: (i: number, out: number) => [left - 1 - out, top + i] as const, far: (x: number) => x + 1, along: (_: number, y: number) => y },
    { rows: Math.min(DEEP, p.width - right), length: h, at: (i: number, out: number) => [right + out, top + i] as const, far: (x: number) => w - x, along: (_: number, y: number) => y },
  ].filter(s => s.rows > 0).map(s => ({ ...s, mean: sideOf(p, s.length, s.at, s.rows) }))
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = ((top + y) * p.width + left + x) * 4
      let all = 0
      const colour = [0, 0, 0]
      for (const s of sides) {
        const far = s.far(x, y), much = 1 / (far * far)
        all += much
        for (let c = 0; c < 3; c++) colour[c] += much * s.mean(s.along(x, y), 4 + far * 0.6, c)
      }
      // The whole photo: nothing stands around it.
      for (let c = 0; c < 3; c++) p.data[at + c] = all ? Math.round(colour[c] / all) : 128
      p.data[at + 3] = 255
    }
  }
}
