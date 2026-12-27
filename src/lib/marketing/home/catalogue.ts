// The buddies' Home (Marketing View v2, 2026-12-27 — note 03; the prototype's Home.dc.html, its numbers unchanged): what a
// room can hold, where each piece is on the one sheet of pictures (public/buddies/home-pieces.webp, made in the same studio
// as the buddies), the walls and the floors, the trophies, the stickers, and every home as it is given. Pure.

/** A seat: from the piece's middle, how high, how far to the front; `nap`: one sleeps there. */
export type Seat = readonly [x: number, up: number, front: number, nap?: 1]
type Fore = 'slide-front' | 'tent-front' | 'bed-front'
export interface Piece {
  name: string
  /** Hangs on the wall. */
  wall?: true
  /** Half its width and half its depth on the floor, in units. */
  foot?: readonly [number, number]
  seats?: readonly Seat[]
  /** Walked over. */
  flat?: true
  /** Can take another colour. */
  dyes?: true
  /** What of it stands in front of whoever is in it. */
  fore?: Fore
  /** Got into from the side. */
  side?: true
  /** The park's alone. */
  out?: true
}

export const PIECES = {
  rug: { name: 'Round rug', flat: true, foot: [3.5, 3.5], dyes: true },
  mat: { name: 'Striped rug', flat: true, foot: [3.7, 2.8], dyes: true },
  pond: { name: 'Pond', foot: [3.1, 2.7], out: true },
  sofa: { name: 'Sofa', foot: [3.2, 1.3], seats: [[-1.5, 1.44, 0.3], [1.5, 1.44, 0.3]], dyes: true },
  chair: { name: 'Armchair', foot: [1.7, 1.5], seats: [[0, 1.42, 0.1]], dyes: true },
  bean: { name: 'Bean bag', foot: [1.9, 1.6], seats: [[0, 1.5, 0.3]], dyes: true },
  pouf: { name: 'Pouf', foot: [1.2, 1.2], seats: [[0, 1.02, 0]], dyes: true },
  bed: { name: 'Bed', foot: [2.8, 3], seats: [[-1.22, 0.98, -1.5, 1], [1.22, 0.98, -1.5, 1]], fore: 'bed-front', side: true },
  tent: { name: 'Tent', foot: [2.7, 2.5], seats: [[0, 0.36, 0.5, 1]], fore: 'tent-front', dyes: true },
  slide: { name: 'Slide', foot: [4.3, 0.95], fore: 'slide-front' },
  music: { name: 'Record player', foot: [1.9, 0.8] },
  game: { name: 'Arcade', foot: [1.15, 1.1], dyes: true },
  cam: { name: 'Camera', foot: [0.9, 0.9] },
  books: { name: 'Bookshelf', foot: [1.75, 0.6] },
  table: { name: 'Table', foot: [1.7, 1.7] },
  lamp: { name: 'Lamp', foot: [0.75, 0.75] },
  plant: { name: 'Plant', foot: [0.95, 0.95] },
  cactus: { name: 'Cactus', foot: [0.85, 0.85] },
  tree: { name: 'Apple tree', foot: [0.8, 0.7], out: true },
  bush: { name: 'Bush', foot: [1.8, 0.8], out: true },
  flowers: { name: 'Flowers', foot: [0.8, 0.5], out: true },
  window: { name: 'Window', wall: true },
  frame: { name: 'Picture', wall: true },
  ledge: { name: 'Trophy shelf', wall: true },
  clock: { name: 'Clock', wall: true, dyes: true },
  vines: { name: 'Hanging plant', wall: true },
  lights: { name: 'Fairy lights', wall: true },
} as const satisfies Record<string, Piece>
export type PieceKind = keyof typeof PIECES
export const PIECE_KINDS = Object.keys(PIECES) as PieceKind[]
export const isPiece = (k: string): k is PieceKind => Object.hasOwn(PIECES, k)
export const pieceOf = (k: string): Piece | null => (isPiece(k) ? PIECES[k] : null)

