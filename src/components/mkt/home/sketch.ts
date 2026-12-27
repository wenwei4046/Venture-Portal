// A picture half drawn (Marketing View v2, note 03): what is on one's page and does not hang yet stays in this browser, a person
// each — another page looked at meanwhile, or this one loaded again, finds it as it was. It goes once it hangs, or once
// another picture hangs in its place: its strokes were drawn over the one that was there.

export interface Stroke { c: string; w: number; p: [number, number][] }
/** What is on the page: the picture it began from (none: a new page), and each stroke since. */
export interface Sketch { src: string | null; log: Stroke[] }

const KEY = 'mkt-home-sketch'
const key = (who: string) => `${KEY}:${who}`
const tenth = (v: number) => Math.round(v * 10) / 10
const isPoint = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n))
const isStroke = (s: unknown): s is Stroke => {
  const { c, w, p } = (s ?? {}) as Partial<Stroke>
  return typeof c === 'string' && typeof w === 'number' && w > 0 && Array.isArray(p) && !!p.length && p.every(isPoint)
}

/** What was left half drawn over the picture that hangs now (`of`); null: nothing. */
export function sketchLeft(who: string, of: string): Sketch | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(who)) ?? 'null') as ({ of?: unknown } & Partial<Sketch>) | null
    if (!v || v.of !== of || !(v.src === null || typeof v.src === 'string') || !Array.isArray(v.log) || !v.log.length || !v.log.every(isStroke)) return null
    return { src: v.src, log: v.log }
  } catch {
    return null
  }
}
export function keepSketch(who: string, of: string, { src, log }: Sketch) {
  if (!log.length) return dropSketch(who)
  try {
    localStorage.setItem(key(who), JSON.stringify({ of, src, log: log.map(l => ({ ...l, p: l.p.map(([x, y]) => [tenth(x), tenth(y)]) })) }))
  } catch { /* There as long as the page is. */ }
}
export function dropSketch(who: string) {
  try { localStorage.removeItem(key(who)) } catch { /* Nothing was kept. */ }
}
