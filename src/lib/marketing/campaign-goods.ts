import { CAMP_MAX_PRODUCTS, PRODUCT_NAME_MAX, productKey, type CampProduct, type Good } from './campaigns'
import { fold } from './stories'

// On which products a campaign is: a name typed held against the list of a company's. "am9015" is AM 9015, "7218" is TAMMAN,
// whose code it is. Pure.

const bare = ({ id, name, cat }: CampProduct): CampProduct => ({ ...(id ? { id } : {}), name: name.slice(0, PRODUCT_NAME_MAX).trim(), ...(cat ? { cat } : {}) })
const same = (a: string | undefined, b: string) => { const w = fold(a ?? ''); return !!w && w === fold(b) }
export const called = (a: { name: string }, b: { name: string }) => same(a.name, b.name)
/** Those a name typed is: by their names, and only where none is called so, by their codes. */
const goingBy = (goods: readonly Good[], typed: string) => {
  const named = goods.filter(g => same(g.name, typed))
  return named.length ? named : goods.filter(g => same(g.code, typed))
}
/** One more: a product of the list stands in the place of its name, or its code, typed before. */
export const withOne = (on: readonly CampProduct[], p: CampProduct & { code?: string }): CampProduct[] => {
  const rest = p.id ? on.filter(x => x.id || !(called(x, p) || same(p.code, x.name))) : [...on]
  return rest.length < CAMP_MAX_PRODUCTS ? [...rest, bare(p)] : [...on]
}

/** What a name typed means: a product of the list, a name that is on already, or one typed on a campaign before (`names`). '' — a
 * name of its own, for more than one company has a product called so and nobody has said whose it is; null — nothing goes by it. */
export function meantBy(typed: string, goods: readonly Good[], names: readonly CampProduct[], on: readonly CampProduct[]): CampProduct | '' | null {
  const like = (p: CampProduct) => called(p, { name: typed })
  const isOn = (p: CampProduct) => on.some(x => productKey(x) === productKey(p))
  const found = goingBy(goods, typed)
  if (new Set(found.map(g => g.sub)).size > 1) return on.find(like) ?? ''
  return found.find(g => g.name.toLowerCase() === typed.toLowerCase()) ?? found.find(isOn) ?? found[0] ?? on.find(like) ?? names.find(like) ?? null
}

/** Whose it is was said, or changed: a name is that company's product of that name; what is another's alone goes (`gone`), a name
 * typed stays. */
export function forCompany(on: readonly CampProduct[], goods: readonly Good[]): { products: CampProduct[]; gone: CampProduct[] } {
  let products: CampProduct[] = []
  const gone: CampProduct[] = []
  for (const p of on) {
    // A whole kind of another company's is not picked for this one.
    const good = p.id && !p.id.startsWith('model:') ? undefined : goingBy(goods, p.name)[0]
    if (!good && p.id) gone.push(p)
    else if (!good) products.push(p)
    else if (!products.some(x => x.id === good.id)) products = withOne(products, good)
  }
  return { products, gone }
}