/** One sheet for every piece, 96 px to a unit: where it is on it (x, y, wide, high), its left and top from its foot, and the
 * part that can be pressed (left, top, wide, high — in units from its foot). */
export type SheetKey = PieceKind | Fore | CupKind | 'toy'
export const SHEET = {
  src: '/buddies/home-pieces.webp',
  unit: 96,
  w: 2560,
  at: {
    tree: [0, 0, 481, 642, -2.46, 6.36, -2.45, 6.35, 5.01, 6.53], tent: [487, 0, 628, 582, -2.97, 5.34, -2.65, 5.34, 5.3, 5.96],
    slide: [1121, 0, 925, 556, -4.21, 5.41, -4.02, 5.4, 8.47, 5.49], 'slide-front': [0, 648, 814, 554, -4.02, 5.5, -4.77, 5.4, 10.22, 5.81],
    window: [820, 648, 767, 554, -4, 2.87, -3.99, 2.88, 7.99, 5.77], lamp: [1593, 648, 274, 516, -1.15, 4.99, -1.14, 5, 2.3, 5.2],
    'tent-front': [1873, 648, 520, 495, -2.71, 4.49, -3.4, 5.35, 7.05, 6.29], game: [0, 1208, 363, 479, -1.59, 4.59, -1.18, 4.59, 2.36, 4.95],
    bed: [369, 1208, 641, 478, -3.04, 4.05, -2.8, 4.06, 5.6, 4.56], books: [1016, 1208, 461, 476, -2.1, 4.63, -1.74, 4.63, 3.49, 4.72],
    plant: [1483, 1208, 310, 475, -1.47, 4.54, -1.46, 4.55, 2.99, 4.73], cam: [1799, 1208, 227, 405, -1.22, 3.87, -1.1, 3.86, 1.98, 4.14],
    vines: [2032, 1208, 289, 354, -1.51, 1.34, -1.5, 1.34, 3.01, 3.67], cactus: [0, 1693, 265, 352, -1.15, 3.3, -1.14, 3.31, 2.41, 3.46],
    music: [271, 1693, 478, 340, -2.19, 3.15, -1.85, 3.16, 3.71, 3.32], sofa: [755, 1693, 744, 324, -3.58, 2.87, -3.27, 2.87, 6.55, 3.15],
    chair: [1505, 1693, 416, 322, -1.86, 2.77, -1.66, 2.77, 3.32, 3.03], bean: [1927, 1693, 471, 312, -2.16, 2.63, -1.87, 2.62, 3.75, 2.95],
    frame: [0, 2051, 385, 308, -2.01, 1.6, -2, 1.6, 4.01, 3.2], 'bed-front': [391, 2051, 539, 272, -2.81, 1.98, -3.55, 4.07, 7.35, 4.89],
    rug: [936, 2051, 801, 230, -3.87, 1.19, -3.5, 1.09, 7, 2.12], bush: [1743, 2051, 460, 226, -2.08, 1.86, -1.8, 1.87, 3.63, 2.2],
    clock: [2209, 2051, 222, 221, -1.16, 1.15, -1.15, 1.15, 2.3, 2.3], table: [0, 2365, 402, 208, -1.83, 1.58, -1.72, 1.59, 3.45, 1.87],
    mat: [408, 2365, 856, 194, -4.16, 1.02, -3.87, 0.92, 7.75, 1.73], pond: [1270, 2365, 729, 186, -3.47, 0.98, -3.13, 0.88, 6.37, 1.68],
    flowers: [2005, 2365, 244, 184, -1.03, 1.68, -1.01, 1.68, 2.13, 1.79], lights: [0, 2579, 888, 178, -4.63, 0.12, -4.62, 0.12, 9.25, 1.84],
    pouf: [894, 2579, 339, 172, -1.47, 1.3, -1.2, 1.3, 2.4, 1.54], first: [1239, 2579, 119, 148, -0.62, 1.48, -0.61, 1.48, 1.23, 1.54],
    early: [1364, 2579, 115, 147, -0.6, 1.47, -0.59, 1.47, 1.19, 1.53], help: [1485, 2579, 112, 144, -0.59, 1.44, -0.58, 1.43, 1.16, 1.49],
    ontime: [1603, 2579, 89, 140, -0.47, 1.39, -0.46, 1.4, 0.93, 1.46], toy: [1698, 2579, 139, 139, -0.73, 0.72, -0.72, 0.73, 1.45, 1.45],
    idea: [1843, 2579, 82, 136, -0.43, 1.35, -0.42, 1.36, 0.84, 1.41], reel: [1931, 2579, 112, 125, -0.59, 1.24, -0.58, 1.24, 1.16, 1.3],
    ledge: [0, 2763, 673, 84, -3.51, 0.16, -3.5, 0.15, 7.01, 0.86],
  } as const satisfies Record<SheetKey, readonly number[]>,
} as const

