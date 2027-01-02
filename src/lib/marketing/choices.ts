// What a line of the spec is usually answered with (2 Jan 2027, the user: "把那一些可以变成下拉式的做好"): picked from a list, so that the same thing is
// written the same way on every product; words of one's own may be typed all the same. None of it is said of a product until somebody picks it. Pure.

export interface Choices { list: readonly string[]; /** Several may hold at once: "Solid wood, Plywood". */ many?: true }

const FEEL: Choices = { list: ['Soft', 'Medium soft', 'Medium', 'Medium firm', 'Firm'] }
const MADE: Choices = { list: ['Malaysia', 'China', 'Vietnam', 'Indonesia', 'Thailand', 'Italy'] }
const MATERIAL: Choices = { list: ['Fabric', 'Half leather', 'Full leather', 'Velvet', 'Wood', 'Metal'], many: true }
const FRAME: Choices = { list: ['Solid wood', 'Plywood', 'Metal'], many: true }
const OF: Record<string, Record<string, Choices>> = {
  SOFA: {
    'Seat feel': FEEL, Material: MATERIAL, Frame: FRAME, Foam: { list: ['High-density foam', 'Memory foam', 'Latex', 'Pocket springs', 'Feather'], many: true },
    Legs: { list: ['Metal', 'Wood', 'Plastic', 'No legs'] }, Storage: { list: ['No storage', 'Under the seat', 'In the armrest'] }, 'Made in': MADE,
  },
  MATTRESS: {
    Feel: FEEL, 'Suitable for': { list: ['Back sleepers', 'Side sleepers', 'Stomach sleepers', 'Couples', 'Children', 'Older people'], many: true },
    Springs: { list: ['Pocket springs', 'Bonnell springs', 'No springs'] }, Foam: { list: ['High-density foam', 'Memory foam', 'Latex', 'Cooling gel foam'], many: true },
    Cover: { list: ['Knitted fabric', 'Cooling fabric', 'Bamboo fabric', 'Cotton'] }, 'Edge support': { list: ['Yes', 'No'] }, Trial: { list: ['No trial'] }, 'Made in': MADE,
  },
  BEDFRAME: {
    Headboard: { list: ['Padded', 'Plain', 'With storage', 'No headboard'] }, Material: MATERIAL, Frame: FRAME, Storage: { list: ['No storage', 'Drawers', 'Lift-up storage'] }, 'Made in': MADE,
  },
}
const REST: Record<string, Choices> = { Material: MATERIAL, 'Made in': MADE }
export const choicesOf = (kind: string, name: string): Choices | null => (OF[kind] ?? REST)[name] ?? null

const parts = (v: string) => v.split(',').map(x => x.trim()).filter(Boolean)
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export const isPicked = (c: Choices, v: string, one: string) => (c.many ? parts(v) : [v.trim()]).some(x => same(x, one))
/** What stands there once one is pressed: pressed again, it is taken off. Words of one's own beside the picks stay. */
export function picked(c: Choices, v: string, one: string): string {
  if (isPicked(c, v, one)) return c.many ? parts(v).filter(x => !same(x, one)).join(', ') : ''
  return c.many ? [...parts(v), one].join(', ') : one
}
/** As the list writes it, where somebody typed or pasted the same in other letters. */
export const asListed = (c: Choices | null, v: string): string => c?.list.find(x => same(x, v.trim())) ?? v
