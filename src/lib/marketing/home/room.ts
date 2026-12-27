import { cleanSet, type BuddyKind } from '../buddy/rules'
import { calledName } from '../called'
import { ARTS, CUPS, FLOORS, GIVEN, PARK_HAS, PIECE_KINDS, WALLS, isPiece, pieceOf, type CupKind, type FloorKey, type Piece, type WallKey } from './catalogue'

// Whose home it is and what stands in it (Marketing View v2, note 03): everybody's homes as `mkt_homes()` hands them over (mig
// 20261227130000), a room's pieces moved, turned, coloured and put away, and what of it goes to the database — piece by
// piece, so two computers never put one's whole room over the other's. Pure.

/** Where a piece is: from the room's middle; how far from the wall (0–.92 of the floor's depth) or how high on it; turned
 * around (a model of one's own: which of its eight sides); its colour (a model: how much bigger or smaller). */
export type Place = readonly [x: number, at: number, turned: number, dye: number]
export interface Room {
  wall: WallKey
  floor: FloorKey
  /** One of the eight given, or one's own drawing (`space/<uuid>/…`). */
  art: string
  has: Record<string, Place>
}
/** A model of one's own: its pictures for everybody, its file for its owner. */
export interface HomeModel {
  id: string
  name: string
  sheet: string
  shots: Shots
  file: string | null
  size: number
}
/** Eight sides on one sheet, `w` × `h` px. A side: where on it, its left and top from its foot and its size in units, and half
 * its width and depth on the floor. */
export interface Shots {
  w: number
  h: number
  sides: readonly { at: readonly number[]; box: readonly number[]; foot: readonly number[] }[]
}
export type Cups = Record<CupKind, number>
export interface HomeOf {
  /** A colleague's staff id; one's own is ME. */
  id: string
  first: string
  /** Who lives there, the first of them its face. */
  who: BuddyKind[]
  names: Partial<Record<BuddyKind, string>>
  /** Whether they go out: switched off, they stay at home. */
  out: boolean
  room: Room
  models: HomeModel[]
  cups: Cups
  likes: number
  liked: boolean
}
export interface Homes {
  me: { staff: string | null; first: string; room: Room | null; cups: Cups; likes: number }
  models: HomeModel[]
  people: HomeOf[]
}
export const ME = 'me'
export const PARK = 'park'

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(num)
const count = (v: unknown) => (num(v) && v > 0 ? Math.floor(v) : 0)
const FILE = /^(space|mine)\/[0-9a-f-]{36}\/[^/]+$/
export const isDrawing = (art: string) => art.startsWith('space/')
export const modelKey = (id: string) => `m:${id}`
export const modelId = (k: string) => (k.startsWith('m:') ? k.slice(2) : null)

/** A room in the new shape; null for anything else — nothing kept, or the room of before 27 Dec 2026. */
export function roomOf(raw: unknown): Room | null {
  if (!isObject(raw) || !isObject(raw.has) || !Object.hasOwn(WALLS, String(raw.wall)) || !Object.hasOwn(FLOORS, String(raw.floor))) return null
  const has: Record<string, Place> = {}
  for (const [k, v] of Object.entries(raw.has)) {
    if (!(isPiece(k) && !pieceOf(k)?.out) && !/^m:[0-9a-f-]{36}$/.test(k)) continue
    if (Array.isArray(v) && num(v[0]) && num(v[1])) has[k] = [v[0], v[1], num(v[2]) ? v[2] : 0, num(v[3]) ? v[3] : 0]
  }
  const art = typeof raw.art === 'string' && ((ARTS as readonly string[]).includes(raw.art) || (isDrawing(raw.art) && FILE.test(raw.art))) ? raw.art : ARTS[0]
  return { wall: raw.wall as WallKey, floor: raw.floor as FloorKey, art, has }
}

const placed = (has: Partial<Record<string, readonly (number | undefined)[]>>): Record<string, Place> =>
  Object.fromEntries(Object.entries(has).map(([k, v]) => [k, [v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0, v?.[3] ?? 0]]))