export const WALLS = { cream: 'Cream', blush: 'Blush', sage: 'Sage', sky: 'Sky', lilac: 'Lilac', sun: 'Honey' } as const
export type WallKey = keyof typeof WALLS
export const FLOORS = { oak: 'Oak', walnut: 'Walnut', tile: 'Tiles', wool: 'Carpet' } as const
export type FloorKey = keyof typeof FLOORS
/** How a piece takes another colour: turned round the wheel. */
export const DYES = ['', 'hue-rotate(150deg) saturate(.72)', 'hue-rotate(200deg) saturate(.72)', 'hue-rotate(68deg) saturate(.56)', 'hue-rotate(-52deg) saturate(.72)'] as const

/** The trophies (note 03), in the order they stand on the shelf: what each is for and how many win it. */
export const CUPS = [
  ['ontime', 'On time', 'Stages finished by the due day', 3],
  ['first', 'First try', 'Approved with no changes', 3],
  ['help', 'Team player', 'Stages done for other people', 3],
  ['early', 'Early bird', 'Finished a day early', 3],
  ['reel', 'Reel maker', 'Videos finished', 2],
  ['idea', 'Big ideas', 'Copy and scripts finished', 2],
] as const
export type CupKind = (typeof CUPS)[number][0]

/** The stickers are the buddies' own movements: which, and which picture of it. */
export const STICKERS = [
  ['wave', 'Hi', 'wave', 6], ['cheer', 'Yay', 'cheer', 4], ['giggle', 'Haha', 'giggle', 1], ['own', 'My thing', 'own', 4],
  ['sip', 'Break', 'sip', 5], ['nap', 'Sleepy', 'nap', 0], ['nod', 'Okay', 'nod', 2], ['huff', 'Hmph', 'face:3:2', 3],
] as const
export type Sticker = (typeof STICKERS)[number][0]

/** The pictures a home comes with (components/mkt/home/arts.ts paints them). */
export const ARTS = ['hills', 'cup', 'fish', 'shapes', 'cake', 'leaf', 'horse', 'moon'] as const
export type ArtKey = (typeof ARTS)[number]

type Put = readonly [x: number, at: number, turned?: number, dye?: number]
/** Every home as it is given: its wall, its floor, its pieces (from the middle; how far from the wall, or how high on it;
 * turned around; its colour) and its picture. */
