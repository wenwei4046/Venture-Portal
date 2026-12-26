// How large a room is drawn (Marketing View v2, note 03; the prototype's `size()`): one unit on the screen, where the floor
// begins and how deep it is. What stands there is laid out on 23 units beside the chat, which hangs on the wall; the floor
// goes on under it. On a low wall what hangs there comes down a little. With the chat folded everything moves to the middle
// and nothing grows. On a phone the room is wider than the screen and is slid. Pure.

export interface Size {
  W: number
  H: number
  phone: boolean
  /** Too narrow for the chat beside the room. */
  tight: boolean
  /** Where the wall can hold something, under the bar. */
  top: number
  /** One unit, in px. */
  u: number
  /** Where the floor begins, in px. */
  yf: number
  /** One unit into the room, in px: seen from a little above. */
  K: number
  /** How much what hangs comes down, in units. */
  low: number
  /** How deep the floor is, in units. */
  deep: number
  /** How wide the room is, and its middle, in px; its left and right end, in units from there. */
  wide: number
  mid: number
  lo: number
  hi: number
  /** The chat hangs at the right. */
  aside: boolean
}
/** Into the room, seen from .3 rad above. */
export const TILT = 0.2955
/** Up in the room, seen from there. */
export const LIFT = 0.955
export const CHAT_SIDE = 304
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export function sizeOf(width: number, height: number, chat: boolean): Size {
  const W = width || 1180
  const H = height || 760
  const phone = W < 700
  const tight = !phone && W < 880
  const side = phone || tight ? 0 : CHAT_SIDE
  const u = phone ? lim(H / 21, 28, 36) : lim(Math.min((W - side) / 23, H / 16), 26, 62)
  const yf = Math.round(H * 0.59)
  const K = TILT * u
  const aside = !!side && chat
  const wide = phone ? 23 * u : W
  const mid = phone ? wide / 2 : (W - (aside ? side : 0)) / 2
  const top = phone ? 116 : 70
  return { W, H, phone, tight, top, u, yf, K, low: lim(10.6 - (yf - top) / u, 0, 3), deep: (H - yf - (phone ? 84 : 86)) / K, wide, mid, lo: -mid / u, hi: (wide - mid) / u, aside }
}
/** The same room as a small still: the photo for the chat, the phone app. */
export function stillSize(W: number, H = Math.round(W * 0.72)): Size {
  const u = W / 23
  const yf = H * 0.62
  const K = TILT * u
  return { W, H, phone: false, tight: false, top: 0, u, yf, K, low: 0, deep: (H - yf) / K, wide: W, mid: W / 2, lo: -11.5, hi: 11.5, aside: false }
}
/** Which of two things on the floor is drawn over the other: the one farther into the room. */
export const level = (d: number, z: Size) => 20 + Math.round(d * z.K) * 4
/** Something `up` units over the floor at (x, d), in px from the room's middle. */
export const spot = (x: number, d: number, up: number, z: Size): [number, number] => [x * z.u, z.yf + d * z.K - up * z.u]
