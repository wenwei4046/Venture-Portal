import { CELL, TALL, at as cellAt, type Figure } from '../buddy/figure'
import type { BuddyKind } from '../buddy/rules'
import { CUPS, DYES, SHEET, pieceOf, type CupKind, type SheetKey } from './catalogue'
import { STEP, thingOf, type HomeModel, type Place } from './room'
import { level, type Size } from './size'

// Where every piece of a room is drawn (Marketing View v2, note 03): its picture on the sheet, the part of it that can be
// pressed, what of it stands in front of whoever is in it, and what a window, a frame, a clock, a shelf and a record player
// carry. Numbers in, styles out; the room, the tray's small pictures and the photo for the chat all read it. Pure.

export type Style = Record<string, string | number>
const px = (v: number) => `${v.toFixed(1)}px`

/** A picture: where it is on its sheet (px), its left and top from the piece's foot and its size (units). */
export interface Shot { sheet: string | null; wide: number; at: readonly number[]; l: number; t: number; w: number; h: number }
/** The part that can be pressed, in units from its foot. */
interface Face { hl: number; ht: number; hw: number; hh: number }

export function kitShot(k: SheetKey): Shot & Face {
  const [x, y, w, h, l, t, hl, ht, hw, hh] = SHEET.at[k]
  return { sheet: null, wide: SHEET.w, at: [x, y, w, h], l, t, w: w / SHEET.unit, h: h / SHEET.unit, hl, ht, hw, hh }
}
/** A model from the side it is turned to, as large as it was made. */
export function modelShot(m: HomeModel, t: Place | undefined, spin = 0): Shot & Face {
  const c = STEP ** (t?.[3] ?? 0)
  const { at, box } = m.shots.sides[(((spin + (t?.[2] ?? 0)) % 8) + 8) % 8]
  const [l, up, w, h] = box.map(v => v * c)
  return { sheet: m.sheet, wide: m.shots.w, at, l, t: up, w, h, hl: l + Math.min(0.3, w / 4), ht: up, hw: Math.max(0.6, w - Math.min(0.6, w / 2)), hh: Math.max(0.5, h - 0.1) }
}
/** Its part of the sheet, `u` px to a unit. */
export function sheetAt(s: Shot, u: number): Style {
  const f = (s.w * u) / s.at[2]
  return { backgroundSize: `${(s.wide * f).toFixed(2)}px auto`, backgroundPosition: `${(-s.at[0] * f).toFixed(2)}px ${(-s.at[1] * f).toFixed(2)}px` }
}
/** A piece in a small box: the tray, the dock, a trophy on its card. */
export function smallShot(s: Shot, w: number, h: number): Style {
  const f = Math.min(w / s.at[2], h / s.at[3])
  return { width: px(s.at[2] * f), height: px(s.at[3] * f), ...sheetAt(s, (s.at[2] * f) / s.w) }
}