/** The home somebody starts with: one of the eight, always the same for the same person, so nobody's looks like the next. */
export function givenRoom(who: string): Room {
  let n = 2166136261
  for (const c of who) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  const g = GIVEN[((n ^ (n >>> 15)) >>> 0) % GIVEN.length]
  return { wall: g.wall, floor: g.floor, art: g.art, has: placed(g.has) }
}
export const PARK_ROOM = { floor: 'grass' as const, has: placed(PARK_HAS) }

function shotsOf(raw: unknown): Shots | null {
  if (!isObject(raw) || !num(raw.w) || !num(raw.h) || raw.w <= 0 || raw.h <= 0 || !Array.isArray(raw.sides) || raw.sides.length !== 8) return null
  const sides = raw.sides.map(s => (isObject(s) && nums(s.at, 4) && nums(s.box, 4) && nums(s.foot, 2) && s.at[2] > 0 && s.box[2] > 0 ? { at: s.at, box: s.box, foot: s.foot } : null))
  return sides.every(Boolean) ? { w: raw.w, h: raw.h, sides: sides as Shots['sides'] } : null
}
export function modelOf(raw: unknown): HomeModel | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || typeof raw.sheet !== 'string' || !FILE.test(raw.sheet)) return null
  const shots = shotsOf(raw.shots)
  if (!shots) return null
  return {
    id: raw.id, name: typeof raw.name === 'string' && raw.name ? raw.name : 'Model', sheet: raw.sheet, shots,
    file: typeof raw.file === 'string' && FILE.test(raw.file) ? raw.file : null, size: count(raw.size),
  }
}
const modelsOf = (raw: unknown) => (Array.isArray(raw) ? raw.map(modelOf).filter((m): m is HomeModel => !!m) : [])
export const cupsOf = (raw: unknown): Cups => {
  const o = isObject(raw) ? raw : {}
  return Object.fromEntries(CUPS.map(([k]) => [k, count(o[k])])) as Cups
}
/** Everybody's homes, read defensively. A colleague whose room is not in the new shape has the home they were given. */
export function homesOf(raw: unknown): Homes {
  const o = isObject(raw) ? raw : {}
  const me = isObject(o.me) ? o.me : {}
  return {
    me: { staff: typeof me.staff === 'string' ? me.staff : null, first: calledName(typeof me.first === 'string' ? me.first : ''), room: roomOf(me.room), cups: cupsOf(me.cups), likes: count(me.likes) },
    models: modelsOf(o.models),
    people: (Array.isArray(o.people) ? o.people : []).flatMap((p): HomeOf[] => {
      if (!isObject(p) || typeof p.staff !== 'string') return []
      const { on, who, names } = cleanSet(p.buddy)
      return [{
        id: p.staff, first: calledName(typeof p.first === 'string' && p.first ? p.first : '—'), who, names, out: on, room: roomOf(p.room) ?? givenRoom(p.staff), models: modelsOf(p.models),
        cups: cupsOf(p.cups), likes: count(p.likes), liked: p.liked === true,
      }]
    }),
  }
}

/** What the database is sent (`mkt_home_save`): only what changed; `base` — the home as it was drawn, taken when nothing is
 * kept in the new shape yet. */
export interface RoomPatch {
  wall?: WallKey
  floor?: FloorKey
  art?: string
  /** What hangs there as far as one knows: a drawing takes its place, never that of one hung meanwhile. */
  over?: string
  put?: Record<string, Place>
  off?: string[]
  base?: Room
}
const same = (a: Place | undefined, b: Place) => !!a && a.every((v, i) => v === b[i])
export function roomPatch(was: Room, now: Room, kept: boolean): RoomPatch | null {
  const p: RoomPatch = {}
  if (now.wall !== was.wall) p.wall = now.wall
  if (now.floor !== was.floor) p.floor = now.floor
  if (now.art !== was.art) p.art = now.art
  const put = Object.entries(now.has).filter(([k, v]) => !same(was.has[k], v))
  if (put.length) p.put = Object.fromEntries(put)
  const off = Object.keys(was.has).filter(k => !now.has[k])
  if (off.length) p.off = off
  if (!Object.keys(p).length) return null
  if (!kept) p.base = was
  return p
}

