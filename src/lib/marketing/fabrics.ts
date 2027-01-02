// What a fabric can do (2027-01-02 — Loo: "加一个这个布料的特性 … 比方说 pet friendly 防水的"): written once of a fabric series, and so said of every sofa
// and bed frame that comes in it, and of that fabric alone. Not written is not known: neither yes nor no. Pure.

/** As the page compares names: `fold` (stories.ts), here by itself so that neither file waits for the other. */
const fold = (s: string) => s.toLowerCase().replace(/[\s\x20-\x2f\x3a-\x60\x7b-\xbf\u2010-\u2027]+/g, '')

export const FEATURES = [
  { id: 'proof', name: 'Waterproof', says: 'waterproof', asked: /water\s*-?\s*proof|防水|kalis\s*air/i },
  { id: 'repel', name: 'Water repellent', says: 'water repellent', asked: /repel|water\s*-?\s*resist|spill|防泼|防潑|泼水|潑水|tahan\s*air/i },
  { id: 'stain', name: 'Stain resistant', says: 'stain resistant', asked: /stain|防污|防汙|抗污|耐污|kotoran/i },
  { id: 'scratch', name: 'Scratch resistant', says: 'scratch resistant', asked: /scratch|claw|防抓|抗抓|耐抓|防刮|耐刮|calar/i },
  { id: 'pet', name: 'Pet friendly', says: 'pet friendly', asked: /\bpets?\b|\bcats?\b|\bdogs?\b|[宠寵]物|猫|貓|狗|kucing|anjing|haiwan/i },
  { id: 'clean', name: 'Easy to clean', says: 'easy to clean', asked: /clean|wash|易清|好清|容易清|清洁|清潔|mudah\s*(?:di)?(?:cuci|bersih)/i },
] as const
export type FeatureId = (typeof FEATURES)[number]['id']
export type Said = 'yes' | 'no'
export interface FabricSaid { can: Partial<Record<FeatureId, Said>>; note: string }
export const NOTHING: FabricSaid = { can: {}, note: '' }
/** Under the series' name, however it is written. */
export type FabricBook = Record<string, FabricSaid>
export const fabricKey = (name: string) => fold(name)
export const saidOf = (book: FabricBook, series: string): FabricSaid => book[fabricKey(series)] ?? NOTHING
/** What a customer asks a fabric to do; none where it is a colour or a name. */
export const featuresAsked = (words: string) => FEATURES.filter(f => f.asked.test(words))

const isRow = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export function fabricBook(v: unknown): FabricBook {
  return Object.fromEntries(Object.entries(isRow(v) ? v : {}).flatMap(([name, x]) => {
    if (!isRow(x) || !fabricKey(name)) return []
    const can = isRow(x.can) ? x.can : {}
    const one: FabricSaid = { can: Object.fromEntries(FEATURES.flatMap(f => (can[f.id] === 'yes' || can[f.id] === 'no' ? [[f.id, can[f.id]]] : []))), note: typeof x.note === 'string' ? x.note : '' }
    return Object.keys(one.can).length || one.note ? [[fabricKey(name), one]] : []
  }))
}
/** A company's, as its page has them; `series`: what its POS sells, none where it has no such list. */
export interface Cloth { name: string; colours: number }
export interface Fabrics { rev: number; of: FabricBook; series: Cloth[]; by: string; at: string }
export const clothsFromRow = (v: unknown): Cloth[] => (Array.isArray(v) ? v : []).flatMap(x => (isRow(x) && typeof x.name === 'string' && x.name.trim() ? [{ name: x.name.trim(), colours: Number(x.colours) || 0 }] : []))
export function fabricsFromRow(v: unknown): Fabrics {
  const w = isRow(v) ? v : {}, word = (x: unknown) => (typeof x === 'string' ? x : '')
  return {
    rev: Number(w.rev) || 0, of: fabricBook(w.of), by: word(w.by), at: word(w.at),
    series: clothsFromRow(w.series),
  }
}
/** The same whichever was pressed first. */
export const sameSaid = (a: FabricSaid, b: FabricSaid) => a.note === b.note && FEATURES.every(f => a.can[f.id] === b.can[f.id])
/** "water repellent, easy to clean; not waterproof. Wipe with a damp cloth": '' where nothing is written. */
export function fabricWords(f: FabricSaid, note = f.note): string {
  const of = (is: Said) => FEATURES.filter(x => f.can[x.id] === is).map(x => x.says), yes = of('yes').join(', '), no = of('no').map(x => `not ${x}`).join(', ')
  return [[yes, no].filter(Boolean).join('; '), note.trim()].filter(Boolean).join('. ')
}