export interface Drawn {
  k: string
  /** What of it is pressed, and its picture in there. */
  box: Style
  pic: Style
  sheet: string | null
  /** What stands before whoever is in it. */
  fore: Style | null
  /** The sky behind a window's bars, the picture in the frame, the clock's hands, the record that turns. */
  sky: Style | null
  art: Style | null
  hands: Style | null
  disc: Style | null
  cups: { k: CupKind; won: boolean; at: Style }[]
  /** Its foot, in px from the room's middle and top. */
  x: number
  y: number
  /** Where a tool over it hangs. */
  head: number
}
export interface Look { spin?: number; lifted?: boolean; won: ReadonlySet<CupKind> }
/** One piece of a room, on the screen. Null for one that is not there, or a model nobody knows any more. */
export function drawPiece(k: string, r: { has: Record<string, Place> }, models: readonly HomeModel[], z: Size, o: Look): Drawn | null {
  const t = r.has[k]
  const d = t && thingOf(k, r, models)
  if (!d) return null
  const { u, yf, K, deep, low } = z
  const m = d.model
  const q = m ? modelShot(m, t, o.spin) : kitShot(k as SheetKey)
  // A piece of the studio is mirrored, a model shows its next side.
  const flip = !m && !!t[2]
  const hl = flip ? -(q.hl + q.hw) : q.hl
  const x = t[0] * u
  const y = d.wall ? yf - (t[1] - low) * u : yf + t[1] * deep * K
  const lvl = o.lifted ? 4200 : d.wall ? 2 : d.flat ? 4 + Math.round(t[1] * 10) : level(t[1] * deep, z)
  const turned: Style = { ...(flip ? { transform: 'scaleX(-1)' } : {}), ...(!m && d.dyes && t[3] ? { filter: DYES[t[3]] ?? '' } : {}) }
  const size = (s: Shot): Style => ({ width: px(s.w * u), height: px(s.h * u), ...sheetAt(s, u) })
  const inside = (l: number, top: number, w: number, h: number): Style => ({ left: px((l - hl) * u), top: px((q.ht - top) * u), width: px(w * u), height: px(h * u) })
  const f = d.fore ? kitShot(d.fore) : null
  return {
    k, x, y, head: y - q.ht * u, sheet: m ? m.sheet : null,
    box: { left: px(x + hl * u), top: px(y - q.ht * u), width: px(q.hw * u), height: px(q.hh * u), zIndex: lvl },
    pic: { left: px(((flip ? -(q.l + q.w) : q.l) - hl) * u), top: px((q.ht - q.t) * u), ...size(q), ...turned },
    fore: f && { left: px(x + (flip ? -(f.l + f.w) : f.l) * u), top: px(y - f.t * u), ...size(f), ...turned, zIndex: lvl + 3 },
    sky: k === 'window' ? inside(-2.2, 2.15, 4.4, 4.3) : null,
    art: k === 'frame' ? inside(-1.76, 1.36, 3.52, 2.72) : null,
    hands: k === 'clock' ? { left: px(-hl * u), top: px(q.ht * u), '--u': px(u) } : null,
    disc: k === 'music' ? inside((flip ? 0.78 : -0.78) - 0.56, 2.03, 1.12, 0.34) : null,
    cups: k !== 'ledge' ? [] : CUPS.map(([c], i) => {
      const s = kitShot(c)
      return { k: c, won: o.won.has(c), at: { left: px((-2.9 + i * 1.16 + s.l - hl) * u), top: px((q.ht - 0.06 - s.t) * u), ...size(s) } }
    }),
  }
}

/** A figure's own size, and its picture in it, `u` px to a unit. */
export const petBox = (k: BuddyKind, u: number): Style => ({ width: px(1.9 * u), height: px(TALL[k] * u) })
export const petPic = (u: number): Style => {
  const w = (u * CELL.w) / CELL.unit
  return { width: px(w), height: px((u * CELL.h) / CELL.unit), bottom: px(-CELL.low * u), backgroundSize: `${px(w * CELL.row)} auto` }
}
/** One picture of it, still: a sticker, the arcade. `w` px wide. */
export function stillPic(i: number, w: number, crop = 1): Style {
  const h = (w * CELL.h) / CELL.w
  return {
    width: px(w), height: px(h * crop), backgroundSize: `${px(w * CELL.row)} auto`,
    backgroundPosition: `${px(-(i % CELL.row) * w)} ${px(-Math.floor(i / CELL.row) * h - (h * (1 - crop) * 3) / 5)}`,
  }
}
/** This moment's picture of a figure, as the loop writes it straight into its element. */
export function posed(f: Figure, clock: number, u: number): { at: string; turn: string } {
  const { i, sx, sy } = f.look(clock)
  return { at: cellAt(i, u), turn: `rotate(${f.tilt.toFixed(1)}deg) scale(${sx.toFixed(4)},${sy.toFixed(4)})` }
}

/** The light a window throws on the floor. */
export const sunAt = (r: { has: Record<string, Place> }, { u, yf, K, deep }: Size): Style | null =>
  r.has.window ? { left: px((r.has.window[0] + 0.4) * u), top: px(yf + deep * K * 0.2), width: px(5.4 * u), height: px(deep * K * 0.5) } : null
/** Night: where the lamp keeps it light. */
export function duskAt(r: { has: Record<string, Place> }, { u, yf, K, deep, mid }: Size): Style {
  const l = r.has.lamp
  return { '--lx': px(mid + (l ? l[0] : 0) * u), '--ly': px(l ? yf + l[1] * deep * K - 4.1 * u : yf - 6 * u), '--lr': px((l ? 9 : 5) * u) }
}

/** What a piece is asked to do, in a word. */
export function verb(k: string, o: { mine: boolean; music: boolean; dark: boolean }): string {
  const seat = pieceOf(k)?.seats
  if (seat) return seat[0][3] ? 'Nap' : 'Sit'
  const words: Record<string, string> = {
    slide: 'Slide', music: o.music ? 'Stop the music' : 'Play', lamp: o.dark ? 'Lights on' : 'Lights off', cam: 'Take a photo', game: 'Play', frame: o.mine ? 'Draw' : 'Look', ledge: 'Trophies',
  }
  return words[k] ?? ''
}