const LIMIT = 60
/** Models of one's own, at most (the database's). */
export const MODELS = 24
/** What changed, put on a room: my change once more over what is kept now, which another computer may have changed meanwhile. */
export function patched(r: Room, p: RoomPatch | null): Room {
  if (!p) return r
  const has = { ...r.has, ...p.put }
  for (const k of p.off ?? []) delete has[k]
  return { wall: p.wall ?? r.wall, floor: p.floor ?? r.floor, art: p.art ?? r.art, has }
}
/** Nothing more fits in. */
export const isFull = (r: Room) => Object.keys(r.has).length >= LIMIT

// ── Pieces moved ──────────────────────────────────────────────────────────────────────
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const round = (v: number, n: number) => Math.round(v * 10 ** n) / 10 ** n
/** As the database keeps it: two places from the middle and up the wall, three into the room. */
export const tidy = (k: string, [x, at, turned, dye]: Place): Place =>
  pieceOf(k)?.wall ? [round(lim(x, -40, 40), 2), round(lim(at, 2, 14), 2), turned, dye] : [round(lim(x, -40, 40), 2), round(lim(at, 0.02, 0.92), 3), turned, dye]
export const putPiece = (r: Room, k: string, at: Place): Room => ({ ...r, has: { ...r.has, [k]: tidy(k, at) } })
export function putAway(r: Room, k: string): Room {
  const { [k]: _gone, ...has } = r.has
  return { ...r, has }
}
/** Turned: a piece of the tray the other way round, a model to its next side. */
export const turnPiece = (r: Room, k: string): Room => {
  const t = r.has[k]
  return t ? { ...r, has: { ...r.has, [k]: [t[0], t[1], isPiece(k) ? (t[2] ? 0 : 1) : (t[2] + 1) % 8, t[3]] } } : r
}
export const dyePiece = (r: Room, k: string): Room => {
  const t = r.has[k]
  return t ? { ...r, has: { ...r.has, [k]: [t[0], t[1], t[2], (t[3] + 1) % 5] } } : r
}
/** A model a size up or down: a sixth each, five down and six up at most. */
export const growPiece = (r: Room, k: string, by: 1 | -1): Room => {
  const t = r.has[k]
  return t ? { ...r, has: { ...r.has, [k]: [t[0], t[1], t[2], lim(t[3] + by, -5, 6)] } } : r
}
export const STEP = 1.16
/** The free spot on the wall farthest from what hangs there. */
export function wallSpot(r: Room): number {
  const hung = Object.entries(r.has).filter(([k]) => pieceOf(k)?.wall).map(([, v]) => v[0])
  let best = 0
  let far = -1
  for (let x = -9; x <= 9; x += 1.5) {
    const d = Math.min(9, ...hung.map(v => Math.abs(v - x)))
    if (d > far) { far = d; best = x }
  }
  return best
}

// ── A piece as it is drawn ────────────────────────────────────────────────────────────
/** A piece of the tray, or a model that stands there: what it is and how much floor it takes. */
export function thingOf(k: string, r: { has: Record<string, Place> }, models: readonly HomeModel[]): (Piece & { model?: HomeModel }) | null {
  const p = pieceOf(k)
  if (p) return p
  const m = models.find(x => modelKey(x.id) === k)
  if (!m) return null
  const c = STEP ** (r.has[k]?.[3] ?? 0)
  const [hx, hz] = m.shots.sides[0].foot
  return { name: m.name, model: m, foot: [hx * c, hz * c] }
}
/** What stands in a room, the tray's first in their order, then models. */
export const standing = (r: { has: Record<string, Place> }, models: readonly HomeModel[]): string[] => [
  ...PIECE_KINDS.filter(k => r.has[k]), ...models.map(m => modelKey(m.id)).filter(k => r.has[k]),
]
export const wonAll = (cups: Cups): Set<CupKind> => new Set(CUPS.filter(([k, , , goal]) => cups[k] >= goal).map(([k]) => k))