export const GIVEN: readonly { wall: WallKey; floor: FloorKey; art: ArtKey; has: Partial<Record<PieceKind, Put>> }[] = [
  { wall: 'cream', floor: 'oak', art: 'hills', has: { window: [-7.3, 7.6], frame: [0.5, 6.9], ledge: [7, 7.3], bed: [-7.5, 0.14], sofa: [0.4, 0.08], lamp: [-3.7, 0.06], slide: [6.8, 0.22], rug: [0.4, 0.56], pouf: [5, 0.7], music: [-8.6, 0.78], plant: [13.2, 0.74] } },
  { wall: 'sage', floor: 'oak', art: 'cup', has: { window: [-6.8, 7.3], vines: [-1.2, 8.4], frame: [2.3, 7.2], ledge: [8, 7.4], tent: [-7.6, 0.26], chair: [-1.8, 0.12], books: [2, 0.05], bed: [7.4, 0.14], mat: [-0.6, 0.62], cactus: [-10.6, 0.82], table: [4, 0.72] } },
  { wall: 'sky', floor: 'tile', art: 'fish', has: { frame: [-8.7, 7.4], clock: [-5, 8.4], window: [0.4, 7.4], ledge: [8.1, 7.4], music: [-8.2, 0.05], game: [-3.6, 0.07], sofa: [2.2, 0.08, 0, 1], cam: [8.8, 0.3], bean: [-7.6, 0.7], rug: [2.2, 0.62, 0, 1], plant: [13.4, 0.78] } },
  { wall: 'sun', floor: 'walnut', art: 'shapes', has: { lights: [-5.4, 10.3], frame: [-8, 6.6], ledge: [-1.4, 7.2], window: [7, 7.4], game: [-9.7, 0.08], slide: [-3, 0.22], cam: [3.8, 0.18], sofa: [8, 0.08, 0, 2], rug: [3, 0.68, 0, 2], pouf: [-7.6, 0.8, 0, 2], bean: [13.2, 0.74, 0, 3] } },
  { wall: 'blush', floor: 'wool', art: 'cake', has: { window: [-7.2, 7.4], frame: [-0.9, 7.6], vines: [3, 8.6], ledge: [8.1, 7.4], bed: [-7.4, 0.14], chair: [-1.6, 0.12, 0, 3], lamp: [1.7, 0.06], sofa: [6.6, 0.08, 0, 4], table: [2.6, 0.5], mat: [-0.6, 0.74, 0, 1], bean: [13, 0.7, 0, 4] } },
  { wall: 'sage', floor: 'wool', art: 'leaf', has: { window: [-7.2, 7.4], ledge: [0.9, 7.6], frame: [6.6, 7.4], vines: [10.5, 8.8], plant: [-10.4, 0.16], sofa: [-5.6, 0.08, 0, 3], books: [0.2, 0.05], cactus: [3.2, 0.08], tent: [7.6, 0.26, 0, 2], rug: [-3, 0.66, 0, 3], pouf: [3.4, 0.72, 0, 3] } },
  { wall: 'cream', floor: 'walnut', art: 'horse', has: { ledge: [-7.4, 7.4], frame: [-1.2, 7.4], window: [6.4, 7.4], books: [-9.4, 0.05], chair: [-5.6, 0.12, 0, 1], music: [-1.4, 0.05], lamp: [2, 0.06], bed: [6.8, 0.14], mat: [-3, 0.66, 0, 2], table: [3, 0.74], cactus: [13.2, 0.7] } },
  { wall: 'lilac', floor: 'oak', art: 'moon', has: { lights: [6.6, 10.5], window: [-7.2, 7.4], ledge: [0.8, 7.4], frame: [7, 6.9], bed: [-7.4, 0.14], game: [-2.6, 0.07, 0, 4], music: [1.4, 0.05], tent: [7.2, 0.26, 0, 4], bean: [3, 0.76, 0, 2], rug: [-2, 0.68, 0, 4], plant: [13.4, 0.74] } },
]
/** The park, with everybody. */
export const PARK_HAS: Partial<Record<PieceKind, Put>> = {
  tree: [-9.4, 0.16], bush: [-5, 0.05], slide: [0.8, 0.24], tent: [8.4, 0.28], flowers: [12.8, 0.5], pond: [-6.6, 0.72], mat: [2.8, 0.8],
}
