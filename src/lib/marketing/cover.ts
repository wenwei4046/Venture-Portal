// What a camera app printed on a photo — an address, a map, where it was taken —, covered on the version customers see (2027-01-01; Loo: "照片上印着的地址、地图和 GPS，做给顾客看的版本时
// 自动盖掉"). Each place is painted over with the colours that stand around it. Nothing of what stood there is used for it: no letter can be read out of what is left, however
// it is looked at. Pure.

/** In pixels from the photo's top left corner; `right` and `bottom` are the first that are not in it. */
export interface Place { left: number; top: number; right: number; bottom: number }
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/** The longest side of what customers see. */
const MOST = 2000
/** An AI is shown a picture as it is up to so many squares of 28 px (Claude 4.7 and later); a larger one is made smaller first, and the places it names are those of the smaller
 * one. What customers see is never larger: a place is where the AI says it is. */
const SQUARES = 4784
export function shownSize(w: number, h: number): readonly [number, number] {
  let k = Math.min(1, MOST / Math.max(w, h))
  const size = () => [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] as const
  while (Math.ceil(size()[0] / 28) * Math.ceil(size()[1] / 28) > SQUARES) k *= 0.995
  return size()
}

const meet = (a: Place, b: Place) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom
/** The places to paint: each a little larger than it was named, for a letter may stand out of it; those that meet are one. */
export function placesToCover(found: readonly Place[], w: number, h: number): Place[] {
  const more = Math.max(6, Math.round(Math.max(w, h) * 0.01))
  const out: Place[] = []
  for (const f of found) {
    let p: Place = { left: Math.max(0, Math.floor(f.left) - more), top: Math.max(0, Math.floor(f.top) - more), right: Math.min(w, Math.ceil(f.right) + more), bottom: Math.min(h, Math.ceil(f.bottom) + more) }
    if (p.right <= p.left || p.bottom <= p.top) continue
    for (let i = out.findIndex(x => meet(x, p)); i >= 0; i = out.findIndex(x => meet(x, p))) {
      const [x] = out.splice(i, 1)
      p = { left: Math.min(x.left, p.left), top: Math.min(x.top, p.top), right: Math.max(x.right, p.right), bottom: Math.max(x.bottom, p.bottom) }
    }
    out.push(p)
  }
  return out
}
/** How much of the photo they are, 0 to 1. */
export const shareOf = (places: readonly Place[], w: number, h: number) => places.reduce((n, p) => n + (p.right - p.left) * (p.bottom - p.top), 0) / (w * h)

/** So many pixels outside a side say its colour. */
const DEEP = 6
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
 * into each other. A side that is the photo's own edge has none. */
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
