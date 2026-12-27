// A buddy as a picture (Marketing View v2, 2026-12-27 — notes 03 and 04): on their page in Settings and in the house they are
// drawn from a sheet of pictures taken of each one's own 3D figure (public/buddies/sheets, made by the handoff's 3d/), not
// by the engine of the corner — the park has everybody at once. Here: what is on a sheet, which movement answers what, and
// one figure's own body — its breath, its blink, a hop, what it does next. Where it stands is the page's. Pure.

import type { BuddyKind } from './rules'

/** A sheet: twelve pictures in a row, 224 × 264 each, 69 px to one unit; its foot a little above the picture's edge. */
export const CELL = { w: 224, h: 264, unit: 69, row: 12, low: 0.2 } as const
export const sheetOf = (k: BuddyKind) => `/buddies/sheets/${k}.webp`
/** One picture of it standing, 264 × 264 at 87.3 px to a unit, ~10 KB: for where it does nothing else (a sheet is 0.5–0.8 MB). */
export const SMALL = { px: 264, unit: 87.3, low: 3 / 87.3 } as const
export const smallOf = (k: BuddyKind) => `/buddies/${k}.webp`
/** How tall each is, in units. */
export const TALL: Record<BuddyKind, number> = {
  rat: 2.6, ox: 2.5, tiger: 2.4, rabbit: 2.86, dragon: 2.62, snake: 2.6, horse: 2.8, goat: 2.5, monkey: 2.6, rooster: 2.8, dog: 2.5, pig: 2.7,
}
/** How fast each walks, in units a second. */
export const PACE: Record<BuddyKind, number> = {
  rat: 2.44, ox: 1.11, tiger: 2.56, rabbit: 1.28, dragon: 1.5, snake: 1.67, horse: 3.22, goat: 1.17, monkey: 2.17, rooster: 2.22, dog: 2.72, pig: 1.61,
}

/** Where a movement begins on the sheet, how many pictures, how many a second (0: by the way walked), and their order. */
type Reel = readonly [from: number, n: number, fps: number, order?: readonly number[]]
const ACTS = {
  idle: [0, 3, 0],
  look: [3, 10, 10, [0, 1, 2, 3, 4, 4, 4, 3, 2, 1, 0, 5, 6, 7, 8, 9, 9, 9, 8, 7, 6, 5, 0]],
  wave: [13, 8, 10, [0, 1, 2, 3, 4, 5, 6, 7, 3, 4, 5, 6, 7, 3, 4, 5, 6, 7, 2, 1, 0]],
  cheer: [21, 8, 12, [0, 1, 2, 3, 4, 5, 6, 7, 2, 3, 4, 5, 6, 7, 2, 3, 4, 5, 6, 7, 1, 0]],
  giggle: [29, 4, 16, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0]],
  nod: [33, 5, 11, [0, 1, 2, 3, 4, 0, 1, 2, 3, 4]],
  stretch: [38, 6, 9, [0, 1, 2, 3, 4, 5, 5, 5, 4, 3, 2, 1, 0]],
  sip: [44, 8, 8, [0, 1, 2, 3, 4, 5, 6, 7, 4, 5, 6, 7, 4, 5, 6, 7, 3, 2, 1, 0]],
  eat: [52, 4, 11],
  walk: [56, 10, 0],
  run: [66, 8, 0],
  held: [74, 4, 13],
  up: [78, 3, 16],
  chute: [81, 6, 5],
  face: [87, 7, 0],
  nap: [94, 1, 0],
} as const satisfies Record<string, Reel>
const times = (n: number, by = 1) => Array.from({ length: by }, () => Array.from({ length: n }, (_, i) => i)).flat()
/** What each does as nobody else does it. */
const OWNS: Record<BuddyKind, Reel> = {
  rat: [95, 16, 14.5, times(16)], ox: [95, 20, 10, times(20)], tiger: [95, 8, 10.2, times(8, 2)], rabbit: [95, 8, 11.5, times(8, 4)],
  dragon: [95, 12, 9.5, times(12, 3)], snake: [95, 10, 10.2, times(10, 2)], horse: [95, 5, 19.1, times(5, 7)], goat: [95, 20, 10, times(20)],
  monkey: [95, 18, 7.5, times(18)], rooster: [95, 18, 9, times(18)], dog: [95, 8, 13.4, times(8, 3)], pig: [95, 14, 12.2, times(14)],
}
export type ActName = keyof typeof ACTS | 'own'
export const reelOf = (k: BuddyKind, a: ActName): Reel => (a === 'own' ? OWNS[k] : ACTS[a])

/** What everybody does when something happens, and what some do instead. `hop:1` — a jump with face 1; `face:3:1.4` — face 3
 * for 1.4 seconds; `eat:0:3` — for three. */
