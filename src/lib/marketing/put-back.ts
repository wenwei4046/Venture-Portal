// Something taken out of a list, given back (Marketing View v2 — New Task's stages and asks, a template's sections and columns, a line
// of minutes): it stands where it stood, among whatever is there by then. Pure.

/** Where one of a list goes among those that are left of it: after the last of those that stood before it. */
export function placeOf(left: readonly string[], was: readonly string[], id: string): number {
  const before = was.slice(0, was.indexOf(id))
  return left.reduce((at, x, i) => (before.includes(x) ? i + 1 : at), 0)
}
export const insert = <T,>(list: readonly T[], at: number, x: T): T[] => [...list.slice(0, at), x, ...list.slice(at)]
/** One of `was` back in what is left of it; there already, or never there: as it is. */
export function putBack<T>(left: readonly T[], was: readonly T[], id: string, key: (x: T) => string): T[] {
  const one = was.find(x => key(x) === id)
  if (!one || left.some(x => key(x) === id)) return [...left]
  return insert(left, placeOf(left.map(key), was.map(key), id), one)
}
