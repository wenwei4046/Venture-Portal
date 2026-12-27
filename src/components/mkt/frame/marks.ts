// The marks the group's companies came with (note 01), and the word each other one is known by. Plain, so that a page drawn
// on the server — a stranger's link — has them too (CoMark.tsx draws them everywhere else).

/** A mark that is a picture: where it is, how large it lies in its box, how wide it is by its height. */
export interface Mark { src: string; size?: string; wide: number }

export const MARKS: Readonly<Record<string, Mark>> = {
  '2990': { src: '/mkt/co/2990.png', wide: 2.2 }, CAR: { src: '/mkt/co/car.png', size: '100% auto', wide: 3.8 },
  HC: { src: '/mkt/co/hc.png', wide: 1 }, DC: { src: '/mkt/co/dc.png', wide: 1 }, CONTS: { src: '/mkt/co/conts.png', wide: 1 },
}
/** The word a company without a mark is known by. */
export const WORDS: Readonly<Record<string, string>> = { HK: 'HOOKKA', OHN: 'OHANA' }
/** What stands for a company that has no picture. */
export const wordOf = (co: { code: string; name: string }) => WORDS[co.code] ?? co.name.split(/\s+/)[0]