const DOES: Record<string, readonly string[]> = {
  hi: ['wave'], poke: ['giggle'], land: ['face:0:1'], wake: ['hop:5'], love: ['hop:1', 'own'], eat: ['hop:0'], envy: ['face:3:1.4'], chat: ['own'],
  nod: ['nod', 'hop:0'], glad: ['cheer'], done: ['own', 'cheer'], noted: ['nod', 'hop:0'],
  'care-water': ['sip'], 'care-walk': ['hop:0', 'wave'], 'care-far': ['look'], 'care-eyes': ['stretch'], 'care-stretch': ['stretch', 'stretch'],
  'care-wrist': ['wave'], 'care-lunch': ['eat:0:3'], 'care-breath': ['stretch'], 'care-home': ['wave', 'hop:0'],
}
const MINE: Partial<Record<BuddyKind, Record<string, readonly string[]>>> = {
  rabbit: { done: ['cheer'] },
  dragon: { hi: ['nod'], done: ['nod', 'hop:2'], glad: ['nod', 'hop:2'], poke: ['face:2:1'] },
  snake: { hi: ['nod'], done: ['own'], poke: ['own'] },
  tiger: { hi: ['own'], done: ['own', 'hop:2'], glad: ['own', 'hop:2'], poke: ['face:4:.7', 'giggle'] },
  rooster: { hi: ['own'], wake: ['own'], poke: ['face:4:.7', 'giggle'] },
  ox: { hi: ['own'] },
  goat: { hi: ['own'], done: ['own'] },
  monkey: { hi: ['own'], done: ['own'], glad: ['own'] },
  dog: { hi: ['own'], poke: ['own'] },
  horse: { hi: ['own', 'wave'], poke: ['own'] },
}
export const answers = (k: BuddyKind, e: string): readonly string[] => MINE[k]?.[e] ?? DOES[e] ?? []

export interface Act {
  a: ActName
  /** Seconds into it. */
  t: number
  /** Which face, and for how long when it says so. */
  f: number
  d: number
}
/** The pull back down, in units a second a second. */
const DROP = 21

/** One figure's own body. */
export class Figure {
  act: Act = { a: 'idle', t: 0, f: 0, d: 0 }
  /** What it does next. */
  queue: string[] = []
  /** Squashed or stretched, and how high it is in a hop. */
  sq = 0
  vsq = 0
  j = 0
  vj = 0
  /** The way walked, for its feet; which side it looks to; leaning. */
  step = 0
  face: 1 | -1 = 1
  tilt = 0
  nap = false
  blink: number
  constructor(readonly kind: BuddyKind, clock: number, private readonly rand: () => number = Math.random) {
    this.blink = clock + 1 + rand() * 3
  }
  between(a: number, b: number) {
    return a + this.rand() * (b - a)
  }
  stand() {
    this.act = { a: 'idle', t: 0, f: 0, d: 0 }
  }
  begin(what: string) {
    const [a, f, d] = what.split(':')
    const hop = a === 'hop'
    this.act = { a: hop ? 'face' : (a as ActName), f: Number(f) || 0, d: Number(d) || (hop ? 0.6 : 0), t: 0 }
    if (hop) {
      this.vj = 5.4
      this.vsq += 2.4
    }
  }
  /** How long what it does now takes. */
  long() {
    const [, n, fps, order] = reelOf(this.kind, this.act.a)
    return this.act.d || (order ? order.length : n) / (fps || 10)
  }
  /** Still at something it began: anything but standing and walking. */
  busy() {
    return !['idle', 'walk', 'run', 'nap'].includes(this.act.a)
  }
  /** Nothing moves about it but its breath: every third picture is enough. */
  calm() {
    return ['idle', 'nap'].includes(this.act.a) && !this.j && !this.vj && Math.abs(this.vsq) <= 0.02
  }
  /** Its body springs back. */
  spring(dt: number) {
    this.act.t += dt
    this.vsq += (-190 * this.sq - 13 * this.vsq) * dt
    this.sq = Math.max(-0.3, Math.min(0.3, this.sq + this.vsq * dt))
  }
  /** In the air; true while it is. `fell`: let go of from a height, it bounces once. */
  fall(dt: number, fell = false): boolean {
    if (!(this.j > 0 || this.vj)) return false
    this.vj -= DROP * dt
    this.j += this.vj * dt
    if (this.j > 0) return true
    const hard = -this.vj
    this.j = 0
    this.vsq -= Math.min(6, hard * 0.42)
    this.vj = fell && hard > 7 ? hard * 0.32 : 0
    return this.vj > 0
  }
  /** Which picture of the sheet, and how it stands: wide, high, and tilted. */
  look(clock: number): { i: number; sx: number; sy: number } {
    const { a, t, f } = this.act
    const [from, n, fps, order] = reelOf(this.kind, a)
    let i = from
    if (a === 'walk' || a === 'run') i += Math.floor((this.step / ((a === 'run' ? 26 : 13) * Math.PI * 2)) * n) % n
    else if (a === 'face') i += f
    else if (a === 'idle') {
      if (clock > this.blink + 0.2) this.blink = clock + this.between(1.8, 5)
      else if (clock > this.blink) i += clock - this.blink > 0.05 && clock - this.blink < 0.15 ? 2 : 1
    } else if (fps) {
      const k = Math.floor(t * fps)
      i += order ? order[Math.min(k, order.length - 1)] : k % n
    }
    const air = a === 'nap' ? Math.sin(clock * 1.8) * 0.025 : a === 'idle' ? Math.sin(clock * 2.3 + TALL[this.kind] * 9) * 0.009 : 0
    const q = this.sq + air
    return { i, sx: (a === 'walk' || a === 'run' ? this.face : 1) * (1 - q * 0.5), sy: 1 + q }
  }
}

/** A picture of a sheet as CSS, `u` px to a unit. */
export const at = (i: number, u: number) => {
  const w = (u * CELL.w) / CELL.unit
  const h = (u * CELL.h) / CELL.unit
  return `${(-(i % CELL.row) * w).toFixed(2)}px ${(-Math.floor(i / CELL.row) * h).toFixed(2)}px`
}
/** The faces, four in a row (public/buddies/faces.webp). */
const FACES: readonly BuddyKind[] = ['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig']
export const faceAt = (k: BuddyKind) => {
  const i = FACES.indexOf(k)
  return `${((i % 4) / 3) * 100}% ${(Math.floor(i / 4) / 2) * 100}%`
}
